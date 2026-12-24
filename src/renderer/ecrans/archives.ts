// Archives des anciens livrets : conservés en PDF, consultables, pas réutilisables (voir docs/ARCHIVES.md).

import { charger, enregistrer, maintenant, oublierCache, supprimer } from '../donnees/depot';
import { anneeDe, trouverDate } from '../donnees/dates';
import { choixTous, correspond, LIBELLES_TRI, trier, type CleTri } from '../donnees/recherche';
import type { Archive } from '../donnees/types';
import { choisirFichiers, extension, lireDocument, temporaire } from '../import/lecture';
import { nouvelId } from '../model';
import { champ, confirmer, dateLisible, entree, h, informer, liste, modale, remplirListe } from '../ui';

interface PontArchives {
  /** Ouvre un lot ; renvoie les convertisseurs installés (« Word », « LibreOffice »), le préféré d'abord. */
  commencer(): Promise<string[]>;
  ajouter(fichier: File, fiche: Partial<Archive>): Promise<{ statut: 'ajoute' | 'doublon' | 'echec'; raison?: string }>;
  terminer(): Promise<void>;
  ouvrir(id: string): Promise<void>;
}
declare global {
  interface Window {
    ambonArchives?: PontArchives;
  }
}

/** Fichier choisi et son dossier d'origine, depuis celui qui a été choisi ou déposé. */
interface Source {
  fichier: File;
  dossier: string;
}

const pris = (s: Source) => ['doc', 'docx', 'pdf'].includes(extension(s.fichier.name));
const estPdf = (s: Source) => extension(s.fichier.name) === 'pdf';
const nomSeul = (s: Source) => s.fichier.name.replace(/\.[^.]+$/, '');
const chemin = (s: Source) => [s.dossier, s.fichier.name].filter(Boolean).join('/');
const nombre = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const poids = (octets: number) => (octets < 1e6 ? `${Math.max(1, Math.round(octets / 1000))} Ko` : `${(octets / 1e6).toFixed(1).replace('.', ',')} Mo`);

let enCours = false;

export async function ecranArchives(conteneur: HTMLElement, retour: () => void) {
  const pont = window.ambonArchives;
  let archives = await charger('archives');
  const etat = { recherche: '', annee: '', tri: 'date' as CleTri };
  const zoneListe = h('ul', { class: 'liste-livrets liste-archives' });
  const compte = h('span', { class: 'compte' });
  const choixAnnee = h('select', { 'aria-label': 'Filtrer : Année' }) as HTMLSelectElement;

  const recharger = async () => {
    archives = await charger('archives');
    afficher();
  };

  const afficher = () => {
    const annees = [...new Set(archives.map(anneeDe))].sort().reverse();
    if (!annees.includes(etat.annee === 'sans' ? '' : etat.annee)) etat.annee = '';
    remplirListe(choixAnnee, [choixTous('Année', true), ...annees.map((a) => (a ? ([a, a] as const) : (['sans', 'Sans année'] as const)))], etat.annee);
    const visibles = trier(
      archives.filter((a) => correspond(etat.recherche, a.titre, a.date, dateLisible(a.date), a.dossier, a.fichier) && (!etat.annee || anneeDe(a) === (etat.annee === 'sans' ? '' : etat.annee))),
      etat.tri,
      { nom: (a) => a.titre, ajout: (a) => a.cree, modification: (a) => a.modifie, date: (a) => a.date || anneeDe(a) },
    );
    compte.textContent = `${visibles.length} / ${archives.length}`;
    zoneListe.replaceChildren(
      ...(visibles.length ? [] : [h('li', { class: 'vide' }, archives.length ? 'Aucune archive ne correspond.' : 'Aucune archive. Déposez ici un dossier de livrets Word, ou cliquez sur « Ajouter un dossier ».')]),
      ...visibles.map((a) => {
        const date = a.date
          ? h('span', { class: a.dateAVerifier ? 'a-verifier' : '' }, dateLisible(a.date), a.dateAVerifier ? ' (date à vérifier)' : '')
          : h('span', { class: 'a-verifier' }, `sans date (fichier du ${dateLisible(a.fichierModifie)})`);
        return h(
          'li',
          { class: 'ligne-livret' },
          h('div', { class: 'infos', title: a.fichier, onclick: () => void ouvrir(a) }, h('b', {}, a.titre), h('small', {}, date, [a.dossier, a.outil ? `converti par ${a.outil}` : 'PDF d’origine', poids(a.taille)].filter(Boolean).map((x) => ` · ${x}`).join(''))),
          h('button', { class: 'principal', 'aria-label': `Ouvrir : ${a.titre}`, onclick: () => void ouvrir(a) }, 'Ouvrir'),
          h('button', { 'aria-label': `Modifier : ${a.titre}`, onclick: () => modifier(a) }, 'Modifier'),
          h('button', { class: 'danger', 'aria-label': `Supprimer : ${a.titre}`, onclick: () => void oter(a) }, 'Supprimer'),
        );
      }),
    );
  };

  const ouvrir = async (a: Archive) => {
    try {
      await pont?.ouvrir(a.id);
    } catch (e) {
      console.warn('Ouverture impossible', e);
      informer('Ouverture impossible', 'Le PDF n’a pas pu être ouvert. Vérifiez qu’un lecteur de PDF est installé.');
    }
  };

  const modifier = (a: Archive) => {
    const titre = entree(a.titre);
    const date = h('input', { type: 'date', value: a.date }) as HTMLInputElement;
    modale('Modifier l’archive', [champ('Titre', titre), champ('Date de la célébration', date), h('p', { class: 'aide' }, `Fichier d’origine : ${[a.dossier, a.fichier].filter(Boolean).join('/')}`)], [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Enregistrer',
        principal: true,
        action: async () => {
          await enregistrer('archives', { ...a, titre: titre.value.trim() || a.titre, date: date.value, dateAVerifier: undefined });
          await recharger();
        },
      },
    ]);
  };

  const oter = async (a: Archive) => {
    if (!(await confirmer('Supprimer l’archive', `Supprimer « ${a.titre} » des archives d’Ambon ? Le fichier d’origine, sur votre disque, n’est pas touché.`, 'Supprimer'))) return;
    await supprimer('archives', a.id);
    await recharger();
  };

  // ---------- Ajout ----------

  const choisir = async (dossier: boolean) => {
    const fichiers = await choisirFichiers(dossier, '.docx,.doc,.pdf');
    await preparer(fichiers.map((fichier) => ({ fichier, dossier: fichier.webkitRelativePath.split('/').slice(0, -1).join('/') })));
  };

  const preparer = async (choisis: Source[]) => {
    if (!pont || !choisis.length) return;
    if (enCours) return informer('Ajout en cours', 'Attendez la fin de l’ajout précédent.');
    const visibles = choisis.filter((s) => !temporaire(s.fichier));
    const autres = visibles.filter((s) => !pris(s));
    const pdf = visibles.filter(estPdf);
    // Le même livret en Word et en PDF dans le même dossier : le PDF suffit.
    const cle = (s: Source) => `${s.dossier}/${nomSeul(s)}`.toLowerCase();
    const enPdf = new Set(pdf.map(cle));
    const documents = visibles.filter((s) => pris(s) && !estPdf(s));
    const word = documents.filter((s) => !enPdf.has(cle(s)));
    if (!pdf.length && !word.length) return informer('Aucun livret à ajouter', `Aucun fichier Word ou PDF trouvé.${autres.length ? ` Autres formats : ${autres.length}.` : ''}`);
    enCours = true;
    let moteurs: string[] = [];
    try {
      moteurs = await pont.commencer();
    } catch (e) {
      console.warn('Recherche des convertisseurs impossible', e);
    }
    const lancer = (sources: Source[]) => void ajouter(sources).catch((e) => console.error('Ajout interrompu', e));
    const abandonner = () => {
      enCours = false;
      void pont.terminer();
    };
    if (word.length && !moteurs.length) {
      modale(
        'Word ou LibreOffice est nécessaire',
        [
          h('p', {}, `Ambon n’a trouvé ni Word ni LibreOffice sur cet ordinateur : ${word.length > 1 ? `les ${word.length} documents Word ne peuvent pas être convertis` : 'le document Word ne peut pas être converti'} en PDF.`),
          h('ul', {}, h('li', {}, 'Installez LibreOffice, gratuit (', h('a', { href: 'https://fr.libreoffice.org/', target: '_blank' }, 'fr.libreoffice.org'), '), puis recommencez.'), h('li', {}, 'Ou convertissez vos livrets sur un ordinateur qui a Word (Enregistrer sous, PDF), puis ajoutez ici ces PDF.')),
        ],
        pdf.length
          ? [
              { texte: 'Annuler', action: abandonner },
              { texte: `Ajouter seulement ${pdf.length > 1 ? `les ${pdf.length} PDF` : 'le PDF'}`, principal: true, action: () => lancer(pdf) },
            ]
          : [{ texte: 'Fermer', principal: true, action: abandonner }],
        false,
        abandonner,
      );
      return;
    }
    modale(
      'Ajouter aux archives',
      [
        h(
          'ul',
          {},
          word.length ? h('li', {}, `${nombre(word.length, 'document')} Word à convertir en PDF allégé avec ${moteurs[0]}.`) : '',
          pdf.length ? h('li', {}, `${pdf.length} PDF à ranger tel${pdf.length > 1 ? 's' : ''} quel${pdf.length > 1 ? 's' : ''}.`) : '',
          documents.length > word.length ? h('li', {}, `${nombre(documents.length - word.length, 'document')} Word laissé${documents.length - word.length > 1 ? 's' : ''} de côté : le même livret est déjà en PDF à côté.`) : '',
          autres.length ? h('li', {}, `${nombre(autres.length, 'autre')} fichier${autres.length > 1 ? 's' : ''} ignoré${autres.length > 1 ? 's' : ''} (ni Word ni PDF).`) : '',
        ),
        h('p', { class: 'aide' }, 'Vos fichiers d’origine ne sont ni modifiés ni déplacés. Gardez-les : seul le PDF est conservé dans Ambon.'),
      ],
      [
        { texte: 'Annuler', action: abandonner },
        // Les PDF d'abord : ils sont immédiats.
        { texte: 'Ajouter', principal: true, action: () => lancer([...pdf, ...word]) },
      ],
      false,
      abandonner,
    );
  };

  const ajouter = async (sources: Source[]) => {
    let arret = false;
    const barre = h('progress', { class: 'barre-maj', max: sources.length, value: 0 }) as HTMLProgressElement;
    const suivi = h('p', { 'aria-live': 'polite' });
    const boutonArret = { texte: 'Arrêter après ce fichier', action: () => ((arret = true), (suivi.textContent = 'Arrêt après le fichier en cours...'), false) };
    const fermer = modale('Ajout aux archives', [suivi, barre, h('p', { class: 'aide' }, 'Évitez d’utiliser Word pendant la conversion. Ce qui est déjà ajouté reste ajouté si vous arrêtez.')], [boutonArret]);
    const bilan = { ajoutes: 0, doublons: 0, sansDate: 0, aVerifier: 0, echecs: [] as string[] };
    let faits = 0;
    try {
      for (const s of sources) {
        if (arret) break;
        suivi.textContent = `${faits + 1} sur ${sources.length} : ${s.fichier.name}`;
        const fiche = await decrire(s);
        const r = await pont!.ajouter(s.fichier, fiche).catch(() => ({ statut: 'echec' as const, raison: 'Erreur inattendue.' }));
        if (r.statut === 'ajoute') {
          bilan.ajoutes++;
          if (!fiche.date) bilan.sansDate++;
          else if (fiche.dateAVerifier) bilan.aVerifier++;
        } else if (r.statut === 'doublon') bilan.doublons++;
        else bilan.echecs.push(`${chemin(s)} : ${r.raison}`);
        barre.value = ++faits;
      }
    } finally {
      fermer();
      await pont!.terminer().catch(() => undefined);
      enCours = false;
      oublierCache('archives');
      await recharger();
    }
    const reste = sources.length - faits;
    modale(
      reste ? 'Ajout arrêté' : 'Ajout terminé',
      [
        h(
          'ul',
          {},
          h('li', {}, `${nombre(bilan.ajoutes, 'archive')} ajoutée${bilan.ajoutes > 1 ? 's' : ''}.`),
          bilan.doublons ? h('li', {}, `${nombre(bilan.doublons, 'fichier')} déjà dans les archives.`) : '',
          reste ? h('li', {}, `${nombre(reste, 'fichier')} non traité${reste > 1 ? 's' : ''} : ajoutez de nouveau le même dossier pour continuer.`) : '',
          bilan.sansDate ? h('li', {}, `${nombre(bilan.sansDate, 'archive')} sans date : aucune date complète trouvée. « Modifier » permet de l’ajouter.`) : '',
          bilan.aVerifier ? h('li', {}, `${nombre(bilan.aVerifier, 'date')} à vérifier, lue${bilan.aVerifier > 1 ? 's' : ''} dans le document ou écrite${bilan.aVerifier > 1 ? 's' : ''} avec une année à deux chiffres.`) : '',
        ),
        ...(bilan.echecs.length ? [h('p', { class: 'a-verifier' }, `${nombre(bilan.echecs.length, 'fichier')} en échec :`), h('ul', { class: 'liste-bilan' }, ...bilan.echecs.map((x) => h('li', {}, x)))] : []),
        bilan.ajoutes && sources.some((s) => !estPdf(s)) ? h('p', { class: 'aide' }, 'Ouvrez quelques PDF et comparez-les au Word d’origine : une police absente de cet ordinateur peut changer la mise en page.') : '',
      ],
      [{ texte: 'Fermer', principal: true, action: () => undefined }],
    );
  };

  /** Titre d'après le nom du fichier ; date d'après ce nom, sinon d'après les premières lignes du document. */
  const decrire = async (s: Source): Promise<Partial<Archive>> => {
    const titre = nomSeul(s).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    let trouvee = trouverDate(nomSeul(s));
    if (!trouvee && extension(s.fichier.name) !== 'doc') {
      const lignes = await lireDocument(s.fichier).then(
        (d) => d.lignes.map((l) => l.segments.map((x) => x.texte).join('')).filter((l) => l.trim()),
        () => [],
      );
      for (const l of lignes.slice(0, 40)) if ((trouvee = trouverDate(l))) break;
      if (trouvee) trouvee.aVerifier = true;
    }
    const t = maintenant();
    return {
      id: nouvelId('archive'),
      titre: titre || s.fichier.name,
      date: trouvee?.date ?? '',
      dateAVerifier: trouvee?.aVerifier || undefined,
      dossier: s.dossier,
      fichier: s.fichier.name,
      fichierModifie: new Date(s.fichier.lastModified).toISOString(),
      cree: t,
      modifie: t,
    };
  };

  // ---------- Interface ----------

  const recherche = h('input', { type: 'search', placeholder: 'Rechercher une archive (titre, date, dossier)', 'aria-label': 'Rechercher' }) as HTMLInputElement;
  recherche.addEventListener('input', () => {
    etat.recherche = recherche.value;
    afficher();
  });
  choixAnnee.addEventListener('change', () => {
    etat.annee = choixAnnee.value;
    afficher();
  });
  const tri = liste(
    (['date', 'nom', 'ajout'] as CleTri[]).map((t) => [t, `Trier : ${LIBELLES_TRI[t].toLowerCase()}`] as const),
    etat.tri,
    { 'aria-label': 'Trier' },
  );
  tri.addEventListener('change', () => {
    etat.tri = tri.value as CleTri;
    afficher();
  });

  const zone = h(
    'div',
    { class: 'zone-archives' },
    pont ? '' : h('p', { class: 'a-verifier' }, 'L’ajout et l’ouverture d’archives ne sont possibles que dans l’application installée.'),
    zoneListe,
  );
  zone.addEventListener('dragover', (e) => {
    if (!pont || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    zone.classList.add('depot');
  });
  zone.addEventListener('dragleave', (e) => !zone.contains(e.relatedTarget as Node | null) && zone.classList.remove('depot'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('depot');
    // Les entrées ne sont lisibles que pendant l'événement : elles sont prises avant toute attente.
    const entrees = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry()).filter((x) => x !== null);
    void Promise.all(entrees.map(parcourir)).then(
      (l) => preparer(l.flat()),
      () => informer('Dossier illisible', 'Ce dossier n’a pas pu être lu. Essayez le bouton « Ajouter un dossier ».'),
    );
  });

  conteneur.replaceChildren(
    h(
      'div',
      { class: 'ecran-biblio' },
      h(
        'div',
        { class: 'barre-outils' },
        h('button', { onclick: retour }, '← Livrets'),
        h('strong', { class: 'titre-ecran' }, 'Archives des anciens livrets'),
        h('span', { class: 'espace' }),
        h('button', { disabled: !pont, onclick: () => void choisir(false), title: 'Fichiers Word ou PDF' }, 'Ajouter des fichiers'),
        h('button', { class: 'principal', disabled: !pont, onclick: () => void choisir(true), title: 'Tous les fichiers Word et PDF du dossier et de ses sous-dossiers' }, 'Ajouter un dossier'),
      ),
      h('div', { class: 'barre-filtres' }, recherche, choixAnnee, tri, compte),
      zone,
    ),
  );
  afficher();
}

/** Fichiers d'un élément déposé, sous-dossiers compris. */
async function parcourir(e: FileSystemEntry): Promise<Source[]> {
  if (e.isFile) return [{ fichier: await new Promise<File>((ok, ko) => (e as FileSystemFileEntry).file(ok, ko)), dossier: e.fullPath.split('/').slice(1, -1).join('/') }];
  const lecteur = (e as FileSystemDirectoryEntry).createReader();
  const enfants: FileSystemEntry[] = [];
  // readEntries rend au plus 100 éléments à la fois.
  for (;;) {
    const lus = await new Promise<FileSystemEntry[]>((ok, ko) => lecteur.readEntries(ok, ko));
    if (!lus.length) break;
    enfants.push(...lus);
  }
  return (await Promise.all(enfants.map(parcourir))).flat();
}
