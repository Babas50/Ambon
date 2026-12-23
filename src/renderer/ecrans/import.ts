// Import de chants et de textes depuis Word et PDF : choix des fichiers, lecture, écran de vérification (docs/IMPORT.md).
// Rien n'est écrit dans la bibliothèque avant « Importer les fiches cochées ».

import { charger, enregistrerLot, maintenant, type FicheDeLot } from '../donnees/depot';
import type { Chant, Texte } from '../donnees/types';
import { cleTexte, decouper, type Nature } from '../import/decoupage';
import { ErreurLecture, MESSAGES, RAISON_REPETEES, type DocumentLu } from '../import/document';
import { choisirFichiers, extension, lireDocument, pris, sousDossiers, temporaire } from '../import/lecture';
import { DEBUT, rendreFragment } from '../layout/rendu';
import { nouveauBloc, nouvelId, REGLAGES_PAR_DEFAUT, type Paragraphe, type StatutDroits } from '../model';
import { ecrireChant, ecrireTexte, parasDuChant, parasDuTexte } from '../texte/fiche';
import { extraire, paragraphes, texteDe } from '../texte/riche';
import { champ, confirmer, entree, h, informer, liste, modale } from '../ui';
import { CartesFiche } from './cartes-fiche';
import { champsChant, nouveauChant, OPTIONS_DROITS } from './chants';
import { chantVersBloc, texteVersBloc } from './choix';
import { champsTexte, nouveauTexte, RAPPEL_DROITS } from './textes';

declare global {
  interface Window {
    ambonImport?: { ouvrirOriginal(fichier: File): Promise<void> };
  }
}

type Decision = 'ignorer' | 'variante' | 'remplacer';

interface Doublon {
  titre: string;
  /** Fiche de la bibliothèque ; absent si le doublon est dans le lot. */
  id?: string;
}

/** Un fichier de la liste, ou une fiche séparée d'un fichier par « Nouvelle fiche ici ». */
interface Entree {
  fichier: File;
  nature: Nature;
  fiche: Chant | Texte;
  document?: DocumentLu;
  erreur?: string;
  raisons: string[];
  cartes?: CartesFiche;
  /** Cartes corrigées à la main : un changement de nature ne refait plus le découpage. */
  corrigee: boolean;
  separee: boolean;
  garderLignes: boolean;
  sansRepetees: boolean;
  doublon?: Doublon;
  decision: Decision;
  /** Choix explicite de l'utilisateur ; sinon l'état décide. */
  coche?: boolean;
  ligne?: HTMLElement;
}

const pluriel = (n: number, mot: string, accord = '') => `${n} ${mot}${n > 1 ? 's' : ''}${accord && ` ${accord}${n > 1 ? 's' : ''}`}`;

// ---------- Départ : fichiers ou dossier ----------

export function boutonImport(nature: Nature, quitter: () => Promise<boolean>, recharger: () => Promise<void>): HTMLElement {
  return h('button', { onclick: async () => (await quitter()) && demander(nature, recharger) }, 'Importer Word ou PDF');
}

function demander(nature: Nature, recharger: () => Promise<void>) {
  const sous = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const etiquette = h('input', { type: 'checkbox' }) as HTMLInputElement;
  const lancer = async (dossier: boolean) => {
    const choisis = await choisirFichiers(dossier);
    if (!choisis.length) return;
    let fichiers = choisis;
    let autres: File[] = [];
    if (dossier) {
      const visibles = choisis.filter((f) => !temporaire(f) && (sous.checked || !sousDossiers(f).length));
      fichiers = visibles.filter(pris);
      autres = visibles.filter((f) => !pris(f));
    }
    if (!fichiers.length) return informer('Aucun fichier à importer', `Ce dossier ne contient aucun fichier Word (.docx) ou PDF.${autres.length ? ` Autres formats trouvés : ${autres.length}.` : ''}`);
    const lus = await lireTout(fichiers, nature, etiquette.checked);
    if (lus) await new EcranImport(nature, lus, autres, recharger).ouvrir();
  };
  modale(
    nature === 'chants' ? 'Importer des chants depuis Word ou PDF' : 'Importer des textes depuis Word ou PDF',
    [
      h('p', {}, 'Un fichier donne une fiche ; le nom du fichier devient son titre. Vous relisez tout avant l’enregistrement.'),
      h('p', { class: 'aide' }, 'Formats : Word (.docx) et PDF dont le texte peut être sélectionné. Les scans et les photos ne sont pas encore lus. Vos fichiers ne sont jamais modifiés.'),
      h(
        'fieldset',
        { class: 'cases' },
        h('legend', {}, 'Pour un dossier entier'),
        h('label', {}, sous, 'Lire aussi les sous-dossiers'),
        h('label', {}, etiquette, 'Nom du sous-dossier comme étiquette'),
      ),
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      { texte: 'Dossier entier', action: () => void lancer(true) },
      { texte: 'Fichiers', principal: true, action: () => void lancer(false) },
    ],
  );
}

/** Lit les fichiers l'un après l'autre. Un échec n'arrête jamais le lot. */
async function lireTout(fichiers: File[], nature: Nature, etiqueter: boolean): Promise<Entree[] | null> {
  let arret = false;
  const barre = h('progress', { class: 'barre-maj', max: fichiers.length, value: 0 }) as HTMLProgressElement;
  const suivi = h('p', { 'aria-live': 'polite' });
  const fermer = modale('Lecture des fichiers', [suivi, barre], [{ texte: 'Arrêter', action: () => void (arret = true) }]);
  const tri = new Intl.Collator('fr', { numeric: true });
  const chemin = (f: File) => f.webkitRelativePath || f.name;
  const entrees: Entree[] = [];
  for (const fichier of [...fichiers].sort((a, b) => tri.compare(chemin(a), chemin(b)))) {
    if (arret) return null;
    suivi.textContent = `${entrees.length + 1} sur ${fichiers.length} : ${fichier.name}`;
    const e: Entree = { fichier, nature, fiche: nouvelleFiche(nature), raisons: [], corrigee: false, separee: false, garderLignes: false, sansRepetees: false, decision: 'ignorer' };
    e.fiche.titre = fichier.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    e.fiche.importe = { fichier: fichier.name, date: maintenant() };
    const dossier = sousDossiers(fichier).at(-1);
    if (etiqueter && dossier) e.fiche.etiquettes = [dossier.replace(/,/g, ' ')];
    try {
      e.document = await lireDocument(fichier);
      redecouper(e);
    } catch (err) {
      if (!(err instanceof ErreurLecture)) console.warn('Lecture impossible', err);
      e.erreur = err instanceof ErreurLecture ? err.message : MESSAGES.illisible;
    }
    entrees.push(e);
    barre.value = entrees.length;
  }
  fermer();
  return arret ? null : entrees;
}

const nouvelleFiche = (nature: Nature): Chant | Texte => (nature === 'chants' ? nouveauChant() : nouveauTexte());

function ecrire(e: Entree, paras: Paragraphe[]) {
  if (e.nature === 'chants') ecrireChant(e.fiche as Chant, paras);
  else ecrireTexte(e.fiche as Texte, paras);
}

const lireParas = (e: Entree): Paragraphe[] => (e.nature === 'chants' ? parasDuChant(e.fiche as Chant) : parasDuTexte(e.fiche as Texte));

/** Découpe le document en cartes, selon la nature et les options de la fiche. */
function redecouper(e: Entree): Paragraphe[] {
  const { paras, raisons } = decouper(e.document!, { nature: e.nature, titre: e.fiche.importe!.fichier.replace(/\.[^.]+$/, ''), garderLignes: e.garderLignes, sansRepetees: e.sansRepetees });
  e.raisons = raisons;
  ecrire(e, paras);
  return paras;
}

const cleContenu = (nature: Nature, f: Chant | Texte) => cleTexte(nature === 'chants' ? [(f as Chant).refrain, ...((f as Chant).couplets ?? [])].join(' ') : ((f as Texte).contenu ?? ''));

// ---------- Écran de vérification ----------

class EcranImport {
  private choisie: Entree | null = null;
  private readonly droits = liste(OPTIONS_DROITS, 'attente');
  private readonly source = entree('', { placeholder: 'Recueil, site, paroisse' });
  private lot = { droits: 'attente' as StatutDroits, source: '' };
  private bibliotheque: Record<Nature, { id: string; titre: string; cleTitre: string; cleContenu: string }[]> = { chants: [], textes: [] };
  private readonly listeFichiers = h('ul', { class: 'liste-import', 'aria-label': 'Fichiers' });
  private readonly bilan = h('p', { class: 'vide', 'aria-live': 'polite' });
  private readonly zoneFiche = h('section', { class: 'fiche-import', 'aria-label': 'Fiche à relire' });
  private readonly zoneEtat = h('div', { class: 'etat-import' });
  private readonly apercu = h('div', { class: 'page-contenu' });
  private readonly boutonImporter = h('button', { class: 'principal', onclick: () => void this.importer() });
  private readonly racine: HTMLElement;
  private rendu = 0;

  constructor(
    private readonly nature: Nature,
    private entrees: Entree[],
    private readonly autres: File[],
    private readonly recharger: () => Promise<void>,
  ) {
    this.droits.addEventListener('change', () => this.changerLot('droits', this.droits.value as StatutDroits));
    this.source.addEventListener('input', () => this.changerLot('source', this.source.value));
    this.racine = h(
      'div',
      { class: 'ecran-import', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Vérifier avant d’importer' },
      h(
        'div',
        { class: 'barre-outils' },
        h('strong', { class: 'titre-ecran' }, 'Vérifier avant d’importer'),
        h('span', { class: 'espace' }),
        h('button', { onclick: () => void this.abandonner() }, 'Fermer sans importer'),
        this.boutonImporter,
      ),
      h(
        'div',
        { class: 'barre-lot' },
        champ('Statut des droits pour tout le lot', this.droits),
        champ('Source pour tout le lot', this.source),
        h('p', { class: 'vide' }, `Modifiables ensuite fiche par fiche. ${RAPPEL_DROITS}`),
      ),
      h(
        'div',
        { class: 'corps-import' },
        h('div', { class: 'colonne-import' }, this.bilan, this.listeFichiers, this.autresFormats()),
        this.zoneFiche,
        h('aside', { class: 'apercu-import-texte', 'aria-label': 'Aperçu dans un livret' }, h('h3', {}, 'Aperçu dans un livret'), this.apercu),
      ),
    );
  }

  async ouvrir() {
    for (const nature of ['chants', 'textes'] as const)
      this.bibliotheque[nature] = ((await charger(nature)) as (Chant | Texte)[]).map((f) => ({ id: f.id, titre: f.titre, cleTitre: cleTexte(f.titre ?? ''), cleContenu: cleContenu(nature, f) }));
    document.querySelector('.appli')?.setAttribute('inert', '');
    document.body.append(this.racine);
    this.chercherDoublons();
    this.afficherListe();
    this.choisir(this.entrees.find((e) => !e.erreur) ?? this.entrees[0]);
  }

  private fermer() {
    this.racine.remove();
    document.querySelector('.appli')?.removeAttribute('inert');
  }

  private async abandonner() {
    if (this.entrees.every((e) => e.erreur) || (await confirmer('Fermer sans importer', 'Aucune fiche ne sera ajoutée et vos corrections seront perdues.', 'Fermer sans importer'))) this.fermer();
  }

  private autresFormats(): HTMLElement | string {
    if (!this.autres.length) return '';
    const anciens = this.autres.some((f) => ['doc', 'docm', 'rtf', 'odt'].includes(extension(f.name)));
    return h(
      'details',
      { class: 'autres-formats' },
      h('summary', {}, `${pluriel(this.autres.length, 'fichier')} d’un autre format, non lu${this.autres.length > 1 ? 's' : ''}`),
      anciens ? h('p', {}, `Word ancien, .rtf ou .odt : ${MESSAGES.ancienWord.replace(/^O/, 'o')}`) : '',
      h('ul', {}, ...this.autres.map((f) => h('li', {}, f.webkitRelativePath.split('/').slice(1).join('/') || f.name))),
    );
  }

  private changerLot<C extends 'droits' | 'source'>(cle: C, valeur: (typeof this.lot)[C]) {
    // Une fiche corrigée à part garde sa valeur.
    for (const e of this.entrees) {
      const f: typeof this.lot = e.fiche;
      if (f[cle] === this.lot[cle]) f[cle] = valeur;
    }
    this.lot[cle] = valeur;
    if (this.choisie) this.choisir(this.choisie);
  }

  // ---------- États ----------

  private chercherDoublons() {
    const vus: Record<Nature, { titre: string; cleTitre: string; cleContenu: string }[]> = { chants: [], textes: [] };
    for (const e of this.entrees) {
      if (e.erreur) continue;
      const cleTitre = cleTexte(e.fiche.titre);
      const contenu = cleContenu(e.nature, e.fiche);
      const semblable = (x: { cleTitre: string; cleContenu: string }) => (!!cleTitre && x.cleTitre === cleTitre) || (!!contenu && x.cleContenu === contenu);
      const connue = this.bibliotheque[e.nature].find(semblable);
      const duLot = vus[e.nature].find(semblable);
      e.doublon = connue ? { titre: connue.titre, id: connue.id } : duLot && { titre: duLot.titre };
      if (!e.doublon?.id && e.decision === 'remplacer') e.decision = 'ignorer';
      vus[e.nature].push({ titre: e.fiche.titre, cleTitre, cleContenu: contenu });
    }
  }

  private etat(e: Entree): [classe: string, libelle: string] {
    if (e.erreur) return ['echec', 'Échec'];
    if (e.doublon) return ['doublon', 'Doublon'];
    if (e.raisons.length) return e.coche ? ['pret', 'Relu'] : ['averifier', 'À vérifier'];
    return ['pret', 'Prêt'];
  }

  private cochee(e: Entree): boolean {
    if (e.erreur) return false;
    if (e.doublon) return e.decision !== 'ignorer';
    return e.coche ?? !e.raisons.length;
  }

  private cocher(e: Entree, oui: boolean) {
    e.coche = oui;
    if (e.doublon) e.decision = !oui ? 'ignorer' : e.decision === 'ignorer' ? 'variante' : e.decision;
    this.majEtats();
  }

  /** Après une modification : doublons, états de la liste et de la fiche, aperçu. */
  private majEtats() {
    this.chercherDoublons();
    for (const e of this.entrees) this.majLigne(e);
    this.majBilan();
    this.majEtatFiche();
    cancelAnimationFrame(this.rendu);
    this.rendu = requestAnimationFrame(() => this.majApercu());
  }

  // ---------- Liste ----------

  private afficherListe() {
    for (const e of this.entrees) {
      e.ligne = h('li', {});
      this.majLigne(e);
    }
    this.listeFichiers.replaceChildren(...this.entrees.map((e) => e.ligne!));
    this.majBilan();
  }

  private majLigne(e: Entree) {
    const [classe, libelle] = this.etat(e);
    const nom = (!e.erreur && e.fiche.titre) || e.fichier.name;
    // La ligne n'est refaite que si elle change : le clavier garde sa place.
    const signature = JSON.stringify([classe, libelle, nom, this.cochee(e), e === this.choisie, e.raisons, e.nature]);
    if (e.ligne!.dataset.signature === signature) return;
    const active = document.activeElement;
    const focus = e.ligne!.contains(active) ? active!.tagName : '';
    e.ligne!.dataset.signature = signature;
    const case_ = h('input', { type: 'checkbox', checked: this.cochee(e), disabled: !!e.erreur, 'aria-label': `Importer : ${nom}` }) as HTMLInputElement;
    case_.addEventListener('change', () => this.cocher(e, case_.checked));
    e.ligne!.setAttribute('aria-current', String(e === this.choisie));
    e.ligne!.replaceChildren(
      case_,
      h(
        'button',
        { class: 'ligne-fiche', onclick: () => this.choisir(e) },
        h('span', { class: 'nom' }, nom),
        h('small', {}, h('b', { class: `etat ${classe}` }, libelle), e.nature !== this.nature ? ` · ${e.nature === 'chants' ? 'chant' : 'texte'}` : '', e.erreur ? ` · ${e.erreur}` : e.doublon || !e.raisons.length ? '' : ` · ${e.raisons.join(' · ')}`),
      ),
    );
    if (focus) e.ligne!.querySelector<HTMLElement>(focus)?.focus();
  }

  private majBilan() {
    const compte = (c: string) => this.entrees.filter((e) => this.etat(e)[0] === c).length;
    this.bilan.textContent = [
      pluriel(this.entrees.length, 'fiche'),
      compte('averifier') && `${compte('averifier')} à vérifier`,
      compte('doublon') && pluriel(compte('doublon'), 'doublon'),
      compte('echec') && `${compte('echec')} en échec`,
    ]
      .filter(Boolean)
      .join(' · ');
    const n = this.entrees.filter((e) => this.cochee(e)).length;
    this.boutonImporter.textContent = n ? `Importer ${n > 1 ? `les ${n} fiches cochées` : 'la fiche cochée'}` : 'Importer les fiches cochées';
    this.boutonImporter.disabled = !n;
  }

  // ---------- Fiche à relire ----------

  private choisir(e: Entree) {
    this.choisie = e;
    this.zoneFiche.scrollTop = 0;
    e.cartes = undefined;
    const ouvrir = window.ambonImport && h('button', { onclick: () => window.ambonImport!.ouvrirOriginal(e.fichier).catch(() => informer('Ouverture impossible', 'Ce fichier ne s’ouvre pas. Il a peut-être été déplacé.')) }, 'Ouvrir le fichier d’origine');
    if (e.erreur) {
      this.zoneFiche.replaceChildren(h('h3', {}, e.fichier.name), h('p', { class: 'alerte', role: 'alert' }, e.erreur), ouvrir ?? '');
      return this.majEtats();
    }
    const titre = entree(e.fiche.titre);
    titre.addEventListener('input', () => {
      e.fiche.titre = titre.value;
      this.majEtats();
    });
    const nature = liste(
      [
        ['chants', 'Chant'],
        ['textes', 'Texte'],
      ],
      e.nature,
    );
    nature.addEventListener('change', () => this.changerNature(e, nature.value as Nature));
    e.cartes = new CartesFiche(
      e.nature,
      lireParas(e),
      (p) => {
        e.corrigee = true;
        ecrire(e, p);
        this.majEtats();
      },
      (i) =>
        i ? [h('button', { title: 'Cette carte et les suivantes forment une autre fiche', 'aria-label': `Nouvelle fiche à partir de la carte ${i + 1}`, onclick: () => this.separer(e, i) }, 'Nouvelle fiche ici')] : [],
    );
    const changer = () => this.majEtats();
    this.zoneFiche.replaceChildren(
      h('div', { class: 'ligne-champs' }, champ('Titre', titre), champ('Bibliothèque', nature)),
      this.zoneEtat,
      h(
        'div',
        { class: 'groupe-boutons' },
        h('button', { onclick: () => this.titreDepuisTexte(e) }, 'Utiliser la première ligne comme titre'),
        e.separee ? h('button', { onclick: () => this.rejoindre(e) }, 'Rejoindre la fiche précédente') : '',
        ouvrir ?? '',
      ),
      ...this.optionsPdf(e),
      e.cartes.element,
      ...(e.nature === 'chants' ? champsChant(e.fiche as Chant, changer) : champsTexte(e.fiche as Texte, changer)),
    );
    this.majEtats();
  }

  /** Options de lecture d'un PDF : elles refont les cartes, « Annuler » ramène les précédentes. */
  private optionsPdf(e: Entree): HTMLElement[] {
    if (e.document?.source !== 'pdf' || e.separee) return [];
    const option = (cle: 'garderLignes' | 'sansRepetees', libelle: string) => {
      const c = h('input', { type: 'checkbox', checked: e[cle] }) as HTMLInputElement;
      c.addEventListener('change', () => {
        e[cle] = c.checked;
        e.cartes!.remplacer(redecouper(e));
        this.majEtats();
      });
      return h('label', { class: 'case-seule' }, c, libelle);
    };
    return [
      ...(e.nature === 'textes' ? [option('garderLignes', 'Garder les retours à la ligne du PDF')] : []),
      ...(e.document.lignes.some((l) => l.repetee) ? [option('sansRepetees', `${RAISON_REPETEES} : les retirer`)] : []),
    ];
  }

  private majEtatFiche() {
    const e = this.choisie;
    if (!e || e.erreur) return;
    const contenu: (HTMLElement | string)[] = [];
    if (e.doublon) {
      const choix = liste(
        [
          ['ignorer', 'Ignorer'],
          ['variante', 'Enregistrer comme variante'],
          ...(e.doublon.id ? ([['remplacer', 'Remplacer la fiche']] as const) : []),
        ],
        e.decision,
      );
      choix.addEventListener('change', () => {
        e.decision = choix.value as Decision;
        this.majEtats();
      });
      contenu.push(
        h('p', {}, h('b', {}, 'Doublon. '), `« ${e.doublon.titre} » existe déjà ${e.doublon.id ? 'dans la bibliothèque' : 'dans ce lot'}, avec le même titre ou le même contenu.`),
        champ('Que faire ?', choix),
      );
    }
    if (e.raisons.length) {
      contenu.push(h('p', {}, h('b', {}, 'À vérifier :')), h('ul', {}, ...e.raisons.map((r) => h('li', {}, r))));
      if (!e.doublon) contenu.push(h('button', { disabled: this.cochee(e), onclick: () => this.cocher(e, true) }, this.cochee(e) ? 'Relu, sera importé' : 'J’ai relu, importer cette fiche'));
    }
    const signature = JSON.stringify([e.doublon, e.decision, e.raisons, this.cochee(e), this.entrees.indexOf(e)]);
    if (this.zoneEtat.dataset.signature === signature) return;
    this.zoneEtat.dataset.signature = signature;
    this.zoneEtat.hidden = !contenu.length;
    this.zoneEtat.replaceChildren(...contenu);
  }

  private majApercu() {
    const e = this.choisie;
    if (!e || e.erreur) return this.apercu.replaceChildren();
    const bloc = { ...nouveauBloc(e.nature === 'chants' ? 'chant' : 'texte'), ...(e.nature === 'chants' ? chantVersBloc(e.fiche as Chant) : texteVersBloc(e.fiche as Texte)) };
    const fin = { para: paragraphes(bloc).length, mot: 0 };
    this.apercu.replaceChildren(rendreFragment({ bloc, debut: DEBUT, fin, premier: true, dernier: true }, { biblio: new Map(), reglages: REGLAGES_PAR_DEFAUT, impression: false }));
  }

  // ---------- Corrections ----------

  private changerNature(e: Entree, nature: Nature) {
    const ancienne = e.fiche;
    const paras = e.cartes!.paras();
    e.nature = nature;
    e.fiche = { ...nouvelleFiche(nature), titre: ancienne.titre, temps: ancienne.temps, source: ancienne.source, droits: ancienne.droits, etiquettes: ancienne.etiquettes, importe: ancienne.importe } as Chant | Texte;
    if (e.corrigee || e.separee) ecrire(e, paras.map((p) => ({ ...p, refrain: undefined })));
    else redecouper(e);
    this.choisir(e);
  }

  private titreDepuisTexte(e: Entree) {
    const [premiere, ...suite] = e.cartes!.paras();
    const texte = premiere ? texteDe(premiere) : '';
    const ligne = texte.split('\n')[0].trim();
    if (!ligne) return;
    const reste = { ...premiere, segments: extraire(premiere.segments, texte.indexOf('\n') < 0 ? texte.length : texte.indexOf('\n') + 1, Infinity) };
    e.fiche.titre = ligne;
    e.cartes!.remplacer(texteDe(reste).trim() ? [reste, ...suite] : suite);
    this.zoneFiche.querySelector('input')!.value = ligne;
  }

  private separer(e: Entree, i: number) {
    const paras = e.cartes!.paras();
    const fiche: Chant | Texte = { ...JSON.parse(JSON.stringify(e.fiche)), id: nouvelId(e.nature === 'chants' ? 'chant' : 'texte'), titre: `${e.fiche.titre} (suite)` };
    const nouvelle: Entree = { ...e, fiche, cartes: undefined, ligne: undefined, raisons: ['Fiche séparée : titre à vérifier'], corrigee: true, separee: true, coche: undefined, decision: 'ignorer' };
    ecrire(e, paras.slice(0, i));
    ecrire(nouvelle, paras.slice(i));
    e.corrigee = true;
    this.entrees.splice(this.entrees.indexOf(e) + 1, 0, nouvelle);
    this.chercherDoublons();
    this.afficherListe();
    this.choisir(nouvelle);
  }

  private rejoindre(e: Entree) {
    const i = this.entrees.indexOf(e);
    const precedente = this.entrees[i - 1];
    const suite = lireParas(e).map((p) => ({ ...p, refrain: undefined }));
    ecrire(precedente, [...lireParas(precedente), ...suite]);
    this.entrees.splice(i, 1);
    this.chercherDoublons();
    this.afficherListe();
    this.choisir(precedente);
  }

  // ---------- Enregistrement ----------

  private async importer() {
    const retenues = this.entrees.filter((e) => this.cochee(e));
    const refuser = (e: Entree, titre: string, message: string) => {
      this.choisir(e);
      informer(titre, message);
    };
    const remplacees = new Set<string>();
    for (const e of retenues) {
      if (!e.fiche.titre.trim()) return refuser(e, 'Titre manquant', `Donnez un titre à la fiche venue de « ${e.fichier.name} ».`);
      if (!cleContenu(e.nature, e.fiche)) return refuser(e, 'Fiche vide', `« ${e.fiche.titre} » ne contient aucun texte. Décochez-la ou complétez-la.`);
      if (e.doublon?.id && e.decision === 'remplacer') {
        if (remplacees.has(e.doublon.id)) return refuser(e, 'Fiche remplacée deux fois', `Deux fichiers du lot remplacent « ${e.doublon.titre} ». Gardez-en un seul.`);
        remplacees.add(e.doublon.id);
      }
    }
    this.boutonImporter.disabled = true;
    try {
      await enregistrerLot(await Promise.all(retenues.map((e) => this.preparer(e))));
    } catch (err) {
      console.warn('Enregistrement du lot impossible', err);
      this.majBilan();
      return informer('Import impossible', 'La bibliothèque n’a pas pu être modifiée. Aucune fiche n’a été ajoutée ; vos corrections sont toujours là.');
    }
    this.fermer();
    await this.recharger();
    const echecs = this.entrees.filter((e) => e.erreur).length;
    const ignorees = this.entrees.length - retenues.length - echecs;
    const ajoutees = retenues.length - remplacees.size;
    const attente = retenues.filter((e) => e.fiche.droits === 'attente').length;
    informer(
      'Import terminé',
      `${[pluriel(ajoutees, 'fiche', 'ajoutée'), pluriel(remplacees.size, 'remplacée'), pluriel(ignorees, 'ignorée'), `${echecs} en échec`].join(', ')}.` +
        (attente ? ` Droits « En attente » sur ${pluriel(attente, 'fiche')} : une alerte s’affichera avant l’export.` : ''),
    );
  }

  private async preparer(e: Entree): Promise<FicheDeLot> {
    const fiche = JSON.parse(JSON.stringify(e.fiche)) as Chant | Texte;
    fiche.titre = fiche.titre.trim();
    const id = e.doublon?.id;
    if (e.doublon && e.decision === 'variante') {
      if (id) fiche.varianteDe = id;
      if (cleTexte(e.doublon.titre) === cleTexte(fiche.titre)) fiche.titre += ' (variante)';
    }
    if (id && e.decision === 'remplacer') {
      const ancienne = ((await charger(e.nature)) as (Chant | Texte)[]).find((f) => f.id === id);
      if (ancienne) {
        // Un champ laissé vide à l'import n'efface pas celui de la fiche remplacée.
        const vide = (v: unknown) => v === '' || v === undefined || (Array.isArray(v) && !v.length);
        const texte = ['refrain', 'couplets', 'contenu', 'riche'];
        const f = fiche as unknown as Record<string, unknown>;
        for (const [cle, valeur] of Object.entries(ancienne)) if (vide(f[cle]) && !texte.includes(cle)) f[cle] = valeur;
        Object.assign(fiche, { id, cree: ancienne.cree, favori: ancienne.favori, etiquettes: [...new Set([...ancienne.etiquettes, ...fiche.etiquettes])] });
      }
    }
    return { collection: e.nature, fiche } as FicheDeLot;
  }
}
