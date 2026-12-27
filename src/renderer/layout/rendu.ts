// Rendu d'un fragment de bloc en DOM : 1 ou 2 colonnes, images aimantées, filigrane.
// Le même DOM sert à l'écran, à la mesure, au PDF et au PNG : ce qu'on voit est ce qui s'imprime.

import type { Bloc, ImageDansBloc, Paragraphe, PositionImage, ReglagesMiseEnPage, Segment, StyleTexte } from '../model';
import { positionPour } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
import { dessinerTitre, effetsActifs } from './titre';
import { compacter, mots, paragraphes, styleDe, texteDe, type Mot } from '../texte/riche';

export const MM = 96 / 25.4;
export const PAGE = { largeurMm: 148, hauteurMm: 210, margeMm: 11 };
export const CONTENU = {
  largeur: (PAGE.largeurMm - 2 * PAGE.margeMm) * MM,
  hauteur: (PAGE.hauteurMm - 2 * PAGE.margeMm) * MM,
};
const GOUTTIERE = 5 * MM;
const RETRAIT_IMAGE = 2.5 * MM;
/** Interligne normal du livret (styles/livret.css). */
export const INTERLIGNE = 1.28;
export const RETRAIT_MM = 5;

/**
 * Position dans le texte d'un bloc : paragraphe, puis mot dans ce paragraphe (0 = début du paragraphe).
 * Une fin { para: k, mot: 0 } s'arrête après le paragraphe k - 1 ; { para: k, mot: m } inclut les m premiers mots du paragraphe k.
 */
export interface Position {
  para: number;
  mot: number;
}

export const DEBUT: Position = { para: 0, mot: 0 };

export function memePosition(a: Position, b: Position): boolean {
  return a.para === b.para && a.mot === b.mot;
}

export interface Fragment {
  bloc: Bloc;
  /** Texte [debut, fin[ de ce fragment. */
  debut: Position;
  fin: Position;
  premier: boolean;
  dernier: boolean;
}

export interface ContexteRendu {
  reglages: ReglagesMiseEnPage;
  biblio: Map<string, ImageBibliotheque>;
}

interface Jeton extends Mot {
  /** Indice du paragraphe d'origine. */
  para: number;
  /** Premier mot de son paragraphe. */
  premier: boolean;
}

/** Nombre de mots d'un paragraphe (les coupures à l'intérieur d'un paragraphe se font entre deux mots). */
export function nombreMots(para: Paragraphe): number {
  return mots(para).length;
}

function jetons(paras: Paragraphe[], debut: Position, fin: Position): Jeton[] {
  const res: Jeton[] = [];
  const dernier = fin.mot > 0 ? fin.para : fin.para - 1;
  for (let p = debut.para; p <= dernier && p < paras.length; p++)
    mots(paras[p]).forEach((m, i) => {
      if ((p > debut.para || i >= debut.mot) && (p < fin.para || i < fin.mot)) res.push({ ...m, para: p, premier: i === 0 });
    });
  return res;
}

/** Rappel du refrain en tête de la suite d'un chant (décision B) : « R/ » et la première ligne du refrain. */
export function rappelRefrain(paras: Paragraphe[]): string | null {
  const r = paras[0] && texteDe(paras[0]).trim();
  if (!r || !/^R\s*\//.test(r)) return null;
  const premiere = r.replace(/^R\s*\/\s*/, '').split('\n')[0].trim();
  return premiere ? `R/ ${premiere}…` : null;
}

/** Applique le style d'un segment à un élément. Partagé par le livret et la zone de saisie. */
export function habiller(el: HTMLElement, s: StyleTexte) {
  if (s.gras) el.style.fontWeight = '700';
  if (s.italique) el.style.fontStyle = 'italic';
  const traits = [s.souligne && 'underline', s.barre && 'line-through'].filter(Boolean).join(' ');
  if (traits) el.style.textDecoration = traits;
  if (s.rouge) el.classList.add('rubrique');
  if (s.taille) el.style.fontSize = `${Number(s.taille) / 100}em`;
}

export function habillerParagraphe(el: HTMLElement, p: Paragraphe) {
  if (p.alignement) el.style.textAlign = p.alignement === 'centre' ? 'center' : 'right';
  if (p.retrait) el.style.marginLeft = `${Number(p.retrait) * RETRAIT_MM}mm`;
  if (p.interligne) el.style.lineHeight = String(INTERLIGNE * Number(p.interligne));
}

/** Remplit un conteneur avec des jetons, en recréant les paragraphes. */
function remplirTexte(cible: HTMLElement, paras: Paragraphe[], js: Jeton[], suiteDebut: boolean) {
  for (let i = 0; i < js.length; ) {
    const para = js[i].para;
    const el = document.createElement('p');
    if (i === 0 && suiteDebut) el.className = 'suite';
    const p = paras[para];
    // Repères pour le curseur : paragraphe imprimé, et premier caractère de ce morceau dans le texte du paragraphe.
    el.dataset.p = String(para);
    el.dataset.debut = String(js[i].premier ? 0 : js[i].debut);
    habillerParagraphe(el, p);
    // Une marge interne : elle s'ajoute à l'espace du paragraphe précédent au lieu de s'y fondre.
    if (p.avant && js[i].premier) el.style.paddingTop = `calc(${Number(p.avant)}pt * var(--espace, 1))`;
    if (p.apres !== undefined) el.style.setProperty('--apres', `${Number(p.apres)}pt`);
    const segments: Segment[] = [];
    for (let premier = true; i < js.length && js[i].para === para; i++, premier = false) {
      const j = js[i];
      // Après une coupure, la suite commence au mot : les blancs qui le précèdent restent avant la coupure.
      if (!premier || j.premier) segments.push(...j.blancs);
      segments.push(...j.segments);
      if (j.fin) {
        segments.push(...j.fin);
        // Un retour final n'est pas affiché par le navigateur : on le double.
        if (j.fin[j.fin.length - 1].texte.endsWith('\n')) segments.push({ texte: '\n' });
      }
    }
    for (const s of compacter(segments)) {
      if (!Object.keys(styleDe(s)).length) {
        el.append(s.texte);
        continue;
      }
      const span = document.createElement('span');
      habiller(span, s);
      span.textContent = s.texte;
      el.append(span);
    }
    cible.appendChild(el);
  }
}

function dimensionsImage(img: ImageDansBloc, biblio: Map<string, ImageBibliotheque>, reference: number, echelle: number) {
  const info = biblio.get(img.imageId);
  const ratio = info?.ratio ?? 1;
  const largeur = Math.max(8 * MM, (reference * img.largeur * echelle) / 100);
  return { largeur, hauteur: largeur / ratio, info };
}

function elementImage(img: ImageDansBloc, ctx: ContexteRendu, largeur: number, hauteur: number): HTMLImageElement {
  const info = ctx.biblio.get(img.imageId);
  const el = document.createElement('img');
  el.className = 'image-bloc';
  el.dataset.imageBloc = img.id;
  el.alt = info?.titre ?? '';
  el.draggable = false;
  // Les pages sont refaites à chaque frappe : sans cela, l'image clignoterait.
  el.decoding = 'sync';
  if (info) el.src = urlImage(info);
  el.style.width = `${largeur}px`;
  el.style.height = `${hauteur}px`;
  el.style.opacity = String(img.opacite);
  return el;
}

function figureImage(img: ImageDansBloc, classe: string, ctx: ContexteRendu): HTMLElement {
  const d = dimensionsImage(img, ctx.biblio, CONTENU.largeur, ctx.reglages.echelleImages);
  const fig = document.createElement('div');
  fig.className = classe;
  fig.appendChild(elementImage(img, ctx, d.largeur, d.hauteur));
  return fig;
}

/**
 * Motif répété : le dessin garde ses proportions. Il est agrandi ou réduit pour que les copies remplissent la largeur,
 * sans dépasser un tiers d'agrandissement : au-delà, le reste est réparti entre les copies.
 */
function frise(img: ImageDansBloc, ctx: ContexteRendu): HTMLElement {
  const ratio = ctx.biblio.get(img.imageId)?.ratio ?? 1;
  const voulue = img.frise! * MM * ctx.reglages.echelleImages * ratio;
  const jeu = 2 * MM;
  const n = Math.max(1, Math.round((CONTENU.largeur + jeu) / (voulue + jeu)));
  const largeur = Math.min((CONTENU.largeur - (n - 1) * jeu) / n, voulue * 1.33);
  const bande = document.createElement('div');
  bande.className = 'frise image-bloc';
  bande.dataset.imageBloc = img.id;
  for (let k = 0; k < n; k++) {
    const el = elementImage(img, ctx, largeur, largeur / ratio);
    el.className = '';
    delete el.dataset.imageBloc;
    bande.appendChild(el);
  }
  return bande;
}

/** Crée l'élément d'un fragment. Les colonnes sont équilibrées ensuite par `equilibrer` (élément attaché au DOM). */
export function rendreFragment(f: Fragment, ctx: ContexteRendu): HTMLElement {
  const { bloc } = f;
  const { reglages } = ctx;
  const section = document.createElement('section');
  section.className = `bloc bloc-${bloc.type}`;
  section.dataset.blocId = bloc.id;
  section.style.setProperty('--espace', String(reglages.espacement));
  section.style.fontSize = `${reglages.taillePolice}pt`;

  const colonnes = bloc.type === 'titre' ? 1 : bloc.colonnes;
  if (bloc.type === 'image') {
    // Image seule entre deux blocs : ni titre ni texte, et rien où poser le curseur.
    section.contentEditable = 'false';
    const img = bloc.images[0];
    if (img) section.appendChild(img.frise ? frise(img, ctx) : figureImage(img, 'figure-dessus', ctx));
    return section;
  }
  // Les images du bas vont avec la fin du bloc, les autres avec son début.
  const parPosition = (p: PositionImage) =>
    bloc.images.filter((i) => positionPour(bloc, i.position) === p && (p === 'dessous' || p.startsWith('bas-') || p === 'centre-bas' ? f.dernier : f.premier));

  // Filigrane : derrière le texte, sans influence sur la hauteur.
  const filigranes = parPosition('filigrane');
  if (filigranes.length) {
    const fond = document.createElement('div');
    fond.className = 'filigrane';
    filigranes.forEach((img) => {
      const d = dimensionsImage(img, ctx.biblio, CONTENU.largeur, 1);
      fond.appendChild(elementImage(img, ctx, d.largeur, d.hauteur));
    });
    section.appendChild(fond);
  }

  if (f.premier && bloc.type !== 'titre' && bloc.titre.trim()) {
    const h = document.createElement('h2');
    h.className = 'titre-bloc';
    h.textContent = bloc.titre;
    section.appendChild(h);
  } else if (!f.premier && bloc.type !== 'titre' && bloc.titre.trim()) {
    const h = document.createElement('div');
    h.className = 'titre-suite';
    h.textContent = `${bloc.titre} (suite)`;
    section.appendChild(h);
  }
  const paras = paragraphes(bloc);
  if (!f.premier && bloc.type === 'chant' && f.debut.para > 0) {
    const rappel = rappelRefrain(paras);
    if (rappel) {
      const r = document.createElement('div');
      r.className = 'rappel-refrain';
      r.textContent = rappel;
      section.appendChild(r);
    }
  }

  const figure = (img: ImageDansBloc, classe: string) => figureImage(img, classe, ctx);
  parPosition('dessus').forEach((img) => section.appendChild(figure(img, 'figure-dessus')));

  const corps = document.createElement('div');
  corps.className = `corps colonnes-${colonnes}`;
  section.appendChild(corps);

  const largeurColonne = colonnes === 2 ? (CONTENU.largeur - GOUTTIERE) / 2 : CONTENU.largeur;
  const flottants = (cote: Cote): Flottant[] =>
    (['haut', 'milieu', 'bas'] as const).flatMap((bande) =>
      parPosition(bande === 'haut' ? cote : `${bande}-${cote}`).map((img) => {
        const d = dimensionsImage(img, ctx.biblio, largeurColonne, reglages.echelleImages);
        const l = Math.min(d.largeur, largeurColonne * 0.9);
        const el = elementImage(img, ctx, l, l / (d.info?.ratio ?? 1));
        el.classList.add(`flottant-${cote}`, `bande-${bande}`);
        return { el, cote, bande };
      }),
    );

  const js = jetons(paras, f.debut, f.fin);
  // Le premier paragraphe reprend au milieu (coupure entre deux lignes).
  const suite = f.debut.mot > 0;

  if (colonnes === 1) {
    const col = document.createElement('div');
    col.className = 'colonne';
    const images = [...flottants('gauche'), ...flottants('droite')];
    // Au centre d'une seule colonne : l'image occupe toute la largeur, le texte s'interrompt puis reprend.
    for (const img of parPosition('centre-milieu')) {
      const el = figure(img, 'flottant-plein bande-milieu');
      images.push({ el, cote: 'gauche', bande: 'milieu' });
    }
    images.filter((x) => x.bande === 'haut').forEach((x) => col.appendChild(x.el));
    if (bloc.type === 'titre' && f.premier) {
      const h = document.createElement('h1');
      h.className = 'titre-livret';
      // Un retour final n'est pas affiché par le navigateur : on le double.
      h.textContent = bloc.titre.endsWith('\n') ? `${bloc.titre}\n` : bloc.titre;
      col.appendChild(h);
      const effets = effetsActifs(bloc.effets);
      const dessin = effets && dessinerTitre(bloc.titre, effets, (2 * reglages.taillePolice * 96) / 72, CONTENU.largeur);
      if (dessin === 'trop-long') h.dataset.effetImpossible = '1';
      else if (dessin) {
        // Le texte reste dans la page, caché : il reparaît quand on écrit le titre.
        h.classList.add('avec-effet');
        const orne = document.createElement('div');
        orne.className = 'titre-orne';
        orne.contentEditable = 'false';
        orne.appendChild(dessin);
        col.appendChild(orne);
      }
      if (bloc.sousTitre) {
        const s = document.createElement('div');
        s.className = 'sous-titre';
        s.textContent = bloc.sousTitre;
        col.appendChild(s);
      }
    }
    remplirTexte(col, paras, js, suite);
    corps.appendChild(col);
    if (images.some((x) => x.bande !== 'haut')) aPlacer.set(corps, { colonnes: [{ col, images }], centres: [], hauteur: 0 });
  } else {
    const a = document.createElement('div');
    a.className = 'colonne colonne-a';
    const b = document.createElement('div');
    b.className = 'colonne colonne-b';
    const imagesA = flottants('gauche');
    const imagesB = flottants('droite');
    const centres: Centre[] = [];
    let hauteurCentre = 0;
    for (const bande of ['haut', 'milieu', 'bas'] as const)
      parPosition(bande === 'haut' ? 'centre' : `centre-${bande}`).forEach((img) => {
        const d = dimensionsImage(img, ctx.biblio, CONTENU.largeur, reglages.echelleImages);
        const l = Math.min(d.largeur, CONTENU.largeur * 0.7);
        const h = l / (d.info?.ratio ?? 1);
        const el = elementImage(img, ctx, l, h);
        el.classList.add('image-centre');
        el.style.top = `${hauteurCentre}px`;
        corps.appendChild(el);
        // Réserves de place symétriques dans les deux colonnes, avec un blanc du côté où il y a du texte.
        const largeur = (l - GOUTTIERE) / 2 + RETRAIT_IMAGE;
        const avant = bande === 'haut' ? 0 : RETRAIT_IMAGE;
        const hauteur = avant + h + (bande === 'bas' ? 0 : RETRAIT_IMAGE);
        const reserves = [[imagesA, 'droite'], [imagesB, 'gauche']] as const;
        for (const [images, cote] of reserves) {
          const r = document.createElement('div');
          r.className = 'reserve-centre';
          r.style.float = r.style.clear = cote === 'gauche' ? 'left' : 'right';
          r.style.width = `${largeur}px`;
          r.style.height = `${hauteur}px`;
          images.push({ el: r, cote, bande });
          if (cote === 'gauche') centres.push({ el, reserve: r, avant });
        }
        hauteurCentre += hauteur;
      });
    corps.style.minHeight = `${hauteurCentre}px`;
    // Les réserves passent devant les images de côté, comme avant l'ajout du milieu et du bas.
    for (const [col, images] of [[a, imagesA], [b, imagesB]] as const) {
      images.sort((x, y) => Number(y.el.className === 'reserve-centre') - Number(x.el.className === 'reserve-centre'));
      images.filter((x) => x.bande === 'haut').forEach((x) => col.appendChild(x.el));
    }
    corps.append(a, b);
    if ([...imagesA, ...imagesB].some((x) => x.bande !== 'haut')) aPlacer.set(corps, { colonnes: [{ col: a, images: imagesA }, { col: b, images: imagesB }], centres, hauteur: 0 });
    // Texte provisoire : tout dans la colonne A ; `equilibrer` répartit.
    aEquilibrer.set(corps, { js, paras, suite, coupes: coupesPossibles(js, bloc.type === 'chant') });
    remplirTexte(a, paras, js, suite);
  }

  parPosition('dessous').forEach((img) => section.appendChild(figure(img, 'figure-dessous')));

  return section;
}

type Cote = 'gauche' | 'droite';

/** Image (ou réserve de place) autour de laquelle passe le texte d'une colonne. */
interface Flottant {
  el: HTMLElement;
  cote: Cote;
  bande: 'haut' | 'milieu' | 'bas';
}
interface Centre {
  el: HTMLElement;
  reserve: HTMLElement;
  /** Blanc au-dessus de l'image, dans la réserve. */
  avant: number;
}
interface ImagesAPlacer {
  colonnes: { col: HTMLElement; images: Flottant[] }[];
  centres: Centre[];
  /** Hauteur du corps trouvée au dernier placement : point de départ du suivant. */
  hauteur: number;
}
/** Blocs qui ont des images au milieu ou en bas : leur place dépend de la hauteur du texte, donc d'une mesure. */
const aPlacer = new WeakMap<HTMLElement, ImagesAPlacer>();

/** Hauteur d'un élément, marges comprises. */
function hauteurTotale(el: HTMLElement): number {
  const s = getComputedStyle(el);
  return el.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom);
}

/**
 * Place les images du milieu et du bas. CSS ne sait faire flotter une image qu'à partir du haut : un bloc flottant
 * de largeur nulle, sans effet sur le texte, la fait descendre à la bonne hauteur. Comme le texte se replie autour de
 * l'image, sa hauteur change un peu : on recommence jusqu'à ce qu'elle soit stable.
 * Retourne la hauteur nécessaire à chaque colonne (texte ou pile d'images).
 */
function placerImages(p: ImagesAPlacer): number[] {
  const haut = p.colonnes.map(({ col, images }) => {
    const tete = images.filter((x) => x.bande === 'haut').map((x) => x.el);
    const reste = Array.from(col.children).filter((e) => !e.classList.contains('cale') && !images.some((x) => x.el === e));
    col.replaceChildren(...tete, ...images.filter((x) => x.bande !== 'haut').map((x) => x.el), ...reste);
    const mesures = new Map(images.map((x) => [x.el, hauteurTotale(x.el)]));
    const pile = (cote: Cote, bande: Flottant['bande']) => images.filter((x) => x.cote === cote && x.bande === bande);
    const somme = (xs: Flottant[]) => xs.reduce((t, x) => t + mesures.get(x.el)!, 0);
    const cotes = (['gauche', 'droite'] as const).map((cote) => {
      // Les images du haut peuvent être côte à côte : leur bas est mesuré, pas additionné.
      const bas = Math.max(0, ...pile(cote, 'haut').map((x) => x.el.offsetTop - col.offsetTop + x.el.offsetHeight + parseFloat(getComputedStyle(x.el).marginBottom)));
      return { cote, bas, milieu: pile(cote, 'milieu'), hMilieu: somme(pile(cote, 'milieu')), fin: pile(cote, 'bas'), hFin: somme(pile(cote, 'bas')) };
    });
    return { col, tete, reste, mesures, cotes, minimum: Math.max(...cotes.map((c) => c.bas + c.hMilieu + c.hFin)) };
  });

  const poser = (h: number): number[] =>
    haut.map(({ col, tete, reste, mesures, cotes, minimum }) => {
      const suite: { y: number; el: HTMLElement }[] = [];
      for (const c of cotes) {
        let y = c.bas;
        const descendre = (cible: number, images: Flottant[]) => {
          if (!images.length) return;
          const cale = document.createElement('div');
          cale.className = `cale cale-${c.cote}`;
          cale.style.height = `${Math.max(0, cible - y)}px`;
          suite.push({ y, el: cale });
          y = Math.max(y, cible);
          for (const x of images) {
            x.el.style.clear = x.el.classList.contains('flottant-plein') ? 'both' : c.cote === 'gauche' ? 'left' : 'right';
            suite.push({ y, el: x.el });
            y += mesures.get(x.el)!;
          }
        };
        descendre((h - c.hMilieu) / 2, c.milieu);
        descendre(h - c.hFin, c.fin);
      }
      // Un flottant ne peut pas commencer plus haut que ceux qui le précèdent dans le document.
      suite.sort((x, y) => x.y - y.y);
      col.replaceChildren(...tete, ...suite.map((x) => x.el), ...reste);
      const dernier = reste[reste.length - 1] as HTMLElement | undefined;
      return Math.max(minimum, dernier ? dernier.offsetTop + dernier.offsetHeight - col.offsetTop : 0);
    });

  let h = p.hauteur;
  let besoins = poser(h);
  for (let i = 0; i < 6; i++) {
    const besoin = Math.max(...besoins);
    if (Math.abs(besoin - h) < 1) break;
    // Le texte peut hésiter entre deux hauteurs : on garde alors la plus grande.
    h = i < 3 ? besoin : Math.max(h, besoin);
    besoins = poser(h);
  }
  p.hauteur = h;
  for (const c of p.centres) c.el.style.top = `${c.reserve.offsetTop + c.avant}px`;
  return besoins;
}

interface TexteAEquilibrer {
  js: Jeton[];
  paras: Paragraphe[];
  suite: boolean;
  coupes: number[];
}
const aEquilibrer = new WeakMap<HTMLElement, TexteAEquilibrer>();

/**
 * Points où le texte peut passer d'une colonne à l'autre. Un chant ne se coupe qu'entre deux strophes ;
 * s'il n'en a qu'une, entre deux lignes. Un texte se coupe entre deux mots.
 */
function coupesPossibles(js: Jeton[], chant: boolean): number[] {
  const tous = Array.from({ length: js.length + 1 }, (_, k) => k);
  if (!chant) return tous;
  const interieur = tous.slice(1, -1);
  const strophes = interieur.filter((k) => js[k].para !== js[k - 1].para);
  if (strophes.length) return strophes;
  const lignes = interieur.filter((k) => js[k].retour);
  return lignes.length ? lignes : tous;
}

/**
 * Équilibre les deux colonnes : première coupure où A est au moins aussi haute que B. Pour un chant, dont les
 * coupures sont espacées, celle d'avant est préférée si elle donne un bloc moins haut.
 */
export function equilibrer(section: HTMLElement) {
  const corps = section.querySelector<HTMLElement>('.corps');
  const images = corps && aPlacer.get(corps);
  if (corps?.classList.contains('colonnes-1') && images) placerImages(images);
  const donnees = corps && aEquilibrer.get(corps);
  if (!corps || !donnees) return;
  const { js, paras, suite, coupes } = donnees;
  const a = corps.querySelector<HTMLElement>('.colonne-a')!;
  const b = corps.querySelector<HTMLElement>('.colonne-b')!;
  const fixesA = Array.from(a.children).filter((e) => e.tagName !== 'P');
  const fixesB = Array.from(b.children).filter((e) => e.tagName !== 'P');

  const essayer = (k: number) => {
    a.replaceChildren(...fixesA);
    b.replaceChildren(...fixesB);
    remplirTexte(a, paras, js.slice(0, k), suite);
    const suiteB = k > 0 && k < js.length && js[k].para === js[k - 1].para;
    remplirTexte(b, paras, js.slice(k), suiteB || (k === 0 && suite));
    if (!images) return { ha: a.offsetHeight, hb: b.offsetHeight };
    const [ha, hb] = placerImages(images);
    return { ha, hb };
  };

  let bas = 0;
  let haut = coupes.length - 1;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    const { ha, hb } = essayer(coupes[milieu]);
    if (ha >= hb) haut = milieu;
    else bas = milieu + 1;
  }
  if (bas === 0 || section.classList.contains('bloc-texte')) return void essayer(coupes[bas]);
  const hauteur = (k: number) => {
    const { ha, hb } = essayer(coupes[k]);
    return Math.max(ha, hb);
  };
  const retenue = hauteur(bas);
  if (hauteur(bas - 1) >= retenue) essayer(coupes[bas]);
}
