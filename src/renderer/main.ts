// Ambon : coquille de l'application (en-tête, navigation entre les écrans).

import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/700.css';
import '@fontsource/unifrakturcook/700.css';
import './styles/livret.css';
import './styles/app.css';

import type { Livret } from './model';
import type { ImageBibliotheque } from './library/images';
import { chargerBibliotheque } from './library/images';
import { copieMigration, emplacementBase, enregistrer, lire, maintenant, sauvegarderTout } from './donnees/depot';
import type { FicheLivret } from './donnees/types';
import { $, h, informer, modale, SVG_PUPITRE } from './ui';
import { enregistrerLivretOuvert, fermerEditeur, ouvrirEditeur } from './ecrans/editeur';
import { categories, ecranLivrets } from './ecrans/livrets';
import { ecranChants } from './ecrans/chants';
import { ecranTextes } from './ecrans/textes';
import { ecranNotes } from './ecrans/notes';
import { ecranArchives } from './ecrans/archives';
import { ecranConvertisseur } from './ecrans/convertisseur';
import { ecranImages } from './ecrans/images';
import { ecranParoisse } from './ecrans/paroisse';
import { livretDemo } from './demo';
import { rechercherMaintenant, reglageAuto, verifierAuDemarrage, versionAmbon } from './ecrans/miseajour';

type Ecran = 'livrets' | 'editeur' | 'chants' | 'textes' | 'notes' | 'images' | 'paroisse' | 'archives' | 'convertisseur';

let biblio: Map<string, ImageBibliotheque>;
let ecranCourant: Ecran = 'livrets';
let livretOuvert: FicheLivret | null = null;
let gardeSortie: (() => Promise<boolean>) | null = null;

const LIBELLES: [Ecran, string][] = [
  ['livrets', 'Livrets'],
  ['editeur', 'Éditeur'],
  ['chants', 'Chants'],
  ['textes', 'Textes'],
  ['notes', 'Notes'],
  ['images', 'Images'],
  ['paroisse', 'Paroisse'],
];

async function aller(ecran: Ecran) {
  if (gardeSortie && !(await gardeSortie())) return;
  gardeSortie = null;
  if (ecranCourant === 'editeur' && ecran !== 'editeur') await fermerEditeur();
  if (ecran === 'editeur' && !livretOuvert) ecran = 'livrets';
  const dejaOuvert = ecranCourant === 'editeur';
  ecranCourant = ecran;
  document.querySelectorAll<HTMLAnchorElement>('.entete nav a').forEach((a) => {
    if (a.dataset.ecran === (ecran === 'archives' || ecran === 'convertisseur' ? 'livrets' : ecran)) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
    if (a.dataset.ecran === 'editeur') a.setAttribute('aria-disabled', String(!livretOuvert));
  });
  const zone = $('#contenu');
  switch (ecran) {
    case 'livrets':
      await ecranLivrets(zone, biblio, ouvrirLivret, () => void aller('archives'), () => void aller('convertisseur'), (id) => {
        // Sans cela, l'onglet Éditeur rouvrirait le livret supprimé et l'enregistrerait de nouveau.
        if (livretOuvert?.id !== id) return;
        livretOuvert = null;
        $('.entete nav a[data-ecran="editeur"]').setAttribute('aria-disabled', 'true');
      });
      break;
    case 'convertisseur':
      await ecranConvertisseur(zone, () => void aller('livrets'));
      break;
    case 'archives':
      await ecranArchives(zone, () => void aller('livrets'));
      break;
    case 'editeur':
      // Relu : ses propriétés ont pu changer depuis la liste.
      if (dejaOuvert) await enregistrerLivretOuvert();
      livretOuvert = (await lire('livrets', livretOuvert!.id)) ?? livretOuvert;
      await ouvrirEditeur(zone, livretOuvert!, biblio, () => void aller('livrets'));
      break;
    case 'chants':
      gardeSortie = (await ecranChants(zone)).quitterSiModifiee;
      break;
    case 'textes':
      gardeSortie = (await ecranTextes(zone)).quitterSiModifiee;
      break;
    case 'notes':
      gardeSortie = (await ecranNotes(zone)).quitterSiModifiee;
      break;
    case 'images':
      ecranImages(zone, biblio);
      break;
    case 'paroisse':
      gardeSortie = (await ecranParoisse(zone, biblio)).quitterSiModifiee;
      break;
  }
  document.body.dataset.ecran = ecran;
}

function ouvrirLivret(f: FicheLivret) {
  livretOuvert = f;
  void aller('editeur');
}

/** Avant un redémarrage pour mise à jour : enregistre le livret ouvert, demande pour une fiche modifiée. */
async function avantRedemarrage(): Promise<boolean> {
  if (gardeSortie && !(await gardeSortie())) return false;
  if (ecranCourant === 'editeur') await enregistrerLivretOuvert();
  return true;
}

async function aPropos() {
  const [version, donnees, reglage] = await Promise.all([versionAmbon(), emplacementBase(), reglageAuto()]);
  modale(
    'À propos d’Ambon',
    [h('p', {}, `Ambon, éditeur de livrets de messe. Version ${version}.`), h('p', {}, `Données : ${donnees}.`), ...(reglage ? [reglage] : [])],
    [
      { texte: 'Rechercher une mise à jour', action: () => void rechercherMaintenant() },
      { texte: 'Fermer', principal: true, action: () => undefined },
    ],
  );
}

/** Copie complète, dernières modifications du livret ouvert comprises. */
async function copierTout(): Promise<string | null> {
  if (ecranCourant === 'editeur') await enregistrerLivretOuvert();
  return sauvegarderTout();
}

async function sauvegarde() {
  let chemin: string | null;
  try {
    chemin = await copierTout();
  } catch (e) {
    console.warn('Sauvegarde impossible', e);
    return informer('Sauvegarde impossible', 'La copie n’a pas pu être écrite. Vérifiez la place disponible ou choisissez un autre dossier.');
  }
  if (chemin) informer('Sauvegarde faite', `Toutes les bibliothèques (livrets, chants, textes, notes, images, paroisse, archives) sont enregistrées dans : ${chemin}`);
}

/** Reprend le livret du premier prototype (stockage local) dans la bibliothèque des livrets. */
async function reprendreAncienLivret() {
  const ancien = localStorage.getItem('ambon.livret.courant');
  if (!ancien) return;
  try {
    const livret = JSON.parse(ancien) as Livret;
    const t = maintenant();
    const cats = await categories();
    const titre = livret.blocs.find((b) => b.type === 'titre')?.titre ?? 'Livret du prototype';
    await enregistrer('livrets', { id: livret.id, titre, categorie: cats[0]?.id ?? '', paroisse: '', date: '', statut: 'brouillon', modele: false, favori: false, etiquettes: [], cree: t, modifie: t, derniereOuverture: '', livret });
  } catch {
    /* ignoré */
  }
  localStorage.removeItem('ambon.livret.courant');
}

async function demarrer() {
  // Un fichier lâché à côté d'une zone de dépôt remplacerait Ambon par ce fichier.
  for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => (e as DragEvent).dataTransfer?.types.includes('Files') && e.preventDefault());
  await Promise.all(
    ['11pt "EB Garamond"', 'italic 11pt "EB Garamond"', '600 11pt "EB Garamond"', '700 11pt "EB Garamond"', '700 30px "UnifrakturCook"'].map((f) => document.fonts.load(f, 'Ambon é')),
  );
  biblio = await chargerBibliotheque();
  await reprendreAncienLivret();
  await categories();

  const logo = h('div', { class: 'logo' }, h('span', {}, 'Ambon'));
  logo.insertAdjacentHTML('afterbegin', SVG_PUPITRE);
  $('#appli').replaceChildren(
    h(
      'div',
      { class: 'appli' },
      h(
        'header',
        { class: 'entete' },
        logo,
        h(
          'nav',
          { 'aria-label': 'Sections' },
          ...LIBELLES.map(([e, t]) =>
            h(
              'a',
              {
                href: '#',
                'data-ecran': e,
                onclick: (ev: Event) => {
                  ev.preventDefault();
                  if ((ev.currentTarget as HTMLElement).getAttribute('aria-disabled') === 'true') return;
                  void aller(e);
                },
              },
              t,
            ),
          ),
        ),
        h(
          'div',
          { class: 'actions' },
          h('button', { onclick: () => void sauvegarde(), title: 'Copie de toutes les bibliothèques dans un seul fichier' }, 'Sauvegarder tout'),
          h(
            'button',
            {
              onclick: () => void aPropos(),
              'aria-label': 'À propos',
            },
            '?',
          ),
        ),
      ),
      h('div', { id: 'contenu', class: 'contenu' }),
    ),
  );

  // ?demo=1 : ouvre directement un livret de test (texte de remplissage neutre), pour les essais et tests automatisés.
  if (new URLSearchParams(location.search).has('demo')) {
    const t = maintenant();
    const cats = await categories();
    const demo: FicheLivret = { id: 'livret_demo', titre: 'Test de mise en page', categorie: cats[0].id, paroisse: '', date: '', statut: 'brouillon', modele: false, favori: false, etiquettes: [], cree: t, modifie: t, derniereOuverture: t, livret: livretDemo() };
    await enregistrer('livrets', demo);
    livretOuvert = demo;
    await aller('editeur');
  } else await aller('livrets');
  document.body.dataset.pret = '1';
  const copie = await copieMigration();
  if (copie) informer('Bibliothèques mises à jour', `Les auteurs et la cote des chants, le statut des droits et la source des textes ne sont plus utilisés par Ambon : ils ont été retirés des fiches. Tout ce qui était noté est conservé dans une copie faite juste avant : ${copie}`);
  void verifierAuDemarrage({ sauvegarder: copierTout, avantRedemarrage });
}

void demarrer();
