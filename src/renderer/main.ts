// Éditeur de livret Ambon (prototype du risque principal).

import '@fontsource/eb-garamond/400.css';
import '@fontsource/eb-garamond/400-italic.css';
import '@fontsource/eb-garamond/600.css';
import '@fontsource/eb-garamond/700.css';
import '@fontsource/unifrakturcook/700.css';
import './styles/livret.css';
import './styles/app.css';

import type { Bloc, ImageDansBloc, Livret, PositionImage, StatutDroits, TypeBloc } from './model';
import { LIBELLES_POSITION, REGLAGES_PAR_DEFAUT, libellePage, nouveauBloc, nouveauLivret, nouvelId } from './model';
import type { ImageBibliotheque } from './library/images';
import { chargerBibliotheque, enregistrerImagesPerso, lireFichierImage, urlImage } from './library/images';
import { miseEnPageAutomatique, paginer, type ResultatPagination } from './layout/pagination';
import { construireToutesLesPages, remplissage } from './layout/pages';
import { controlerAvantExport, imagesTropPetites, preparerImpression, appliquerAllegement, attendreImagesEtPolices, type TypeSortie } from './export/sortie';
import { installerGlisser, type SourceGlisser } from './editor/glisser';
import { livretDemo } from './demo';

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

const CLE_STOCKAGE = 'ambon.livret.courant';
const ZOOM = 0.85;

let livret: Livret;
let biblio: Map<string, ImageBibliotheque>;
let selection: string | null = null;
let imageSelectionnee: string | null = null;
let filtreImages: 'tout' | 'illustration' | 'filigrane' | 'ornement' | 'perso' = 'tout';
let derniereFusion: { cle: string; t: number } | null = null;
const passe: string[] = [];
const futur: string[] = [];
let resultat: ResultatPagination | null = null;

const $ = <T extends HTMLElement>(sel: string, racine: ParentNode = document) => racine.querySelector<T>(sel)!;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...enfants: (Node | string | null | undefined | false)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const e of enfants) if (e !== null && e !== undefined && e !== false) el.append(e);
  return el;
}

const SVG_PUPITRE = `<svg width="34" height="34" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M32 4v14M27 9h10"/><path d="M8 24c8-4 16-3 24 2 8-5 16-6 24-2v12c-8-4-16-3-24 2-8-5-16-6-24-2z"/><path d="M32 26v12"/><path d="M32 40v18M22 60h20"/></svg>`;

// ---------- État, historique, sauvegarde ----------

function sauver() {
  localStorage.setItem(CLE_STOCKAGE, JSON.stringify(livret));
}

function modifier(fn: (l: Livret) => void, opts: { fusion?: string; panneau?: boolean } = {}) {
  const avant = JSON.stringify(livret);
  const maintenant = Date.now();
  const fusionner = opts.fusion && derniereFusion && derniereFusion.cle === opts.fusion && maintenant - derniereFusion.t < 1500;
  if (!fusionner) {
    passe.push(avant);
    if (passe.length > 200) passe.shift();
  }
  derniereFusion = opts.fusion ? { cle: opts.fusion, t: maintenant } : null;
  futur.length = 0;
  fn(livret);
  sauver();
  planifierRendu(opts.panneau ?? true);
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

const blocSelectionne = () => livret.blocs.find((b) => b.id === selection) ?? null;

// ---------- Rendu ----------

let minuterie = 0;
let panneauARefaire = false;
function planifierRendu(panneau: boolean) {
  panneauARefaire ||= panneau;
  clearTimeout(minuterie);
  minuterie = window.setTimeout(() => {
    rendre(panneauARefaire);
    panneauARefaire = false;
  }, 60);
}

function rendre(panneau = true) {
  if (selection && !blocSelectionne()) selection = null;
  rendreListeBlocs();
  rendreApercu();
  if (panneau) rendrePanneau();
  $('#btn-annuler').toggleAttribute('disabled', passe.length === 0);
  $('#btn-retablir').toggleAttribute('disabled', futur.length === 0);
}

function rendreApercu() {
  resultat = paginer(livret, biblio, livret.reglages);
  const pages = construireToutesLesPages(resultat, livret, biblio);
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

function rendreBandeau() {
  const r = resultat!;
  const b = $('.bandeau');
  b.replaceChildren();
  const remplis = r.pages
    .filter((p) => !p.cle.startsWith('x'))
    .map((p) => `${libellePage(p.cle).toLowerCase()} à ${Math.round(remplissage(p) * 100)} %`)
    .join(', ');
  if (r.tient) b.append(h('span', { class: 'ok' }, `Remplissage : ${remplis}. Aucun débordement.`));
  else {
    const raison = r.pages.some((p) => p.tropPlein) ? 'Un paragraphe est plus haut qu’une page.' : `Le contenu dépasse de ${r.pagesEnTrop} page${r.pagesEnTrop > 1 ? 's' : ''}.`;
    b.append(h('span', { class: 'alerte', role: 'alert' }, `Débordement : ${raison} Aucun texte n’est coupé.`), h('button', { class: 'principal', onclick: lancerMiseEnPageAuto }, 'Mise en page automatique'));
  }
  const g = livret.reglages;
  const modifie = g.espacement !== 1 || g.echelleImages !== 1 || g.taillePolice !== REGLAGES_PAR_DEFAUT.taillePolice;
  b.append(
    h(
      'span',
      { class: 'info' },
      `Espacement ${Math.round(g.espacement * 100)} %, images ${Math.round(g.echelleImages * 100)} %, texte ${g.taillePolice} pt. ${livret.pages} pages${livret.encart ? ' + encart' : ''}.`,
    ),
  );
  if (modifie) b.append(h('button', { onclick: () => modifier((l) => (l.reglages = { ...REGLAGES_PAR_DEFAUT })) }, 'Rétablir les réglages'));
  const petites = imagesTropPetites(r, biblio, livret);
  if (petites.length) b.append(h('span', { class: 'alerte' }, `Image trop petite pour l’impression : ${petites.join(', ')}.`));
  const manquants = livret.blocs.filter((x) => x.type === 'chant' && (!x.auteurs?.trim() || !x.cote?.trim())).length;
  if (manquants) b.append(h('span', { class: 'alerte' }, `${manquants} chant${manquants > 1 ? 's' : ''} sans auteurs ou cote.`));
}

const LIBELLE_TYPE: Record<TypeBloc, string> = { titre: 'Titre', texte: 'Texte', chant: 'Chant' };

function resumeBloc(b: Bloc) {
  const morceaux = [LIBELLE_TYPE[b.type]];
  if (b.type !== 'titre') morceaux.push(`${b.colonnes} colonne${b.colonnes > 1 ? 's' : ''}`);
  if (b.images.length) morceaux.push(b.images.some((i) => i.position === 'filigrane') ? 'filigrane' : `${b.images.length} image${b.images.length > 1 ? 's' : ''}`);
  return morceaux.join(', ');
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
      h('button', { class: 'nom', onclick: () => choisirBloc(b.id) }, `${i + 1}. ${b.titre || '(sans titre)'}`, h('small', {}, resumeBloc(b))),
    );
    ul.appendChild(li);
  });
}

function rendreBibliotheque() {
  const grille = $('.grille-images');
  grille.replaceChildren();
  for (const img of biblio.values()) {
    if (filtreImages === 'perso' ? !img.perso : filtreImages !== 'tout' && !img.usage.includes(filtreImages)) continue;
    grille.appendChild(
      h(
        'button',
        {
          class: 'vignette',
          'data-image-id': img.id,
          title: `${img.titre}\n${img.auteur}, ${img.licence}\nCliquer pour ajouter au bloc sélectionné, ou glisser sur un bloc.`,
        },
        h('img', { src: urlImage(img), alt: '' }),
        h('span', {}, img.titre),
      ),
    );
  }
  document.querySelectorAll<HTMLButtonElement>('.filtre-images button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtre === filtreImages)));
}

function champ(libelle: string, controle: HTMLElement) {
  const id = nouvelId('champ');
  controle.id = id;
  return h('div', { class: 'champ' }, h('label', { for: id }, libelle), controle);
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

function carteImage(b: Bloc, img: ImageDansBloc) {
  const info = biblio.get(img.imageId);
  const select = h('select', { 'aria-label': 'Placement' }) as HTMLSelectElement;
  (Object.keys(LIBELLES_POSITION) as PositionImage[]).forEach((p) => {
    if (p === 'centre' && (b.colonnes === 1 || b.type === 'titre')) return;
    select.appendChild(h('option', { value: p, selected: p === img.position }, LIBELLES_POSITION[p]));
  });
  select.addEventListener('change', () => deplacerImage(b.id, img.id, b.id, select.value as PositionImage));
  return h(
    'div',
    { class: `carte-image${img.id === imageSelectionnee ? ' image-selectionnee' : ''}` },
    h(
      'div',
      { class: 'entete-carte' },
      info ? h('img', { src: urlImage(info), alt: '' }) : null,
      h('div', {}, h('b', {}, info?.titre ?? 'Image introuvable'), info ? h('div', { class: 'licence' }, `${info.auteur}, ${info.licence}`) : null),
    ),
    h('div', { class: 'champ' }, h('span', { class: 'libelle' }, 'Placement'), select),
    curseur('Largeur', img.largeur, 8, 100, (v) =>
      modifier(
        (l) => {
          trouverImage(l, b.id, img.id)!.largeur = v;
        },
        { fusion: `largeur-${img.id}`, panneau: false },
      ),
    ),
    curseur('Opacité', Math.round(img.opacite * 100), 5, 100, (v) =>
      modifier(
        (l) => {
          trouverImage(l, b.id, img.id)!.opacite = v / 100;
        },
        { fusion: `opacite-${img.id}`, panneau: false },
      ),
    ),
    h(
      'button',
      {
        onclick: () =>
          modifier((l) => {
            const x = l.blocs.find((y) => y.id === b.id)!;
            x.images = x.images.filter((y) => y.id !== img.id);
          }),
      },
      'Retirer l’image',
    ),
  );
}

function rendrePanneau() {
  const p = $('.panneau.droite');
  p.replaceChildren();
  const b = blocSelectionne();
  if (!b) {
    p.append(h('h3', {}, 'Bloc sélectionné'), h('p', { class: 'vide' }, 'Cliquez sur un bloc dans l’aperçu ou dans la liste.'));
    return;
  }
  const maj = (fn: (x: Bloc) => void, fusion?: string) =>
    modifier((l) => fn(l.blocs.find((x) => x.id === b.id)!), { fusion, panneau: !fusion });
  const texte = (val: string, cle: keyof Bloc, multi = false) => {
    const el = (multi ? h('textarea', { spellcheck: 'true', lang: 'fr' }) : h('input', { type: 'text' })) as HTMLInputElement | HTMLTextAreaElement;
    el.value = val;
    el.addEventListener('input', () => maj((x) => ((x as unknown as Record<string, unknown>)[cle] = el.value), `${b.id}-${String(cle)}`));
    return el;
  };
  const index = livret.blocs.findIndex((x) => x.id === b.id);
  p.append(
    h('h3', {}, `Bloc sélectionné : ${LIBELLE_TYPE[b.type].toLowerCase()}`),
    h(
      'div',
      { class: 'groupe-boutons' },
      h('button', { disabled: index === 0, onclick: () => modifier((l) => l.blocs.splice(index - 1, 0, ...l.blocs.splice(index, 1))) }, 'Monter'),
      h('button', { disabled: index === livret.blocs.length - 1, onclick: () => modifier((l) => l.blocs.splice(index + 1, 0, ...l.blocs.splice(index, 1))) }, 'Descendre'),
      h(
        'button',
        {
          onclick: () =>
            modifier((l) => {
              const copie: Bloc = JSON.parse(JSON.stringify(b));
              copie.id = nouvelId('bloc');
              copie.images.forEach((i) => (i.id = nouvelId('img')));
              l.blocs.splice(index + 1, 0, copie);
            }),
        },
        'Dupliquer',
      ),
      h(
        'button',
        {
          onclick: () => {
            selection = null;
            modifier((l) => l.blocs.splice(index, 1));
          },
        },
        'Supprimer',
      ),
    ),
    champ(b.type === 'titre' ? 'Titre du livret' : 'Titre du bloc', texte(b.titre, 'titre')),
  );
  if (b.type === 'titre') {
    p.append(champ('Sous-titre (paroisse, date)', texte(b.sousTitre ?? '', 'sousTitre')));
    p.append(
      h(
        'button',
        { class: 'principal', onclick: () => importerImage({ usage: 'logo', versBloc: b.id }) },
        b.images.some((i) => biblio.get(i.imageId)?.usage.includes('logo')) ? 'Changer le logo de la paroisse' : 'Ajouter le logo de la paroisse',
      ),
      h('p', { class: 'vide' }, 'Le logo se place en haut à gauche, à côté du titre. Vous pouvez ensuite le glisser ailleurs ou changer sa taille.'),
    );
  }
  if (b.type !== 'titre') {
    p.append(
      h(
        'div',
        { class: 'champ' },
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
                    if (n === 1) x.images.forEach((i) => i.position === 'centre' && (i.position = 'dessus'));
                  }),
              },
              String(n),
            ),
          ),
        ),
      ),
    );
  }
  p.append(
    champ(
      b.type === 'chant' ? 'Paroles (ligne vide entre couplets, retours à la ligne conservés)' : 'Texte (ligne vide entre paragraphes)',
      texte(b.texte, 'texte', true),
    ),
  );
  if (b.type === 'chant') {
    p.append(champ('Auteurs (imprimés sous le chant)', texte(b.auteurs ?? '', 'auteurs')), champ('Cote', texte(b.cote ?? '', 'cote')));
  }
  if (b.type !== 'titre') {
    const droits = h('select', {}) as HTMLSelectElement;
    (
      [
        ['libre', 'Libre'],
        ['autorise', 'Autorisé'],
        ['attente', 'En attente'],
      ] as [StatutDroits, string][]
    ).forEach(([v, t]) => droits.appendChild(h('option', { value: v, selected: v === b.droits }, t)));
    droits.addEventListener('change', () => maj((x) => (x.droits = droits.value as StatutDroits)));
    p.append(champ('Source du texte', texte(b.source, 'source')), champ('Statut des droits', droits));
  }
  p.append(h('h3', {}, 'Images'));
  if (!b.images.length) p.append(h('p', { class: 'vide' }, 'Glissez une image de la bibliothèque sur ce bloc, ou cliquez sur une vignette.'));
  b.images.forEach((img) => p.append(carteImage(b, img)));
}

// ---------- Actions ----------

function choisirBloc(id: string | null, imageId: string | null = null) {
  selection = id;
  imageSelectionnee = imageId;
  rendre(true);
}

function trouverImage(l: Livret, blocId: string, imageId: string) {
  return l.blocs.find((b) => b.id === blocId)?.images.find((i) => i.id === imageId);
}

const LARGEUR_PAR_POSITION: Record<PositionImage, number> = { gauche: 40, droite: 40, centre: 36, dessus: 45, dessous: 45, filigrane: 75 };

function ajusterPourPosition(img: ImageDansBloc, ancienne: PositionImage | null, nouvelle: PositionImage) {
  if (nouvelle === 'filigrane' && ancienne !== 'filigrane') {
    img.opacite = 0.15;
    img.largeur = LARGEUR_PAR_POSITION.filigrane;
  } else if (ancienne === 'filigrane' && nouvelle !== 'filigrane') {
    img.opacite = 1;
    img.largeur = LARGEUR_PAR_POSITION[nouvelle];
  }
  img.position = nouvelle;
}

function deplacerImage(deBloc: string, imageId: string, versBloc: string, position: PositionImage) {
  modifier((l) => {
    const source = l.blocs.find((b) => b.id === deBloc)!;
    const img = source.images.find((i) => i.id === imageId)!;
    const cible = l.blocs.find((b) => b.id === versBloc)!;
    if (position === 'centre' && (cible.colonnes === 1 || cible.type === 'titre')) position = 'dessus';
    ajusterPourPosition(img, img.position, position);
    if (deBloc !== versBloc) {
      source.images = source.images.filter((i) => i.id !== imageId);
      cible.images.push(img);
    }
  });
  selection = versBloc;
  imageSelectionnee = imageId;
}

function ajouterImage(blocId: string, imageId: string, position: PositionImage) {
  const id = nouvelId('img');
  modifier((l) => {
    const b = l.blocs.find((x) => x.id === blocId)!;
    if (position === 'centre' && (b.colonnes === 1 || b.type === 'titre')) position = 'dessus';
    const img: ImageDansBloc = { id, imageId, position, largeur: LARGEUR_PAR_POSITION[position], opacite: 1 };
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
  selection = b.id;
}

function modale(titre: string, contenu: (Node | string)[], boutons: { texte: string; principal?: boolean; action: () => void }[]) {
  const fond = h('div', { class: 'modale-fond' });
  const fermer = () => fond.remove();
  const boite = h(
    'div',
    { class: 'modale', role: 'dialog', 'aria-modal': 'true', 'aria-label': titre },
    h('h2', {}, titre),
    ...contenu,
    h(
      'div',
      { class: 'pied' },
      ...boutons.map((b) =>
        h(
          'button',
          {
            class: b.principal ? 'principal' : '',
            onclick: () => {
              fermer();
              b.action();
            },
          },
          b.texte,
        ),
      ),
    ),
  );
  fond.appendChild(boite);
  document.body.appendChild(fond);
  (boite.querySelector('button.principal') as HTMLButtonElement | null)?.focus();
}

function lancerMiseEnPageAuto() {
  const res = miseEnPageAutomatique(livret, biblio);
  if (res.tient) {
    modifier((l) => (l.reglages = { ...res.reglages }));
    return;
  }
  // La mise en page automatique ne suffit pas : proposer une feuille ou un encart, après confirmation.
  let choix: 'feuille' | 'encart' = 'feuille';
  const radio = (valeur: 'feuille' | 'encart', texte: string, coche: boolean, inactif = false) => {
    const r = h('input', { type: 'radio', name: 'ajout', value: valeur, checked: coche, disabled: inactif }) as HTMLInputElement;
    r.addEventListener('change', () => (choix = valeur));
    return h('label', {}, r, texte);
  };
  modale(
    `Le contenu dépasse ${livret.pages} pages`,
    [
      h('p', {}, 'La mise en page automatique ne suffit pas sans descendre sous la taille minimale du texte. Aucun texte ne sera coupé.'),
      h(
        'div',
        { class: 'choix' },
        radio('feuille', `Ajouter une feuille A4 : +4 pages (le livret passe à ${livret.pages + 4} pages)`, true),
        radio('encart', livret.encart ? 'Encart A5 déjà présent' : 'Ajouter un encart A5 recto verso : +2 pages', false, livret.encart),
      ),
    ],
    [
      { texte: 'Annuler', action: () => undefined },
      {
        texte: 'Confirmer',
        principal: true,
        action: () =>
          modifier((l) => {
            if (choix === 'feuille') l.pages += 4;
            else l.encart = true;
            // Avec la place ajoutée, on recalcule les réglages les plus confortables qui tiennent.
            const essai = miseEnPageAutomatique(l, biblio);
            l.reglages = essai.tient ? { ...essai.reglages } : { ...REGLAGES_PAR_DEFAUT };
          }),
      },
    ],
  );
}

async function exporter(type: TypeSortie) {
  const nom = (livret.blocs.find((b) => b.type === 'titre')?.titre || livret.titre).replace(/[\\/:*?"<>|[\]]/g, '').trim() || 'livret';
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

function enregistrerFichier() {
  const utilisees = new Set(livret.blocs.flatMap((b) => b.images.map((i) => i.imageId)));
  const imagesPerso = [...biblio.values()].filter((i) => i.perso && utilisees.has(i.id));
  const blob = new Blob([JSON.stringify({ ...livret, imagesPerso }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${livret.titre || 'livret'}.ambon` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function ouvrirFichier() {
  const input = h('input', { type: 'file', accept: '.ambon,application/json' }) as HTMLInputElement;
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    try {
      const l = JSON.parse(await f.text()) as Livret;
      if (l.version !== 1 || !Array.isArray(l.blocs)) throw new Error('format');
      if (Array.isArray(l.imagesPerso)) enregistrerImagesPerso(biblio, l.imagesPerso as ImageBibliotheque[]);
      delete l.imagesPerso;
      rendreBibliotheque();
      modifier((x) => Object.assign(x, l));
      selection = null;
    } catch {
      modale('Fichier illisible', ['Ce fichier n’est pas un livret Ambon.'], [{ texte: 'Fermer', principal: true, action: () => undefined }]);
    }
  });
  input.click();
}

// ---------- Images personnelles (logo de la paroisse, photos) ----------

function importerImage(opts: { usage: 'logo' | 'illustration' | 'filigrane'; versBloc?: string }) {
  const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/svg+xml,.png,.jpg,.jpeg,.svg' }) as HTMLInputElement;
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f) return;
    let lu: Awaited<ReturnType<typeof lireFichierImage>>;
    try {
      lu = await lireFichierImage(f);
    } catch {
      modale('Image illisible', ['Ce fichier n’est pas une image PNG, JPEG ou SVG lisible.'], [{ texte: 'Fermer', principal: true, action: () => undefined }]);
      return;
    }
    const logo = opts.usage === 'logo';
    const entree = (valeur: string) => {
      const i = h('input', { type: 'text' }) as HTMLInputElement;
      i.value = valeur;
      return i;
    };
    const titre = entree(logo ? 'Logo de la paroisse' : f.name.replace(/\.[^.]+$/, ''));
    const source = entree(logo ? 'Paroisse' : '');
    const auteur = entree(logo ? 'Paroisse' : '');
    const licence = entree(logo ? 'Usage réservé à la paroisse' : '');
    const statut = h('select', {}) as HTMLSelectElement;
    (
      [
        ['libre', 'Libre'],
        ['autorise', 'Autorisé'],
        ['attente', 'En attente'],
      ] as [StatutDroits, string][]
    ).forEach(([v, t]) => statut.appendChild(h('option', { value: v, selected: v === (logo ? 'autorise' : 'attente') }, t)));
    const credit = h('input', { type: 'checkbox' }) as HTMLInputElement;
    const usage = h('select', {}) as HTMLSelectElement;
    (
      [
        ['logo', 'Logo'],
        ['illustration', 'Illustration'],
        ['filigrane', 'Filigrane'],
      ] as const
    ).forEach(([v, t]) => usage.appendChild(h('option', { value: v, selected: v === opts.usage }, t)));
    const apercu = h('img', { src: lu.donnees, alt: '', style: 'max-height:90px;max-width:160px;object-fit:contain;align-self:center' });
    const taille = lu.pixels ? `${lu.pixels.largeur} × ${lu.pixels.hauteur} pixels` : 'image vectorielle, nette à toute taille';
    modale(
      logo ? 'Logo de la paroisse' : 'Importer une image',
      [
        apercu,
        h('p', { class: 'vide' }, taille),
        champ('Titre', titre),
        champ('Usage', usage),
        champ('Source', source),
        champ('Auteur', auteur),
        champ('Licence ou autorisation', licence),
        champ('Statut des droits', statut),
        h('label', {}, credit, ' Crédit obligatoire dans le livret'),
      ],
      [
        { texte: 'Annuler', action: () => undefined },
        {
          texte: 'Enregistrer',
          principal: true,
          action: () => {
            const id = nouvelId('perso');
            enregistrerImagesPerso(biblio, [
              {
                id,
                titre: titre.value.trim() || 'Image',
                fichier: f.name,
                theme: [],
                usage: [usage.value as 'logo' | 'illustration' | 'filigrane'],
                ratio: lu.ratio,
                auteur: auteur.value.trim(),
                source: source.value.trim(),
                licence: licence.value.trim(),
                urlLicence: '',
                creditObligatoire: credit.checked,
                statutDroits: statut.value as StatutDroits,
                dateAjout: new Date().toISOString().slice(0, 10),
                pixels: lu.pixels,
                perso: true,
                donnees: lu.donnees,
              },
            ]);
            rendreBibliotheque();
            if (opts.versBloc) placerLogo(opts.versBloc, id);
          },
        },
      ],
    );
  });
  input.click();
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

function construireInterface() {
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
  const nav = (t: string, actif = false) => h('a', { href: '#', 'aria-current': actif ? 'page' : null, 'aria-disabled': actif ? null : 'true', title: actif ? null : 'Prévu dans une prochaine étape' }, t);
  $('#appli').replaceChildren(
    h(
      'div',
      { class: 'appli' },
      h(
        'header',
        { class: 'entete' },
        (() => {
          const logo = h('div', { class: 'logo' }, h('span', {}, 'Ambon'));
          logo.insertAdjacentHTML('afterbegin', SVG_PUPITRE);
          return logo;
        })(),
        h('nav', { 'aria-label': 'Sections' }, nav('Livrets'), nav('Éditeur', true), nav('Chants'), nav('Textes'), nav('Images'), nav('Paroisses')),
        h(
          'div',
          { class: 'actions' },
          h('button', { id: 'btn-annuler', onclick: annuler, title: 'Ctrl+Z' }, 'Annuler'),
          h('button', { id: 'btn-retablir', onclick: retablir, title: 'Ctrl+Y' }, 'Rétablir'),
          h('button', { onclick: ouvrirFichier }, 'Ouvrir'),
          h('button', { onclick: enregistrerFichier }, 'Enregistrer'),
          h('button', { onclick: lancerMiseEnPageAuto }, 'Mise en page automatique'),
          h('button', { class: 'principal', onclick: demanderExport }, 'Exporter'),
        ),
      ),
      h('div', { class: 'bandeau', 'aria-live': 'polite' }),
      h(
        'div',
        { class: 'espace-travail' },
        h(
          'aside',
          { class: 'panneau gauche' },
          h('h3', {}, 'Blocs (glisser pour déplacer)'),
          h('ul', { class: 'liste-blocs' }),
          h('div', { class: 'ajout-blocs' }, h('button', { onclick: () => ajouterBloc('texte') }, '+ Texte'), h('button', { onclick: () => ajouterBloc('chant') }, '+ Chant'), h('button', { onclick: () => ajouterBloc('titre') }, '+ Titre')),
          h('h3', {}, 'Bibliothèque d’images'),
          h('div', { class: 'filtre-images' }, filtre('tout', 'Tout'), filtre('illustration', 'Illustrations'), filtre('filigrane', 'Filigranes'), filtre('ornement', 'Ornements'), filtre('perso', 'Mes images')),
          h('button', { onclick: () => importerImage({ usage: 'illustration' }) }, '+ Importer une image'),
          h('div', { class: 'grille-images' }),
        ),
        h('main', { class: 'apercu', 'aria-label': 'Aperçu du livret' }, h('div', { class: 'planche' })),
        h('aside', { class: 'panneau droite' }),
      ),
    ),
  );

  installerGlisser({
    racine: $('.espace-travail'),
    sourceDepuis: (cible) => {
      const img = cible.closest<HTMLImageElement>('.apercu img.image-bloc');
      if (img) {
        const blocId = img.closest<HTMLElement>('.bloc')!.dataset.blocId!;
        return { type: 'bloc', blocId, imageBlocId: img.dataset.imageBloc!, url: img.src };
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
    deposer: (s: SourceGlisser, d) => {
      if (s.type === 'bloc') deplacerImage(s.blocId, s.imageBlocId, d.blocId, d.position);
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

  // Clic sur un bloc sans image : géré ici (le glisser ne capte que les images).
  $('.apercu').addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.image-bloc')) return;
    const bloc = t.closest<HTMLElement>('.bloc');
    choisirBloc(bloc?.dataset.blocId ?? null);
  });

  document.addEventListener('keydown', (e) => {
    const dansChamp = (e.target as HTMLElement).closest('input, textarea, select');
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

async function demarrer() {
  biblio = await chargerBibliotheque();
  await Promise.all(
    ['11pt "EB Garamond"', 'italic 11pt "EB Garamond"', '600 11pt "EB Garamond"', '700 11pt "EB Garamond"', '700 30px "UnifrakturCook"'].map((f) => document.fonts.load(f, 'Ambon é')),
  );
  const params = new URLSearchParams(location.search);
  const sauve = localStorage.getItem(CLE_STOCKAGE);
  livret = params.has('demo') ? livretDemo() : sauve ? (JSON.parse(sauve) as Livret) : nouveauLivret();
  construireInterface();
  rendreBibliotheque();
  rendre(true);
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
    modifier: (fn: (l: Livret) => void) => modifier(fn),
  };
  document.body.dataset.pret = '1';
}

void demarrer();
