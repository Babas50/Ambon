// Rendu d'un fragment de bloc en DOM : 1 ou 2 colonnes, images aimantées, filigrane.
// Le même DOM sert à l'écran, à la mesure, au PDF et au PNG : ce qu'on voit est ce qui s'imprime.

import type { Bloc, ImageDansBloc, Paragraphe, ReglagesMiseEnPage, Segment, StyleTexte } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { urlImage } from '../library/images';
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
const RETRAIT_MM = 5;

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
  /** Mode export : pas de poignées ni de marques d'édition. */
  impression?: boolean;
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

/** Applique le style d'un segment à un élément. Partagé par le livret et les cartes d'édition. */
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
  if (info) el.src = urlImage(info);
  el.style.width = `${largeur}px`;
  el.style.height = `${hauteur}px`;
  el.style.opacity = String(img.opacite);
  return el;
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
  const parPosition = (p: ImageDansBloc['position']) =>
    bloc.images.filter((i) => i.position === p && (p === 'dessous' ? f.dernier : f.premier));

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

  const figure = (img: ImageDansBloc, classe: string) => {
    const d = dimensionsImage(img, ctx.biblio, CONTENU.largeur, reglages.echelleImages);
    const fig = document.createElement('div');
    fig.className = classe;
    fig.appendChild(elementImage(img, ctx, d.largeur, d.hauteur));
    return fig;
  };
  parPosition('dessus').forEach((img) => section.appendChild(figure(img, 'figure-dessus')));

  const corps = document.createElement('div');
  corps.className = `corps colonnes-${colonnes}`;
  section.appendChild(corps);

  const largeurColonne = colonnes === 2 ? (CONTENU.largeur - GOUTTIERE) / 2 : CONTENU.largeur;
  const flottante = (img: ImageDansBloc, cote: 'gauche' | 'droite') => {
    const d = dimensionsImage(img, ctx.biblio, largeurColonne, reglages.echelleImages);
    const l = Math.min(d.largeur, largeurColonne * 0.9);
    const el = elementImage(img, ctx, l, l / (d.info?.ratio ?? 1));
    el.classList.add(`flottant-${cote}`);
    return el;
  };

  const js = jetons(paras, f.debut, f.fin);
  // Le premier paragraphe reprend au milieu (coupure entre deux lignes).
  const suite = f.debut.mot > 0;

  if (colonnes === 1) {
    const col = document.createElement('div');
    col.className = 'colonne';
    parPosition('gauche').forEach((i) => col.appendChild(flottante(i, 'gauche')));
    parPosition('droite').forEach((i) => col.appendChild(flottante(i, 'droite')));
    // Une image « centre » en une colonne se comporte comme « au-dessus ».
    parPosition('centre').forEach((i) => section.insertBefore(figure(i, 'figure-dessus'), corps));
    if (bloc.type === 'titre' && f.premier) {
      const h = document.createElement('h1');
      h.className = 'titre-livret';
      h.textContent = bloc.titre;
      col.appendChild(h);
      if (bloc.sousTitre) {
        const s = document.createElement('div');
        s.className = 'sous-titre';
        s.textContent = bloc.sousTitre;
        col.appendChild(s);
      }
    }
    remplirTexte(col, paras, js, suite);
    corps.appendChild(col);
  } else {
    const a = document.createElement('div');
    a.className = 'colonne colonne-a';
    const b = document.createElement('div');
    b.className = 'colonne colonne-b';
    const flottantsA = parPosition('gauche').map((i) => flottante(i, 'gauche'));
    const flottantsB = parPosition('droite').map((i) => flottante(i, 'droite'));
    const centres = parPosition('centre');
    let hauteurCentre = 0;
    centres.forEach((img) => {
      const d = dimensionsImage(img, ctx.biblio, CONTENU.largeur, reglages.echelleImages);
      const l = Math.min(d.largeur, CONTENU.largeur * 0.7);
      const h = l / (d.info?.ratio ?? 1);
      const el = elementImage(img, ctx, l, h);
      el.classList.add('image-centre');
      el.style.top = `${hauteurCentre}px`;
      corps.appendChild(el);
      // Réserves de place symétriques dans les deux colonnes.
      const reserve = (l - GOUTTIERE) / 2 + RETRAIT_IMAGE;
      for (const [col, cote] of [[a, 'right'], [b, 'left']] as const) {
        const r = document.createElement('div');
        r.className = 'reserve-centre';
        r.style.float = cote;
        r.style.clear = cote;
        r.style.width = `${reserve}px`;
        r.style.height = `${h + RETRAIT_IMAGE}px`;
        col.appendChild(r);
      }
      hauteurCentre += h + RETRAIT_IMAGE;
    });
    corps.style.minHeight = `${hauteurCentre}px`;
    corps.dataset.reservesA = String(a.childElementCount);
    corps.dataset.reservesB = String(b.childElementCount);
    flottantsA.forEach((el) => a.appendChild(el));
    flottantsB.forEach((el) => b.appendChild(el));
    corps.append(a, b);
    // Texte provisoire : tout dans la colonne A ; `equilibrer` répartit.
    aEquilibrer.set(corps, { js, paras, suite, coupes: coupesPossibles(js, bloc.type === 'chant') });
    remplirTexte(a, paras, js, suite);
  }

  parPosition('dessous').forEach((img) => section.appendChild(figure(img, 'figure-dessous')));

  if (f.dernier && bloc.type === 'chant') {
    const m = document.createElement('div');
    m.className = 'mention-chant';
    const morceaux = [bloc.auteurs?.trim(), bloc.cote?.trim() ? `cote ${bloc.cote.trim()}` : ''].filter(Boolean);
    if (morceaux.length) m.textContent = morceaux.join(' · ');
    else {
      m.textContent = ctx.impression ? '' : '[Auteurs et cote à renseigner]';
      m.classList.add('manquant');
    }
    section.appendChild(m);
  }
  return section;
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
  const corps = section.querySelector<HTMLElement>('.corps.colonnes-2');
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
    return { ha: a.offsetHeight, hb: b.offsetHeight };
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
