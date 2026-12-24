// Convertir Word en PDF : un dossier de documents, des PDF légers écrits à côté (voir docs/CONVERTISSEUR.md).

import { controler } from '../import/controle-word';
import { choisirSources, extension, sourcesDeposees, temporaire, type Source } from '../import/lecture';
import { h, informer, liste, modale, nombre, poids } from '../ui';

type Issue = { reussi: true; avant: number; apres: number; pages: number } | { reussi: false; avant: number; raison: string };

interface PontConvertisseur {
  /** `moteur` : null tant qu'aucun convertisseur n'est présent. `taille` : téléchargement du moteur d'Ambon, en octets. */
  etat(): Promise<{ moteur: string | null; version: string; taille: number }>;
  /** Renvoie null si tout va bien, « annule », ou un message d'erreur. */
  preparer(): Promise<string | null>;
  annuler(): Promise<void>;
  /** Crée le dossier de sortie et renvoie son chemin. */
  commencer(premier: File, niveaux: number, ppp: number): Promise<string>;
  convertir(fichier: File, sousDossiers: string[]): Promise<Issue>;
  terminer(bilan: string): Promise<void>;
  ouvrir(): Promise<void>;
  surProgression(f: (p: { etape: string; recus: number; total: number }) => void): () => void;
}
declare global {
  interface Window {
    ambonConvertisseur?: PontConvertisseur;
  }
}

const dossiers = (s: Source) => s.dossier.split('/').filter(Boolean);
/** Chemin sous le dossier choisi. */
const nomRelatif = (s: Source) => [...dossiers(s).slice(1), s.fichier.name].join('/');

let enCours = false;

export async function ecranConvertisseur(conteneur: HTMLElement, retour: () => void) {
  const pont = window.ambonConvertisseur;
  const finesse = liste(
    [
      ['150', 'PDF allégés : écran, mail, archives'],
      ['300', 'Impression : images plus fines, PDF plus lourds'],
    ],
    '150',
    { 'aria-label': 'Qualité des images' },
  );
  const lignes = h('tbody');
  const tableau = h('table', { class: 'table-conversion', hidden: true }, h('thead', {}, h('tr', {}, ...['Document', 'Word', 'PDF', 'Pages', 'Résultat'].map((t) => h('th', { scope: 'col' }, t)))), lignes);
  const bilan = h('p', { class: 'bilan-conversion', 'aria-live': 'polite' });
  const ouvrir = h('button', { class: 'principal', hidden: true, onclick: () => void pont!.ouvrir().catch(() => informer('Ouverture impossible', 'Le dossier des PDF n’a pas pu être ouvert.')) }, 'Ouvrir le dossier des PDF');

  const lancer = async (choisis: Source[]) => {
    if (!pont || !choisis.length) return;
    if (enCours) return informer('Conversion en cours', 'Attendez la fin de la conversion précédente.');
    const word = choisis.filter((s) => ['doc', 'docx'].includes(extension(s.fichier.name)) && !temporaire(s.fichier));
    if (!word.length) return informer('Rien à convertir', 'Aucun document Word (.docx ou .doc) trouvé.');
    word.sort((a, b) => nomRelatif(a).localeCompare(nomRelatif(b), 'fr', { numeric: true }));
    enCours = true;
    try {
      if (await moteurPret(pont)) await convertir(pont, word);
    } catch (e) {
      console.error('Conversion interrompue', e);
      informer('Conversion impossible', 'Les PDF n’ont pas pu être écrits à côté des documents. Vérifiez la place libre et que ce dossier n’est pas en lecture seule.');
    } finally {
      enCours = false;
    }
  };

  const convertir = async (pont: PontConvertisseur, word: Source[]) => {
    const { moteur } = await pont.etat();
    const sortie = await pont.commencer(word[0].fichier, dossiers(word[0]).length, Number(finesse.value));
    let arret = false;
    const barre = h('progress', { class: 'barre-maj', max: word.length, value: 0 }) as HTMLProgressElement;
    const suivi = h('p', { 'aria-live': 'polite' });
    const demanderArret = () => {
      arret = true;
      suivi.textContent = 'Arrêt après le document en cours...';
    };
    const fermer = modale('Conversion en PDF', [suivi, barre, h('p', { class: 'aide' }, 'Les documents Word ne sont ni modifiés ni déplacés.')], [{ texte: 'Arrêter après ce document', action: () => (demanderArret(), false) }], false, demanderArret);
    lignes.replaceChildren();
    tableau.hidden = false;
    ouvrir.hidden = true;
    bilan.textContent = '';
    const texte = ['Document\tWord\tPDF\tPages\tRésultat'];
    const total = { reussis: 0, avant: 0, apres: 0, remarques: 0, echecs: 0 };
    try {
      for (const [i, s] of word.entries()) {
        if (arret) break;
        suivi.textContent = `${i + 1} sur ${word.length} : ${s.fichier.name}`;
        const r = await pont.convertir(s.fichier, dossiers(s).slice(1)).catch((): Issue => ({ reussi: false, avant: 0, raison: 'erreur inattendue' }));
        const ancien = extension(s.fichier.name) === 'doc';
        const remarques = r.reussi && !ancien ? await controler(s.fichier, r.pages) : [];
        if (r.reussi) {
          total.reussis++;
          total.avant += r.avant;
          total.apres += r.apres;
          if (remarques.length) total.remarques++;
        } else total.echecs++;
        const resultat = !r.reussi ? `Échec : ${r.raison}` : remarques.length ? `À vérifier : ${remarques.join(' ; ')}` : ancien ? 'Converti (ancien format : polices et pages non contrôlées)' : 'Converti';
        const colonnes = [nomRelatif(s), poids(r.avant || s.fichier.size), r.reussi ? poids(r.apres) : '', r.reussi ? String(r.pages) : '', resultat];
        lignes.append(h('tr', { class: !r.reussi ? 'echec' : remarques.length ? 'a-verifier' : '' }, ...colonnes.map((c) => h('td', {}, c))));
        texte.push(colonnes.join('\t'));
        barre.value = i + 1;
      }
    } finally {
      const reste = word.length - total.reussis - total.echecs;
      const phrase = [
        `${nombre(total.reussis, 'document')} converti${total.reussis > 1 ? 's' : ''} sur ${word.length} : ${poids(total.avant)} en Word, ${poids(total.apres)} en PDF.`,
        total.remarques ? `${total.remarques} à vérifier.` : '',
        total.echecs ? `${nombre(total.echecs, 'échec')}.` : '',
        reste ? `${reste} non traité${reste > 1 ? 's' : ''}.` : '',
      ]
        .filter(Boolean)
        .join(' ');
      bilan.textContent = `${phrase} Dossier : ${sortie}`;
      ouvrir.hidden = false;
      await pont
        .terminer([phrase, `Images : ${finesse.value} points par pouce au plus. Converti par ${moteur}.`, '', ...texte, ''].join('\r\n'))
        .catch((e) => console.warn('Bilan non enregistré', e));
      fermer();
    }
  };

  const zone = h(
    'div',
    { class: 'zone-archives zone-conversion' },
    h(
      'p',
      {},
      pont
        ? 'Choisissez un dossier, ou déposez-le ici. Chaque document Word donne un PDF, rangé dans un nouveau dossier « PDF allégés » à côté des originaux. Les originaux ne sont jamais modifiés.'
        : 'La conversion n’est possible que dans l’application installée.',
    ),
    bilan,
    h('p', {}, ouvrir),
    h('div', { class: 'cadre-conversion' }, tableau),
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
    void sourcesDeposees(e).then(lancer, () => informer('Dossier illisible', 'Ce dossier n’a pas pu être lu. Essayez le bouton « Convertir un dossier ».'));
  });
  const choisir = async (dossier: boolean) => lancer(await choisirSources(dossier, '.docx,.doc'));

  conteneur.replaceChildren(
    h(
      'div',
      { class: 'ecran-biblio' },
      h(
        'div',
        { class: 'barre-outils' },
        h('button', { onclick: retour }, '← Livrets'),
        h('strong', { class: 'titre-ecran' }, 'Convertir Word en PDF'),
        h('span', { class: 'espace' }),
        finesse,
        h('button', { disabled: !pont, onclick: () => void choisir(false) }, 'Convertir des fichiers'),
        h('button', { class: 'principal', disabled: !pont, onclick: () => void choisir(true), title: 'Tous les documents Word du dossier et de ses sous-dossiers' }, 'Convertir un dossier'),
      ),
      zone,
    ),
  );
}

/** Propose la mise en place du moteur s'il manque ; indique si la conversion peut commencer. */
async function moteurPret(pont: PontConvertisseur): Promise<boolean> {
  const { moteur, taille } = await pont.etat();
  if (moteur) return true;
  const accord = await new Promise<boolean>((ok) =>
    modale(
      'Préparer le moteur de conversion',
      [
        h('p', {}, `La première fois, Ambon télécharge son moteur de conversion (LibreOffice, gratuit) : environ ${Math.round(taille / 1e6)} Mo, puis quelques minutes de mise en place.`),
        h('p', {}, 'Vous n’avez rien à installer : le moteur reste dans un dossier d’Ambon, et cela n’arrive qu’une fois. Vos documents ne quittent pas cet ordinateur.'),
        h('p', { class: 'aide' }, 'Prévoir 3 Go libres sur le disque.'),
      ],
      [
        { texte: 'Annuler', action: () => ok(false) },
        { texte: 'Télécharger et préparer', principal: true, action: () => ok(true) },
      ],
      false,
      () => ok(false),
    ),
  );
  if (!accord) return false;

  const barre = h('progress', { class: 'barre-maj', max: 100, value: 0 }) as HTMLProgressElement;
  const suivi = h('p', { 'aria-live': 'polite' }, 'Connexion...');
  const annuler = () => void pont.annuler();
  const fermer = modale('Préparation du moteur', [suivi, barre], [{ texte: 'Annuler', action: () => (annuler(), false) }], false, annuler);
  const detacher = pont.surProgression((p) => {
    if (p.etape === 'extraction') {
      suivi.textContent = 'Mise en place du moteur, quelques minutes...';
      barre.removeAttribute('value');
    } else {
      suivi.textContent = `Téléchargement : ${Math.round(p.recus / 1e6)} Mo sur ${Math.round(p.total / 1e6)}`;
      barre.value = (p.recus / p.total) * 100;
    }
  });
  const erreur = await pont.preparer().finally(() => {
    detacher();
    fermer();
  });
  if (erreur && erreur !== 'annule') informer('Moteur non préparé', erreur);
  return !erreur;
}
