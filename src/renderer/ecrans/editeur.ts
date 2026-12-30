// Écran d'édition d'un livret : blocs, aperçu des pages, images aimantées, exports.

import { avis } from '../menu';
import type { Bloc, ImageDansBloc, Livret, PositionImage, TypeBloc } from '../model';
import { LIBELLES_POSITION, POLICE_LISIBLE_MIN, REGLAGES_PAR_DEFAUT, libellePage, nouveauBloc, nouvelId, positionPour } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
import { miseEnPageAutomatique, paginer, type ResultatPagination } from '../layout/pagination';
import { construireToutesLesPages, remplissage } from '../layout/pages';
import { controlerAvantExport, imagesTropPetites, preparerImpression, appliquerAllegement, attendreImagesEtPolices, type TypeSortie } from '../export/sortie';
import { installerGlisser, type SourceGlisser } from '../editor/glisser';
import { chercherDeLaPlace, videImportant, type Suggestion } from '../layout/optimisation';
import { construireApercu, resumeApercu, type VueApercu, type ZoomApercu } from './apercu';
import { $, champ, h, icone, ICONES, modale, informer } from '../ui';
import type { FicheLivret } from '../donnees/types';
import { enregistrer, maintenant } from '../donnees/depot';
import { choisirDansBibliotheque } from './choix';
import { noterUtilisations } from './chants';
import { importerImagePerso } from './images';
import { EcranPage, type OptionsModifier } from './ecran-page';
import { EditionTexte, sansPerdreLaSelection } from './edition-texte';
import { FenetreTexte } from './fenetre-texte';
import { paragraphes } from '../texte/riche';

declare global {
  interface Window {
    /** Pont Electron (preload). Absent dans un navigateur. */
    ambon?: {
      exporterPdf(o: { type: 'pdf-impression' | 'pdf-leger'; nom: string }): Promise<string | null>;
      exporterPng(o: { pages: string[]; nom: string; base: string }): Promise<string | null>;
    };
    /** Accès pour les tests automatisés. */
    __ambon?: unknown;
  }
}

const ZOOM = 0.85;

let livret: Livret;
let fiche: FicheLivret;
let ecranActif = false;
let retourListe: () => void = () => undefined;
let biblio: Map<string, ImageBibliotheque>;
let selection: string | null = null;
let imageSelectionnee: string | null = null;
let filtreImages: 'tout' | 'illustration' | 'filigrane' | 'ornement' | 'perso' = 'tout';
let derniereFusion: { cle: string; t: number } | null = null;
const passe: string[] = [];
const futur: string[] = [];
let resultat: ResultatPagination | null = null;
/** Aperçu avant impression : lecture seule, à la place de la zone centrale. */
let modeApercu = false;
let vueApercu: VueApercu = 'livret';
let zoomApercu: ZoomApercu = 'ajuster';

/**
 * Écriture sur la page (docs/EDITEUR.md). Null : ancien éditeur, avec panneau de droite et fenêtre flottante, gardé en
 * secours pendant une version. À retirer ensuite : `rendrePanneau`, `suivreEdition`, `fenetre-texte.ts` et ce choix.
 */
let ecranPage: EcranPage | null = null;
const CLE_EDITEUR = 'ambon.editeur';
const ancienEditeur = () => localStorage.getItem(CLE_EDITEUR) === 'ancien';

// ---------- État, historique, sauvegarde ----------

let minuterieSauvegarde = 0;
function sauver() {
  fiche.livret = livret;
  const titre = livret.blocs.find((b) => b.type === 'titre')?.titre.replace(/\s+/g, ' ').trim();
  if (titre && fiche.titre !== titre && fiche.titre === fiche.livret.titre) fiche.titre = titre;
  clearTimeout(minuterieSauvegarde);
  minuterieSauvegarde = window.setTimeout(() => void enregistrer('livrets', fiche), 400);
}

function modifier(fn: (l: Livret) => void, opts: OptionsModifier = {}) {
  const avant = JSON.stringify(livret);
  const maintenant = Date.now();
  const fusionner = opts.fusion && derniereFusion && derniereFusion.cle === opts.fusion && maintenant - derniereFusion.t < 1500;
  if (!fusionner) {
    passe.push(avant);
    if (passe.length > 1000) passe.shift();
  }
  derniereFusion = opts.fusion ? { cle: opts.fusion, t: maintenant } : null;
  futur.length = 0;
  fn(livret);
  sauver();
  if (opts.rendu === 'maintenant') rendre(opts.panneau ?? true);
  else if (!opts.rendu) planifierRendu(opts.panneau ?? true);
}

function annuler() {
  const p = passe.pop();
  if (!p) return;
  futur.push(JSON.stringify(livret));
  livret = JSON.parse(p);
  derniereFusion = null;
  sauver();
  planifierRendu(true);
}

function retablir() {
  const f = futur.pop();
  if (!f) return;
  passe.push(JSON.stringify(livret));
  livret = JSON.parse(f);
  derniereFusion = null;
  sauver();
  planifierRendu(true);
}

/** Édition du texte affichée dans le panneau, et le bloc concerné. */
let edition: { blocId: string; texte: EditionTexte } | null = null;

/** Le même texte, en grand, dans une fenêtre qui suit le bloc sélectionné. */
const fenetre = new FenetreTexte(() => basculerFenetre(false));

function basculerFenetre(ouverte: boolean) {
  fenetre.ouverte = ouverte;
  rendrePanneau();
  if (ouverte) edition?.texte.entrer();
}

const blocSelectionne = () => livret.blocs.find((b) => b.id === selection) ?? null;

// ---------- Rendu ----------

let minuterie = 0;
let panneauARefaire = false;
function planifierRendu(panneau: boolean) {
  panneauARefaire ||= panneau;
  clearTimeout(minuterie);
  minuterie = window.setTimeout(() => {
    if (ecranPage?.edition.enComposition) return planifierRendu(false);
    rendre(panneauARefaire);
    panneauARefaire = false;
  }, 60);
}

function rendre(panneau = true) {
  if (selection && !blocSelectionne()) selection = null;
  rendreApercu();
  rendreListeBlocs();
  if (ecranPage) {
    if (panneau) ecranPage.rendreBarre();
  } else {
    if (panneau) rendrePanneau();
    else fenetre.titrer(blocSelectionne()?.titre ?? '');
    suivreEdition();
  }
  $('#btn-annuler').toggleAttribute('disabled', passe.length === 0);
  $('#btn-retablir').toggleAttribute('disabled', futur.length === 0);
}

// ---------- L'aperçu suit le passage en cours d'édition ----------

/** Dernier passage montré, et sa page : on ne défile que si l'un des deux change, pas à chaque lettre. */
let suivi = { passage: '', page: '' };
/** L'utilisateur a pris la main sur l'aperçu : on n'y touche plus jusqu'au prochain changement de passage. */
let suiviEnPause = false;

function suivreEdition() {
  if (!ecranActif || ecranPage || modeApercu || !selection) return;
  const curseur = edition?.blocId === selection ? edition.texte.passage() : null;
  // Une image qu'on place n'est pas un texte qu'on édite : la page reste sous la souris.
  if (!curseur && imageSelectionnee) return;
  const passage = `${selection}/${curseur?.para ?? ''}`;
  const blocs = document.querySelectorAll<HTMLElement>(`.planche .bloc[data-bloc-id="${selection}"]`);
  let cible: HTMLElement | undefined = blocs[0];
  if (curseur) {
    // Un paragraphe coupé entre deux colonnes ou deux pages a plusieurs morceaux : celui du curseur.
    let reste = curseur.pos;
    for (const p of [...blocs].flatMap((b) => [...b.querySelectorAll<HTMLElement>(`[data-p="${curseur.para}"]`)])) {
      cible = p;
      reste -= p.textContent!.length;
      if (reste <= 0) break;
    }
  }
  if (!cible) return;
  const page = cible.closest<HTMLElement>('.page')?.dataset.cle ?? '';
  const change = passage !== suivi.passage;
  if (!change && page === suivi.page) return;
  suivi = { passage, page };
  if (change && curseur) suiviEnPause = false;
  if (suiviEnPause) return;
  const zone = $('.apercu');
  const vue = zone.getBoundingClientRect();
  const r = cible.getBoundingClientRect();
  // Déjà visible : la vue ne bouge pas. D'un long passage, le début suffit.
  if (r.top >= vue.top && Math.min(r.bottom, r.top + vue.height / 2) <= vue.bottom) return;
  zone.scrollTop += r.top - vue.top - 80;
}

document.addEventListener('selectionchange', suivreEdition);
document.addEventListener('pointerdown', (e) => (suiviEnPause = !!(e.target as Element).closest?.('.apercu')), true);
document.addEventListener('wheel', (e) => (suiviEnPause ||= !!(e.target as Element).closest?.('.apercu')), { capture: true, passive: true });

function rendreApercu() {
  if (modeApercu) return rendreApercuImpression();
  resultat = paginer(livret, biblio, livret.reglages);
  const pages = construireToutesLesPages(resultat);
  if (ecranPage) {
    ecranPage.afficherPages(pages);
    return rendreBandeau();
  }
  const planche = $('.planche');
  planche.replaceChildren();
  resultat.pages.forEach((p) => {
    const el = pages.get(p.cle)!;
    const taux = remplissage(p);
    const enTrop = p.cle.startsWith('x');
    const cadre = h(
      'div',
      { class: 'cadre-page' },
      h('div', { class: 'echelle', style: `width:${148 * ZOOM}mm;height:${210 * ZOOM}mm` }, el),
      h(
        'div',
        { class: 'legende' },
        enTrop ? `Page en trop ${p.cle.slice(1)}` : libellePage(p.cle),
        h('div', { class: `jauge${taux > 1 || p.tropPlein ? ' pleine' : ''}`, title: `Remplissage ${Math.round(taux * 100)} %` }, h('div', { style: `width:${Math.min(100, taux * 100)}%` })),
        `${Math.round(taux * 100)} %`,
      ),
    );
    el.style.transform = `scale(${ZOOM})`;
    el.style.transformOrigin = '0 0';
    planche.appendChild(cadre);
  });
  planche.querySelectorAll<HTMLElement>('.bloc').forEach((b) => b.classList.toggle('selectionne', b.dataset.blocId === selection));
  planche.querySelectorAll<HTMLElement>('.image-bloc').forEach((i) => i.classList.toggle('image-selectionnee', i.dataset.imageBloc === imageSelectionnee));
  rendreBandeau();
}

// ---------- Aperçu avant impression ----------

function basculerApercu(actif: boolean, blocId: string | null = null) {
  modeApercu = actif;
  $('.ecran-editeur').classList.toggle('mode-apercu', actif);
  $('#btn-apercu').setAttribute('aria-pressed', String(actif));
  $('#btn-apercu').textContent = actif ? 'Retour à l’édition' : 'Aperçu avant impression';
  if (!actif) {
    $('.apercu-impression').replaceChildren();
    if (blocId) selection = blocId;
    if (ecranPage) return ecranPage.choisir(selection, null, !!blocId);
  }
  rendre(true);
  $('.apercu').scrollTop = 0;
  suivi = { passage: '', page: '' };
  suiviEnPause = false;
  suivreEdition();
}

function rendreApercuImpression() {
  const zone = $('.apercu-impression');
  const largeurDispo = $('.apercu').clientWidth;
  const { contenu, resultat: res } = construireApercu(livret, biblio, { vue: vueApercu, zoom: zoomApercu, largeurDispo });
  resultat = res;
  const onglet = (v: VueApercu, t: string) =>
    h(
      'button',
      {
        role: 'tab',
        'aria-selected': String(vueApercu === v),
        'aria-pressed': String(vueApercu === v),
        'data-vue': v,
        onclick: () => {
          vueApercu = v;
          rendreApercuImpression();
        },
      },
      t,
    );
  const zoom = h('select', { 'aria-label': 'Zoom' }) as HTMLSelectElement;
  const valeurs: [string, string][] = [['ajuster', 'Ajuster à la fenêtre'], ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %']];
  if (typeof zoomApercu === 'number' && !valeurs.some(([v]) => Number(v) === zoomApercu)) valeurs.push([String(zoomApercu), `${Math.round(zoomApercu * 100)} %`]);
  valeurs.forEach(([v, t]) => zoom.appendChild(h('option', { value: v, selected: String(zoomApercu) === v }, t)));
  zoom.addEventListener('change', () => {
    zoomApercu = zoom.value === 'ajuster' ? 'ajuster' : Number(zoom.value);
    rendreApercuImpression();
  });
  const remplir = h('input', { type: 'checkbox', checked: !!livret.remplirPages }) as HTMLInputElement;
  remplir.addEventListener('change', () => modifier((l) => (l.remplirPages = remplir.checked)));
  const alertes = controlerAvantExport(livret, biblio);
  zone.replaceChildren(
    h(
      'div',
      { class: 'ap-entete' },
      h('div', { class: 'ap-onglets', role: 'tablist' }, onglet('livret', 'Livret plié'), onglet('feuilles', 'Feuilles à imprimer'), onglet('mail', 'Mail')),
      zoom,
      h('label', { class: 'ap-option', title: 'Répartit la place restante entre les blocs de chaque page (espacement jusqu’à 150 %). S’applique aussi aux exports.' }, remplir, 'Répartir l’espace restant'),
      h('span', { class: 'info' }, resumeApercu(livret)),
    ),
    alertes.length
      ? h('ul', { class: 'ap-alertes' }, ...alertes.map((a) => h('li', { class: a.niveau }, a.message)))
      : h('p', { class: 'ap-ok' }, 'Prêt à exporter : aucune alerte.'),
    contenu,
  );
  rendreBandeau();
}

function rendreBandeau() {
  const r = resultat!;
  const b = $('.bandeau');
  b.replaceChildren();
  // Sur la page, le pied d'écran dit déjà si le livret tient : le bandeau ne montre que ce qui demande une décision.
  const surPage = !!ecranPage && !modeApercu;
  const remplis = r.pages
    .filter((p) => !p.cle.startsWith('x'))
    .map((p) => `${libellePage(p.cle).toLowerCase()} à ${Math.round(remplissage(p) * 100)} %`)
    .join(', ');
  if (surPage) b.replaceChildren();
  else if (r.tient) b.append(h('span', { class: 'ok' }, `Remplissage : ${remplis}. Aucun débordement.`));
  else {
    const raison = r.pages.some((p) => p.tropPlein) ? 'Un paragraphe est plus haut qu’une page.' : `Le contenu dépasse de ${r.pagesEnTrop} page${r.pagesEnTrop > 1 ? 's' : ''}.`;
    b.append(h('span', { class: 'alerte', role: 'alert' }, `Débordement : ${raison} Aucun texte n’est coupé.`), h('button', { class: 'principal', onclick: lancerMiseEnPageAuto }, 'Mise en page automatique'));
  }
  if (!surPage && (!r.tient || videImportant(r))) b.append(h('button', { onclick: proposerDeLaPlace }, 'Chercher de la place'));
  // Une feuille (ou l'encart) devenue inutile : proposer de la retirer, jamais automatiquement.
  if (r.tient && livret.encart && r.pagesOccupees <= livret.pages)
    b.append(h('span', { class: 'info' }, 'Le contenu tient sans l’encart.'), h('button', { onclick: () => modifier((l) => (l.encart = false)) }, 'Retirer l’encart'));
  else if (r.tient && livret.pages > 4 && r.pagesOccupees <= livret.pages - 4)
    b.append(
      h('span', { class: 'info' }, `Le contenu tient de nouveau sur ${livret.pages - 4} pages.`),
      h('button', { onclick: () => modifier((l) => (l.pages -= 4)) }, 'Retirer la dernière feuille'),
    );
  for (const p of r.pages)
    for (const t of p.tourner) b.append(h('span', { class: 'alerte' }, `« ${t} » : il faut tourner la page pendant le chant (${libellePage(p.cle).toLowerCase()}).`));
  if (livret.reglages.taillePolice < POLICE_LISIBLE_MIN)
    b.append(h('span', { class: 'alerte' }, `Texte à ${String(livret.reglages.taillePolice).replace('.', ',')} pt : lisibilité réduite pour les personnes âgées.`));
  else {
    // Une partie réduite à la main dans un bloc peut passer sous le seuil alors que le livret est au-dessus.
    const reduits = livret.blocs.filter((x) => x.type !== 'titre' && paragraphes(x).some((para) => para.segments.some((seg) => (livret.reglages.taillePolice * (seg.taille ?? 100)) / 100 < POLICE_LISIBLE_MIN)));
    if (reduits.length) b.append(h('span', { class: 'alerte' }, `Texte réduit sous ${POLICE_LISIBLE_MIN} pt dans ${reduits.map((x) => `« ${x.titre} »`).join(', ')} : lisibilité réduite.`));
  }
  const g = livret.reglages;
  const modifie = g.espacement !== 1 || g.echelleImages !== 1 || g.taillePolice !== REGLAGES_PAR_DEFAUT.taillePolice;
  if (!surPage || modifie) b.append(
    h(
      'span',
      { class: 'info' },
      `Espacement ${Math.round(g.espacement * 100)} %, images ${Math.round(g.echelleImages * 100)} %, texte ${String(g.taillePolice).replace('.', ',')} pt. ${livret.pages} pages${livret.encart ? ' + encart' : ''}.`,
    ),
  );
  if (modifie) b.append(h('button', { onclick: () => modifier((l) => (l.reglages = { ...REGLAGES_PAR_DEFAUT })) }, 'Rétablir les réglages'));
  const petites = imagesTropPetites(r, biblio, livret);
  if (petites.length) b.append(h('span', { class: 'alerte' }, `Image trop petite pour l’impression : ${petites.join(', ')}.`));
  b.hidden = surPage && !b.childElementCount;
}

const LIBELLE_TYPE: Record<TypeBloc, string> = { titre: 'Titre', texte: 'Texte', chant: 'Chant', image: 'Image seule' };

function resumeBloc(b: Bloc) {
  if (b.type === 'image') return `${LIBELLE_TYPE.image}${b.pageSuivante ? ', page suivante' : ''}`;
  const morceaux = [LIBELLE_TYPE[b.type]];
  if (b.type !== 'titre') morceaux.push(`${b.colonnes} colonne${b.colonnes > 1 ? 's' : ''}`);
  if (b.pageSuivante) morceaux.push('page suivante');
  if (b.images.length) morceaux.push(b.images.some((i) => i.position === 'filigrane') ? 'filigrane' : `${b.images.length} image${b.images.length > 1 ? 's' : ''}`);
  return morceaux.join(', ');
}

/** « p. 2 » : page où commence le bloc. */
function pageDuBloc(id: string): string {
  const cle = resultat?.pages.find((p) => p.fragments.some((f) => f.bloc.id === id))?.cle ?? '';
  return cle.startsWith('x') ? 'en trop' : cle.startsWith('e') ? `enc. ${cle.slice(1)}` : cle && `p. ${cle.slice(1)}`;
}

let blocGlisse: string | null = null;
function rendreListeBlocs() {
  const ul = $('.liste-blocs');
  ul.replaceChildren();
  livret.blocs.forEach((b, i) => {
    const li = h(
      'li',
      {
        draggable: 'true',
        'data-bloc-id': b.id,
        'aria-selected': String(b.id === selection),
        ondragstart: (e: DragEvent) => {
          blocGlisse = b.id;
          e.dataTransfer!.effectAllowed = 'move';
        },
        ondragover: (e: DragEvent) => {
          if (!blocGlisse) return;
          e.preventDefault();
          li.classList.add('survol-depot');
        },
        ondragleave: () => li.classList.remove('survol-depot'),
        ondrop: (e: DragEvent) => {
          e.preventDefault();
          li.classList.remove('survol-depot');
          const de = livret.blocs.findIndex((x) => x.id === blocGlisse);
          blocGlisse = null;
          if (de < 0 || de === i) return;
          modifier((l) => {
            const [x] = l.blocs.splice(de, 1);
            l.blocs.splice(i, 0, x);
          });
        },
      },
      h('span', { class: 'poignee', title: 'Glisser pour déplacer', 'aria-hidden': 'true' }, '⋮⋮'),
      h('button', { class: 'nom', onclick: () => choisirBloc(b.id) }, ecranPage ? b.titre || '(sans titre)' : `${i + 1}. ${b.titre || '(sans titre)'}`, h('small', {}, resumeBloc(b))),
      ecranPage ? h('span', { class: 'page-bloc' }, pageDuBloc(b.id)) : null,
    );
    ul.appendChild(li);
  });
}

function rendreBibliotheque() {
  const grille = $('.grille-images');
  grille.replaceChildren();
  for (const img of biblio.values()) {
    if (img.masquee) continue;
    if (filtreImages === 'perso' ? !img.perso : filtreImages !== 'tout' && !img.usage.includes(filtreImages)) continue;
    grille.appendChild(
      h(
        'button',
        {
          class: 'vignette',
          'data-image-id': img.id,
          title: `${img.titre}\nCliquer pour ajouter au bloc sélectionné, ou glisser sur un bloc.`,
        },
        h('img', { src: urlImage(img), alt: '' }),
        h('span', {}, img.titre),
      ),
    );
  }
  document.querySelectorAll<HTMLButtonElement>('.filtre-images button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtre === filtreImages)));
}

function curseur(libelle: string, valeur: number, min: number, max: number, surChange: (v: number) => void) {
  const sortie = h('span', {}, `${valeur} %`);
  const input = h('input', { type: 'range', min: String(min), max: String(max), value: String(valeur), 'aria-label': libelle }) as HTMLInputElement;
  input.addEventListener('input', () => {
    sortie.textContent = `${input.value} %`;
    surChange(Number(input.value));
  });
  return h('div', { class: 'curseur' }, h('span', {}, libelle), input, sortie);
}

/** Valeur chiffrée : − et + par pas de 5, ou saisie directe. */
function echelle(libelle: string, valeur: number, min: number, max: number, surChange: (v: number) => void, unite = '%', ecart = 5) {
  const saisie = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': `${libelle} en ${unite}` }) as HTMLInputElement;
  saisie.value = String(valeur);
  const regler = (v: number) => {
    valeur = Math.round(Math.min(max, Math.max(min, v)));
    saisie.value = String(valeur);
    surChange(valeur);
  };
  saisie.addEventListener('change', () => regler(Number(saisie.value.replace(',', '.').replace(unite, '')) || valeur));
  const pas = (signe: string, d: number, aide: string) => h('button', { title: aide, 'aria-label': aide, onclick: () => regler(valeur + Math.sign(d) * ecart) }, signe);
  return h('div', { class: 'echelle-image' }, h('span', {}, libelle), pas('−', -5, `${libelle} : moins`), saisie, h('span', {}, unite), pas('+', 5, `${libelle} : plus`));
}

/** Placement, largeur et opacité d'une image : dans la barre de la page, ou dans le panneau de l'ancien éditeur. */
function reglagesImage(b: Bloc, img: ImageDansBloc) {
  const select = h('select', { 'aria-label': 'Placement' }) as HTMLSelectElement;
  (Object.keys(LIBELLES_POSITION) as PositionImage[]).forEach((p) => {
    if (positionPour(b, p) !== p) return;
    // Sur une colonne, le haut et le bas du centre portent leur nom habituel, complété.
    const enPlus = positionPour(b, 'centre') === p ? ' (centre haut)' : positionPour(b, 'centre-bas') === p ? ' (centre bas)' : '';
    select.appendChild(h('option', { value: p, selected: p === positionPour(b, img.position) }, LIBELLES_POSITION[p] + (p.startsWith('centre') ? '' : enPlus)));
  });
  if (b.type === 'image') select.replaceChildren(h('option', { value: 'centre', selected: !img.frise && img.largeur < 100 }, 'Image centrée'), h('option', { value: 'pleine', selected: !img.frise && img.largeur >= 100 }, 'Toute la largeur'), h('option', { value: 'frise', selected: !!img.frise }, 'Motif répété'));
  select.addEventListener('change', () => {
    if (b.type !== 'image') return deplacerImage(b.id, img.id, b.id, select.value as PositionImage);
    modifier((l) => {
      const x = trouverImage(l, b.id, img.id)!;
      x.frise = select.value === 'frise' ? 8 : undefined;
      if (select.value !== 'frise') x.largeur = select.value === 'pleine' ? 100 : 30;
    });
  });
  return {
    placement: select as HTMLElement,
    largeur: img.frise ? echelle('Hauteur', img.frise, 4, 30, (v) => modifier((l) => (trouverImage(l, b.id, img.id)!.frise = v), { fusion: `frise-${img.id}`, panneau: false }), 'mm', 1) : (ancienEditeur() ? curseur : echelle)('Largeur', img.largeur, 8, 100, (v) =>
      modifier(
        (l) => {
          trouverImage(l, b.id, img.id)!.largeur = v;
        },
        { fusion: `largeur-${img.id}`, panneau: false },
      ),
    ),
    opacite: (ancienEditeur() ? curseur : echelle)('Opacité', Math.round(img.opacite * 100), 5, 100, (v) =>
      modifier(
        (l) => {
          trouverImage(l, b.id, img.id)!.opacite = v / 100;
        },
        { fusion: `opacite-${img.id}`, panneau: false },
      ),
    ),
    retirer: () =>
      modifier((l) => {
        const x = l.blocs.find((y) => y.id === b.id)!;
        x.images = x.images.filter((y) => y.id !== img.id);
        // Sans son image, un bloc image n'a plus rien à montrer.
        if (x.type === 'image') l.blocs.splice(l.blocs.indexOf(x), 1);
      }),
  };
}

function carteImage(b: Bloc, img: ImageDansBloc) {
  const info = biblio.get(img.imageId);
  const r = reglagesImage(b, img);
  return h(
    'div',
    { class: `carte-image${img.id === imageSelectionnee ? ' image-selectionnee' : ''}` },
    h(
      'div',
      { class: 'entete-carte' },
      info ? h('img', { src: urlImage(info), alt: '' }) : null,
      h('b', {}, info?.titre ?? 'Image introuvable'),
    ),
    h('div', { class: 'champ' }, h('span', { class: 'libelle' }, 'Placement'), r.placement),
    r.largeur,
    r.opacite,
    h('button', { onclick: r.retirer }, 'Retirer l’image'),
  );
}

function rendrePanneau() {
  const p = $('.panneau.droite');
  const defilement = $('.corps-panneau', p)?.scrollTop ?? 0;
  p.replaceChildren();
  const b = blocSelectionne();
  $('.espace-travail').classList.toggle('edition-texte', !!b && b.type !== 'titre' && b.type !== 'image');
  if (!b || b.type === 'titre' || b.type === 'image') {
    edition = null;
    fenetre.masquer();
  }
  if (!b) {
    p.append(h('h3', {}, 'Bloc sélectionné'), h('p', { class: 'vide' }, 'Cliquez sur un bloc dans l’aperçu ou dans la liste.'));
    return;
  }
  const maj = (fn: (x: Bloc) => void, fusion?: string) =>
    modifier((l) => fn(l.blocs.find((x) => x.id === b.id)!), { fusion, panneau: !fusion });
  const texte = (val: string, cle: keyof Bloc) => {
    const el = h('input', { type: 'text' }) as HTMLInputElement;
    el.value = val;
    el.addEventListener('input', () => maj((x) => ((x as unknown as Record<string, unknown>)[cle] = el.value), `${b.id}-${String(cle)}`));
    return el;
  };
  const index = livret.blocs.findIndex((x) => x.id === b.id);
  const entete = h(
    'div',
    { class: 'entete-bloc' },
    h('h3', {}, `Bloc : ${LIBELLE_TYPE[b.type].toLowerCase()}`),
    h('button', { disabled: index === 0, onclick: () => modifier((l) => l.blocs.splice(index - 1, 0, ...l.blocs.splice(index, 1))) }, 'Monter'),
    h('button', { disabled: index === livret.blocs.length - 1, onclick: () => modifier((l) => l.blocs.splice(index + 1, 0, ...l.blocs.splice(index, 1))) }, 'Descendre'),
    h(
      'button',
      {
        onclick: () => dupliquerBloc(index),
      },
      'Dupliquer',
    ),
    h(
      'button',
      {
        class: 'danger',
        onclick: () => {
          selection = null;
          modifier((l) => l.blocs.splice(index, 1));
        },
      },
      'Supprimer le bloc',
    ),
  );
  const images = [
    h('h3', {}, 'Images'),
    b.images.length ? null : h('p', { class: 'vide' }, 'Glissez une image de la bibliothèque sur ce bloc, ou cliquez sur une vignette.'),
    ...b.images.map((img) => carteImage(b, img)),
  ].filter((x) => x !== null);

  if (b.type === 'image') {
    p.append(entete, ...images);
    return;
  }

  if (b.type === 'titre') {
    p.append(
      entete,
      champ('Titre du livret', texte(b.titre, 'titre')),
      champ('Sous-titre (paroisse, date)', texte(b.sousTitre ?? '', 'sousTitre')),
      h(
        'button',
        { class: 'principal', onclick: () => importerImage({ usage: 'logo', versBloc: b.id }) },
        b.images.some((i) => biblio.get(i.imageId)?.usage.includes('logo')) ? 'Changer le logo de la paroisse' : 'Ajouter le logo de la paroisse',
      ),
      h('p', { class: 'vide' }, 'Le logo se place en haut à gauche, à côté du titre. Vous pouvez ensuite le glisser ailleurs ou changer sa taille.'),
      ...images,
    );
    return;
  }

  const colonnes = h(
    'div',
    { class: 'champ champ-colonnes' },
    h('span', { class: 'libelle' }, 'Colonnes'),
    h(
      'div',
      { class: 'groupe-boutons', role: 'group', 'aria-label': 'Colonnes' },
      ...([1, 2] as const).map((n) =>
        h(
          'button',
          {
            'aria-pressed': String(b.colonnes === n),
            onclick: () =>
              maj((x) => {
                x.colonnes = n;
                x.images.forEach((i) => (i.position = positionPour(x, i.position)));
              }),
          },
          String(n),
        ),
      ),
    ),
  );
  const choisir = (collection: 'chants' | 'textes' | 'notes', libelle: string) =>
    h(
      'button',
      {
        class: collection === 'notes' ? '' : 'principal',
        onclick: () =>
          choisirDansBibliotheque(collection, (valeurs) => {
            edition = null;
            modifier((l) => {
              Object.assign(l.blocs.find((x) => x.id === b.id)!, valeurs);
            });
          }),
      },
      libelle,
    );
  const choix = b.type === 'chant' ? [choisir('chants', 'Choisir un chant dans la bibliothèque')] : [choisir('textes', 'Choisir un texte dans la bibliothèque'), choisir('notes', 'Choisir une note dans la bibliothèque')];
  const zoneTexte = new EditionTexte(
    {
      bloc: () => livret.blocs.find((x) => x.id === b.id)!,
      modifier: (fn, fusion) => modifier((l) => fn(l.blocs.find((x) => x.id === b.id)!), { fusion, panneau: false }),
      annuler,
      retablir,
    },
    edition?.blocId === b.id ? edition.texte : null,
  );
  const memeBloc = edition?.blocId === b.id;
  edition = { blocId: b.id, texte: zoneTexte };
  const agrandir = h('button', { class: 'principal agrandir', title: 'Agrandir le texte', 'aria-label': 'Agrandir le texte', onclick: () => basculerFenetre(true) }, icone(ICONES.agrandir));
  const corps = h(
    'div',
    { class: 'corps-panneau' },
    fenetre.ouverte ? h('p', { class: 'vide' }, 'Le texte est ouvert dans la fenêtre flottante.') : h('div', { class: 'cadre-texte' }, zoneTexte.texte, agrandir, zoneTexte.pied),
    ...choix,
    ...images,
  );
  const pageSuivante = h(
    'button',
    {
      class: 'avec-icone',
      'aria-pressed': String(!!b.pageSuivante),
      title: 'Ce bloc commence toujours en haut d’une page. Cliquer de nouveau pour le laisser suivre le bloc précédent.',
      onclick: () => maj((x) => (x.pageSuivante = !x.pageSuivante || undefined)),
    },
    icone(ICONES.pageSuivante),
    'Commencer sur la page suivante',
  );
  if (fenetre.ouverte) fenetre.montrer(b.titre, zoneTexte.barre, zoneTexte.texte, zoneTexte.pied);
  else fenetre.masquer();
  p.append(
    entete,
    h('div', { class: 'titre-et-colonnes' }, champ('Titre du bloc', texte(b.titre, 'titre')), colonnes),
    h('div', { class: 'actions-texte' }, pageSuivante),
    fenetre.ouverte ? '' : zoneTexte.barre,
    corps,
    h(
      'div',
      { class: 'pied-bloc' },
      h('p', {}, 'Vos modifications restent dans ce livret. La bibliothèque n’est pas changée.'),
      zoneTexte.boutonOriginal,
    ),
  );
  if (memeBloc) corps.scrollTop = defilement;
  if (imageSelectionnee) $('.carte-image.image-selectionnee', corps)?.scrollIntoView({ block: 'nearest' });
  else if (memeBloc) zoneTexte.reprendre();
}

// ---------- Actions ----------

function choisirBloc(id: string | null, imageId: string | null = null) {
  if (ecranPage) return ecranPage.choisir(id, imageId);
  selection = id;
  imageSelectionnee = imageId;
  rendre(true);
}

function dupliquerBloc(index: number) {
  modifier((l) => {
    const copie: Bloc = JSON.parse(JSON.stringify(l.blocs[index]));
    copie.id = nouvelId('bloc');
    copie.images.forEach((i) => (i.id = nouvelId('img')));
    l.blocs.splice(index + 1, 0, copie);
  });
}

/** Un bloc vide de même nature est rempli ; sinon un bloc est ajouté après le bloc sélectionné. */
function insererBloc(type: 'texte' | 'chant', valeurs: Partial<Bloc>) {
  const s = blocSelectionne();
  const vide = s?.type === type && !s.texte.trim();
  const b = vide ? s : nouveauBloc(type);
  const i = s ? livret.blocs.indexOf(s) + 1 : livret.blocs.length;
  modifier(
    (l) => {
      if (!vide) l.blocs.splice(i, 0, b);
      Object.assign(b, valeurs);
    },
    { rendu: 'aucun' },
  );
  // Le volet garde la main : on peut insérer plusieurs chants à la suite.
  ecranPage!.choisir(b.id, null, false);
}

function trouverImage(l: Livret, blocId: string, imageId: string) {
  return l.blocs.find((b) => b.id === blocId)?.images.find((i) => i.id === imageId);
}

const largeurPour = (p: PositionImage) => (p === 'filigrane' ? 75 : p.startsWith('centre') ? 36 : p === 'dessus' || p === 'dessous' ? 45 : 40);

function ajusterPourPosition(img: ImageDansBloc, ancienne: PositionImage | null, nouvelle: PositionImage) {
  if (nouvelle === 'filigrane' && ancienne !== 'filigrane') {
    img.opacite = 0.15;
    img.largeur = largeurPour(nouvelle);
  } else if (ancienne === 'filigrane' && nouvelle !== 'filigrane') {
    img.opacite = 1;
    img.largeur = largeurPour(nouvelle);
  }
  img.position = nouvelle;
}

function deplacerImage(deBloc: string, imageId: string, versBloc: string, position: PositionImage) {
  modifier((l) => {
    const source = l.blocs.find((b) => b.id === deBloc)!;
    const img = source.images.find((i) => i.id === imageId)!;
    delete img.frise;
    const cible = l.blocs.find((b) => b.id === versBloc)!;
    position = positionPour(cible, position);
    ajusterPourPosition(img, img.position, position);
    if (deBloc !== versBloc) {
      source.images = source.images.filter((i) => i.id !== imageId);
      cible.images.push(img);
      if (source.type === 'image') l.blocs.splice(l.blocs.indexOf(source), 1);
    }
  });
  selection = versBloc;
  imageSelectionnee = imageId;
}

/**
 * Pose une image entre deux blocs, après celui nommé. Elle vient de la bibliothèque, ou d'un bloc d'où elle est retirée.
 * Un bloc image est simplement déplacé, avec ses réglages.
 */
function placerEntre(apres: string, s: SourceGlisser) {
  const origine = s.type === 'bloc' ? livret.blocs.find((b) => b.id === s.blocId)! : undefined;
  if (origine?.type === 'image') {
    if (origine.id === apres) return;
    modifier((l) => {
      const [b] = l.blocs.splice(l.blocs.findIndex((x) => x.id === origine.id), 1);
      l.blocs.splice(l.blocs.findIndex((x) => x.id === apres) + 1, 0, b);
    });
    choisirBloc(origine.id, origine.images[0].id);
    return;
  }
  const bloc = nouveauBloc('image');
  const id = nouvelId('img');
  modifier((l) => {
    let imageId = s.type === 'biblio' ? s.imageId : '';
    if (s.type === 'bloc') {
      const source = l.blocs.find((b) => b.id === s.blocId)!;
      imageId = source.images.find((i) => i.id === s.imageBlocId)!.imageId;
      source.images = source.images.filter((i) => i.id !== s.imageBlocId);
    }
    bloc.titre = biblio.get(imageId)?.titre ?? 'Image';
    bloc.images = [{ id, imageId, position: 'dessus', largeur: 30, opacite: 1 }];
    l.blocs.splice(l.blocs.findIndex((x) => x.id === apres) + 1, 0, bloc);
  });
  choisirBloc(bloc.id, id);
}

function ajouterImage(blocId: string, imageId: string, position: PositionImage) {
  const seul = livret.blocs.find((b) => b.id === blocId)!;
  if (seul.type === 'image') {
    // Un bloc image n'en porte qu'une : la nouvelle prend sa place, avec les mêmes réglages.
    modifier((l) => {
      const b = l.blocs.find((x) => x.id === blocId)!;
      b.images[0].imageId = imageId;
      b.titre = biblio.get(imageId)?.titre ?? 'Image';
    });
    selection = blocId;
    imageSelectionnee = seul.images[0].id;
    return;
  }
  const id = nouvelId('img');
  modifier((l) => {
    const b = l.blocs.find((x) => x.id === blocId)!;
    position = positionPour(b, position);
    const img: ImageDansBloc = { id, imageId, position, largeur: largeurPour(position), opacite: 1 };
    ajusterPourPosition(img, null, position);
    b.images.push(img);
  });
  selection = blocId;
  imageSelectionnee = id;
}

function ajouterBloc(type: TypeBloc) {
  const b = nouveauBloc(type);
  const i = selection ? livret.blocs.findIndex((x) => x.id === selection) + 1 : livret.blocs.length;
  modifier((l) => l.blocs.splice(i, 0, b));
  if (ecranPage) ecranPage.choisir(b.id);
  else selection = b.id;
}

function lancerMiseEnPageAuto() {
  const res = miseEnPageAutomatique(livret, biblio);
  if (res.tient) {
    modifier((l) => (l.reglages = { ...res.reglages }));
    return;
  }
  // La mise en page automatique ne suffit pas : d'abord les pistes qui suffisent, puis une feuille, après confirmation.
  // L'encart A5 n'est plus proposé (décision du 18/12/2026).
  // Pistes mesurées aux réglages minimaux ; une piste appliquée est suivie d'une mise en page automatique.
  const copie: Livret = { ...JSON.parse(JSON.stringify(livret)), reglages: { ...res.reglages } };
  const suffisantes = chercherDeLaPlace(copie, biblio)
    .filter((s) => s.suffit)
    .map((s) => ({
      ...s,
      appliquer: (l: Livret) => {
        s.appliquer(l);
        const essai = miseEnPageAutomatique(l, biblio);
        l.reglages = { ...(essai.tient ? essai.reglages : res.reglages) };
      },
    }));
  modale(
    `Le contenu dépasse ${livret.pages} pages`,
    [
      h('p', {}, 'La mise en page automatique ne suffit pas sans descendre sous la taille minimale du texte. Aucun texte ne sera coupé.'),
      suffisantes.length ? h('p', {}, 'Ces changements suffisent à tenir, sans ajouter de feuille :') : '',
      suffisantes.length ? listeSuggestions(suffisantes) : '',
      h('p', {}, h('b', {}, `Ou ajouter une feuille A4 : le livret passe à ${livret.pages + 4} pages (${livret.pages / 4 + 1} feuilles par exemplaire).`)),
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Ajouter une feuille',
        principal: true,
        action: () =>
          modifier((l) => {
            l.pages += 4;
            // Avec la place ajoutée, on recalcule les réglages les plus confortables qui tiennent.
            const essai = miseEnPageAutomatique(l, biblio);
            l.reglages = essai.tient ? { ...essai.reglages } : { ...REGLAGES_PAR_DEFAUT };
          }),
      },
    ],
  );
}

function listeSuggestions(liste: Suggestion[]): HTMLElement {
  return h(
    'ul',
    { class: 'suggestions' },
    ...liste.map((s) =>
      h(
        'li',
        {},
        h('span', {}, `${s.libelle} : ${s.suffit ? 'le livret tient' : `gain ${s.gainMm} mm`}`),
        h(
          'button',
          {
            onclick: () => {
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
              modifier(s.appliquer);
            },
          },
          'Appliquer',
        ),
      ),
    ),
  );
}

/** « Chercher de la place » : pistes mesurées, appliquées seulement sur clic (Annuler les défait). */
function proposerDeLaPlace() {
  const liste = chercherDeLaPlace(livret, biblio);
  modale(
    'Chercher de la place',
    liste.length
      ? [h('p', {}, 'Pistes mesurées sur une copie du livret, de la plus utile à la moins utile. Rien n’est changé sans votre clic.'), listeSuggestions(liste)]
      : [h('p', {}, 'Aucune piste ne fait gagner de place.')],
    [{ texte: 'Fermer', principal: true, action: () => undefined }],
  );
}

async function exporter(type: TypeSortie) {
  const nom = (livret.blocs.find((b) => b.type === 'titre')?.titre || livret.titre).replace(/\s+/g, ' ').replace(/[\\/:*?"<>|[\]]/g, '').trim() || 'livret';
  const retablirEcran = preparerImpression(livret, biblio, type);
  const racine = $('#impression');
  try {
    if (type === 'pdf-leger') await appliquerAllegement(racine);
    await attendreImagesEtPolices(racine);
    if (window.ambon) {
      if (type === 'png') {
        const pages = Array.from(racine.querySelectorAll<HTMLElement>('.page')).map((p) => p.outerHTML);
        await window.ambon.exporterPng({ pages, nom, base: location.href });
      } else await window.ambon.exporterPdf({ type, nom });
    } else {
      window.print();
    }
    await noterUtilisations(livret, fiche.date || maintenant().slice(0, 10));
  } finally {
    retablirEcran();
  }
}

function demanderExport() {
  let type: TypeSortie = 'pdf-impression';
  const radio = (v: TypeSortie, titre: string, detail: string) => {
    const r = h('input', { type: 'radio', name: 'sortie', value: v, checked: v === type }) as HTMLInputElement;
    r.addEventListener('change', () => (type = v));
    return h('label', {}, r, h('span', {}, h('b', {}, titre), ` : ${detail}`));
  };
  modale(
    'Exporter',
    [
      h(
        'div',
        { class: 'choix' },
        radio('pdf-impression', 'PDF d’impression', 'recto pages 4 et 1, verso pages 2 et 3, retournement sur le bord court.'),
        radio('pdf-leger', 'PDF léger pour mail', 'images compressées, pages dans l’ordre de lecture.'),
        radio('png', 'PNG', 'une image par page.'),
      ),
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      { texte: 'Continuer', principal: true, action: () => verifierPuisExporter(type) },
    ],
  );
}

function verifierPuisExporter(type: TypeSortie) {
  const alertes = controlerAvantExport(livret, biblio);
  if (!alertes.length) return void exporter(type);
  const bloquant = alertes.some((a) => a.niveau === 'bloquant');
  modale(
    bloquant ? 'Export impossible pour l’instant' : 'Avant d’exporter',
    [h('ul', {}, ...alertes.map((a) => h('li', {}, a.message))), bloquant ? h('p', {}, 'Lancez la mise en page automatique ou ajoutez des pages.') : ''],
    bloquant
      ? [{ texte: 'Fermer', principal: true, action: () => undefined }]
      : [
          { texte: 'Annuler', action: () => undefined },
          { texte: 'Exporter quand même', principal: true, action: () => void exporter(type) },
        ],
  );
}

// ---------- Images personnelles (logo de la paroisse, photos) ----------

function importerImage(opts: { usage: 'logo' | 'illustration' | 'filigrane'; versBloc?: string }) {
  void importerImagePerso(biblio, opts.usage, (id) => {
    rendreBibliotheque();
    if (opts.versBloc) placerLogo(opts.versBloc, id);
  });
}

/** Remplace le logo éventuel du bloc titre et place le nouveau en haut à gauche, à côté du titre. */
function placerLogo(blocId: string, imageId: string) {
  const id = nouvelId('img');
  modifier((l) => {
    const b = l.blocs.find((x) => x.id === blocId)!;
    b.images = b.images.filter((i) => !biblio.get(i.imageId)?.usage.includes('logo'));
    b.images.unshift({ id, imageId, position: 'gauche', largeur: 24, opacite: 1 });
  });
  selection = blocId;
  imageSelectionnee = id;
}

// ---------- Interface ----------

function creerEcranPage(plan: HTMLElement[], images: HTMLElement[]) {
  return new EcranPage(
    {
      livret: () => livret,
      resultat: () => resultat,
      biblio: () => biblio,
      selection: () => selection,
      image: () => imageSelectionnee,
      selectionner: (blocId, imageId = null) => {
        selection = blocId;
        imageSelectionnee = imageId;
      },
      modifier,
      ranger: (fn) => {
        fn(livret);
        sauver();
      },
      annuler,
      retablir,
      rendre: (barre) => rendre(barre),
      reglagesImage,
      dupliquer: dupliquerBloc,
      inserer: insererBloc,
      ajouterBloc,
      changerLogo: (blocId) => importerImage({ usage: 'logo', versBloc: blocId }),
      miseEnPageAuto: () => lancerMiseEnPageAuto(),
      chercherDeLaPlace: () => proposerDeLaPlace(),
    },
    plan,
    images,
  );
}

/** Passe d'un éditeur à l'autre, sans perdre le livret ni l'historique. Le choix est gardé sur ce poste. */
function basculerEditeur() {
  if (ancienEditeur()) localStorage.removeItem(CLE_EDITEUR);
  else localStorage.setItem(CLE_EDITEUR, 'ancien');
  monter();
}

/** Construit l'écran et affiche le livret. */
function monter() {
  selection = null;
  imageSelectionnee = null;
  modeApercu = false;
  edition = null;
  fenetre.ouverte = false;
  suivi = { passage: '', page: '' };
  suiviEnPause = false;
  construireInterface(conteneurEcran);
  rendreBibliotheque();
  rendre(true);
}

let conteneurEcran: HTMLElement;
let clavierInstalle = false;

function construireInterface(conteneur: HTMLElement) {
  const filtre = (v: typeof filtreImages, t: string) =>
    h(
      'button',
      {
        'data-filtre': v,
        onclick: () => {
          filtreImages = v;
          rendreBibliotheque();
        },
      },
      t,
    );
  const plan = [
    h('ul', { class: 'liste-blocs' }),
    h('div', { class: 'ajout-blocs' }, h('button', { onclick: () => ajouterBloc('texte') }, '+ Texte'), h('button', { onclick: () => ajouterBloc('chant') }, '+ Chant'), h('button', { onclick: () => ajouterBloc('titre') }, '+ Titre')),
  ];
  const images = [
    h('div', { class: 'filtre-images' }, filtre('tout', 'Tout'), filtre('illustration', 'Illustrations'), filtre('filigrane', 'Filigranes'), filtre('ornement', 'Ornements'), filtre('perso', 'Mes images')),
    h('button', { onclick: () => importerImage({ usage: 'illustration' }) }, '+ Importer une image'),
    h('div', { class: 'grille-images' }),
  ];
  ecranPage = ancienEditeur() ? null : creerEcranPage(plan, images);
  const apercuImpression = h('div', { class: 'apercu-impression', 'aria-label': 'Aperçu avant impression' });
  const changerEditeur = h(
    'button',
    { class: 'discret', title: 'L’ancien éditeur reste disponible pendant une version', onclick: basculerEditeur },
    ecranPage ? 'Ancien éditeur' : 'Écrire sur la page (nouvel éditeur)',
  );
  conteneur.replaceChildren(
    h(
      'div',
      { class: `ecran-editeur${ecranPage ? ' sur-page' : ''}` },
      h(
        'div',
        { class: 'barre-outils' },
        h('button', { onclick: () => retourListe() }, '← Livrets'),
        h('strong', { class: 'titre-ecran' }, fiche.titre || 'Livret'),
        h('span', { class: 'espace' }),
        changerEditeur,
        sansPerdreLaSelection(h('button', { id: 'btn-annuler', class: 'avec-icone', onclick: annuler, title: 'Ctrl+Z' }, icone(ICONES.annuler), 'Annuler')),
        sansPerdreLaSelection(h('button', { id: 'btn-retablir', class: 'avec-icone', onclick: retablir, title: 'Ctrl+Y' }, icone(ICONES.retablir), 'Rétablir')),
        h('button', { onclick: lancerMiseEnPageAuto }, 'Mise en page automatique'),
        h('button', { id: 'btn-apercu', title: 'Ctrl+P', 'aria-pressed': 'false', onclick: () => basculerApercu(!modeApercu) }, 'Aperçu avant impression'),
        h('button', { class: 'principal', onclick: demanderExport }, 'Exporter'),
      ),
      ...(ecranPage
        ? [
            ecranPage.barre,
            h('div', { class: 'espace-travail' }, ecranPage.rail, ecranPage.volet, h('main', { class: 'apercu', 'aria-label': 'Pages du livret' }, ecranPage.plateau, apercuImpression)),
            h('div', { class: 'bandeau', 'aria-live': 'polite' }),
            ecranPage.pied,
          ]
        : [
            h('div', { class: 'bandeau', 'aria-live': 'polite' }),
            h(
              'div',
              { class: 'espace-travail' },
              h('aside', { class: 'panneau gauche' }, h('h3', {}, 'Blocs (glisser pour déplacer)'), ...plan, h('h3', {}, 'Bibliothèque d’images'), ...images),
              h('main', { class: 'apercu', 'aria-label': 'Aperçu du livret' }, h('div', { class: 'planche' }), apercuImpression),
              h('aside', { class: 'panneau droite' }),
            ),
            fenetre.element,
          ]),
    ),
  );
  ecranPage?.demarrer();

  installerGlisser({
    racine: $('.espace-travail'),
    sourceDepuis: (cible) => {
      if (modeApercu) return null;
      const img = cible.closest<HTMLElement>('.apercu .image-bloc');
      if (img) {
        const blocId = img.closest<HTMLElement>('.bloc')!.dataset.blocId!;
        const url = (img instanceof HTMLImageElement ? img : img.querySelector('img')!).src;
        return { type: 'bloc', blocId, imageBlocId: img.dataset.imageBloc!, url };
      }
      const v = cible.closest<HTMLElement>('.vignette');
      if (v) {
        const info = biblio.get(v.dataset.imageId!)!;
        return { type: 'biblio', imageId: info.id, url: urlImage(info) };
      }
      return null;
    },
    colonnesDuBloc: (id) => {
      const b = livret.blocs.find((x) => x.id === id);
      return b && b.type !== 'titre' ? b.colonnes : 1;
    },
    estImageSeule: (id) => livret.blocs.find((x) => x.id === id)?.type === 'image',
    deposer: (s: SourceGlisser, d) => {
      if ('apres' in d) placerEntre(d.apres, s);
      else if (s.type === 'bloc') deplacerImage(s.blocId, s.imageBlocId, d.blocId, d.position);
      else ajouterImage(d.blocId, s.imageId, d.position);
    },
    clic: (cible) => {
      const img = cible.closest<HTMLElement>('.image-bloc');
      const v = cible.closest<HTMLElement>('.vignette');
      if (v) {
        const b = blocSelectionne();
        if (b) ajouterImage(b.id, v.dataset.imageId!, 'dessus');
        else modale('Aucun bloc sélectionné', ['Sélectionnez d’abord un bloc, ou glissez l’image directement sur un bloc de l’aperçu.'], [{ texte: 'Compris', principal: true, action: () => undefined }]);
        return;
      }
      const bloc = cible.closest<HTMLElement>('.bloc');
      if (bloc) choisirBloc(bloc.dataset.blocId!, img?.dataset.imageBloc ?? null);
    },
  });

  let debutHorsPages = false;
  $('.apercu').addEventListener('pointerdown', (e) => (debutHorsPages = e.target === e.currentTarget));

  // Clic sur un bloc sans image : géré ici (le glisser ne capte que les images).
  $('.apercu').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (modeApercu) {
      // Aperçu en lecture seule : un clic sur un bloc revient à l'édition avec ce bloc sélectionné.
      const bloc = t.closest<HTMLElement>('.ap-vue .bloc');
      if (bloc) basculerApercu(false, bloc.dataset.blocId ?? null);
      return;
    }
    if (ecranPage) {
      // Le curseur choisit lui-même son bloc ; un clic hors des pages ne sélectionne plus rien. Une sélection de texte
      // qui finit hors des pages arrive aussi ici : elle n'a pas commencé dehors.
      if (t === e.currentTarget && debutHorsPages) choisirBloc(null);
      // À côté d'une image seule, il n'y a pas de texte où poser le curseur : le clic choisit l'image.
      const seul = t.closest<HTMLElement>('.bloc-image');
      if (seul && !t.closest('.image-bloc')) choisirBloc(seul.dataset.blocId!);
      return;
    }
    if (t.closest('.image-bloc')) return;
    const bloc = t.closest<HTMLElement>('.bloc');
    // Double-clic sur un texte ou un chant : édition en grand. L'événement `dblclick` n'arrive pas, car le premier clic
    // a refait la page ; et ce clic va la refaire aussi, donc lire l'élément avant.
    const agrandir = e.detail === 2 && !!t.closest('.planche .bloc:not(.bloc-titre)');
    choisirBloc(bloc?.dataset.blocId ?? null);
    if (agrandir) basculerFenetre(true);
  });

  // Ctrl + molette : zoom de l'aperçu avant impression.
  $('.apercu').addEventListener(
    'wheel',
    (e) => {
      if (!modeApercu || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const actuel = (document.querySelector('.ap-vue .ap-page') as HTMLElement | null)?.offsetWidth ?? 0;
      const base = actuel ? actuel / ((148 * 96) / 25.4) : 0.75;
      zoomApercu = Math.round(Math.max(0.25, Math.min(2, base + (e.deltaY < 0 ? 0.1 : -0.1))) * 100) / 100;
      rendreApercuImpression();
    },
    { passive: false },
  );

  if (clavierInstalle) return;
  clavierInstalle = true;
  document.addEventListener('keydown', (e) => {
    if (!ecranActif) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    // Même devant une fenêtre ouverte : le navigateur ne doit ni imprimer l'écran ni enregistrer la page.
    if (ctrl && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'p')) e.preventDefault();
    if (document.querySelector('.modale')) return;
    // Réflexes d'un traitement de texte : ils valent aussi depuis un champ de saisie.
    if (ctrl && e.key.toLowerCase() === 's') {
      if (!e.repeat) void confirmerEnregistrement();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'p') {
      if (!modeApercu) basculerApercu(true);
      return;
    }
    const dansChamp = (e.target as HTMLElement).closest('input, textarea, select');
    if (ecranPage && imageSelectionnee && !dansChamp && !modeApercu && ['Delete', 'Backspace', 'Escape'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Escape') choisirBloc(selection);
      else ecranPage.retirerImage();
      return;
    }
    if (dansChamp || !(e.ctrlKey || e.metaKey)) return;
    if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      annuler();
    } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
      e.preventDefault();
      retablir();
    }
  });
}

/** Enregistre tout de suite, sans attendre la minuterie. */
export async function enregistrerLivretOuvert() {
  clearTimeout(minuterieSauvegarde);
  if (fiche) await enregistrer('livrets', { ...fiche, livret });
}

/** Ctrl+S : tout est déjà enregistré au fil de la frappe, on le fait sans attendre et on le dit. */
async function confirmerEnregistrement() {
  try {
    await enregistrerLivretOuvert();
    avis('Livret enregistré. Ambon enregistre aussi tout seul.');
  } catch (e) {
    informer('Enregistrement impossible', e instanceof Error ? e.message : String(e));
  }
}

export async function fermerEditeur() {
  ecranActif = false;
  await enregistrerLivretOuvert();
}

export async function ouvrirEditeur(conteneur: HTMLElement, f: FicheLivret, bibliotheque: Map<string, ImageBibliotheque>, retour: () => void) {
  biblio = bibliotheque;
  fiche = f;
  livret = f.livret;
  retourListe = retour;
  conteneurEcran = conteneur;
  passe.length = 0;
  futur.length = 0;
  derniereFusion = null;
  ecranActif = true;
  fiche.derniereOuverture = maintenant();
  void enregistrer('livrets', fiche);
  monter();
  window.__ambon = {
    livret: () => livret,
    pagination: () => resultat,
    preparerImpression: async (type: TypeSortie) => {
      preparerImpression(livret, biblio, type);
      const racine = $('#impression');
      if (type === 'pdf-leger') await appliquerAllegement(racine);
      await attendreImagesEtPolices(racine);
      return racine.querySelectorAll('.page').length;
    },
    miseEnPageAuto: () => lancerMiseEnPageAuto(),
    apercu: (actif: boolean, vue?: VueApercu) => {
      if (vue) vueApercu = vue;
      basculerApercu(actif);
    },
    chercherDeLaPlace: () => chercherDeLaPlace(livret, biblio).map((x) => ({ libelle: x.libelle, gainMm: x.gainMm, suffit: x.suffit })),
    modifier: (fn: (l: Livret) => void) => modifier(fn),
  };
}
