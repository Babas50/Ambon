// Pagination : les blocs s'écoulent de page en page. Rien n'est jamais tronqué : ce qui dépasse est signalé.
// Règles de coupure (décisions du 18/12/2026, docs/APERCU-IMPRESSION.md) :
// - chant : strophes entières, au moins deux strophes de chaque côté quand le chant en compte quatre ou plus,
//   refrain rappelé (« R/ » et première ligne) en tête de la suite ;
// - texte en une colonne : coupure possible entre deux lignes d'un paragraphe, avec au moins 2 lignes
//   de chaque côté (ni veuve ni orpheline) ; en deux colonnes, coupure entre paragraphes ;
// - un bloc réglé sur « Commencer sur la page suivante » ouvre toujours une page ;
// - un titre n'est jamais seul en bas de page ;
// - un chant coupé entre deux pages qui ne se font pas face est signalé (il faut tourner la page).

import type { Livret, Paragraphe, ReglagesMiseEnPage } from '../model';
import { LIMITES_AUTO, PAS_AUTO, REGLAGES_PAR_DEFAUT, faceALaSuivante, ordreLecture } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { CONTENU, DEBUT, MM, equilibrer, nombreMots, rendreFragment, type ContexteRendu, type Fragment, type Position } from './rendu';
import { paragraphes } from '../texte/riche';

export interface FragmentPlace extends Fragment {
  element: HTMLElement;
  hauteur: number;
}

export interface PageCalculee {
  /** Clé de page (p1, p2, e1...) ou « x1 », « x2 » pour les pages en trop. */
  cle: string;
  fragments: FragmentPlace[];
  hauteurUtilisee: number;
  /** Un paragraphe seul est plus haut que la page. */
  tropPlein: boolean;
  /** Chants coupés en bas de cette page alors qu'il faut tourner la page pour lire la suite. */
  tourner: string[];
  /** Le bloc suivant est réglé sur « Commencer sur la page suivante » : le blanc en bas est voulu. */
  blancVoulu?: boolean;
}

export interface ResultatPagination {
  pages: PageCalculee[];
  /** Nombre de pages disponibles dans le livret. */
  disponibles: number;
  /** Nombre de pages en trop (0 si tout tient). */
  pagesEnTrop: number;
  /** Nombre de pages qui portent du contenu (en trop comprises). */
  pagesOccupees: number;
  tient: boolean;
  reglages: ReglagesMiseEnPage;
}

export const ESPACE_BLOCS_MM = 5;
/** Remplissage harmonieux : l'espace entre blocs ne dépasse pas 150 % de l'espace normal. */
export const ESPACE_REMPLI_MAX = 1.5;
const LIGNES_MIN = 2;
const TOLERANCE = 0.5;

let hote: HTMLElement | null = null;
function hoteMesure(): HTMLElement {
  if (hote && hote.isConnected) return hote;
  hote = document.createElement('div');
  hote.className = 'hote-mesure page-contenu';
  hote.style.width = `${CONTENU.largeur}px`;
  document.body.appendChild(hote);
  return hote;
}

/** Rend un fragment hors écran ; `examiner` peut lire le DOM tant qu'il est attaché. */
function mesurer(f: Fragment, ctx: ContexteRendu, examiner?: (el: HTMLElement) => void): FragmentPlace {
  const el = rendreFragment(f, ctx);
  const h = hoteMesure();
  h.appendChild(el);
  equilibrer(el);
  const hauteur = el.offsetHeight;
  examiner?.(el);
  h.removeChild(el);
  return { ...f, element: el, hauteur };
}

function lignes(p: HTMLElement | null | undefined): number {
  if (!p) return 0;
  const style = getComputedStyle(p);
  const lh = parseFloat(style.lineHeight);
  if (!(lh > 0)) return 0;
  // Une image au milieu de la colonne fait un trou dans le paragraphe : ses lignes sont comptées une par une.
  if (!p.querySelector('[style*="font-size"]') && !p.parentElement!.querySelector('.flottant-plein')) return Math.round((p.offsetHeight - parseFloat(style.paddingTop)) / lh);
  // Tailles mélangées : les lignes n'ont pas toutes la même hauteur, on les compte une par une.
  const texte = document.createRange();
  texte.selectNodeContents(p);
  let n = 0;
  let bas = -Infinity;
  for (const r of Array.from(texte.getClientRects()).sort((x, y) => x.bottom - y.bottom)) {
    if ((r.top + r.bottom) / 2 > bas) {
      n++;
      bas = r.bottom;
    }
  }
  return n;
}

/** Lignes du dernier (ou du premier) paragraphe d'un fragment en une colonne. */
function lignesPara(f: Fragment, ctx: ContexteRendu, quel: 'premier' | 'dernier'): number {
  let n = 0;
  mesurer(f, ctx, (el) => {
    const ps = el.querySelectorAll<HTMLElement>('.corps p');
    n = lignes(quel === 'premier' ? ps[0] : ps[ps.length - 1]);
  });
  return n;
}

const estDebut = (p: Position) => p.para === 0 && p.mot === 0;

interface ContexteCoupe {
  ctx: ContexteRendu;
  paras: Paragraphe[];
  /** Respecter la règle des deux strophes (relâchée sur une page vide). */
  strict: boolean;
}

/**
 * Plus grand morceau du bloc, à partir de `debut`, qui tient dans `dispo` en respectant les règles de coupure.
 * Retourne null si rien ne peut être placé ici.
 */
function chercherCoupe(f0: Omit<Fragment, 'fin' | 'dernier' | 'premier'>, dispo: number, c: ContexteCoupe): FragmentPlace | null {
  const { bloc, debut } = f0;
  const { ctx, paras } = c;
  const n = paras.length;
  const frag = (fin: Position): Fragment => ({ bloc, debut, fin, premier: estDebut(debut), dernier: false });
  const tient = (x: FragmentPlace) => x.hauteur <= dispo + TOLERANCE;

  // 1. Coupure entre deux paragraphes (strophes entières pour un chant).
  let bas = debut.para + 1;
  let haut = n - 1;
  if (bloc.type === 'chant' && c.strict && n >= 4) {
    bas = Math.max(bas, debut.para + 2);
    haut = Math.min(haut, n - 2);
  } else if (bloc.type === 'chant' && c.strict) haut = bas - 1; // moins de 4 strophes : le chant ne se coupe pas
  let meilleur: FragmentPlace | null = null;
  while (bas <= haut) {
    const k = (bas + haut) >> 1;
    const essai = mesurer(frag({ para: k, mot: 0 }), ctx);
    if (tient(essai)) {
      meilleur = essai;
      bas = k + 1;
    } else haut = k - 1;
  }

  // 2. Texte en une colonne : coupure entre deux lignes du paragraphe suivant, sans veuve ni orpheline.
  if (bloc.type !== 'texte' || bloc.colonnes !== 1) return meilleur;
  const kp = meilleur ? meilleur.fin.para : debut.para;
  if (kp >= n) return meilleur;
  const total = nombreMots(paras[kp]);
  const depart = kp === debut.para ? debut.mot : 0;
  let bm = depart + 1;
  let hm = total - 1;
  let m = -1;
  let fragMilieu: FragmentPlace | null = null;
  while (bm <= hm) {
    const k = (bm + hm) >> 1;
    const essai = mesurer(frag({ para: kp, mot: k }), ctx);
    if (tient(essai)) {
      m = k;
      fragMilieu = essai;
      bm = k + 1;
    } else hm = k - 1;
  }
  if (m < 0 || !fragMilieu) return meilleur;
  const avant = lignesPara(frag({ para: kp, mot: m }), ctx, 'dernier');
  const apres = lignesPara({ bloc, debut: { para: kp, mot: m }, fin: { para: kp + 1, mot: 0 }, premier: false, dernier: false }, ctx, 'premier');
  if (apres < LIGNES_MIN) {
    // Laisser au moins deux lignes pour la page suivante : on recule d'autant de lignes.
    const cible = avant - (LIGNES_MIN - apres);
    if (cible < LIGNES_MIN) return meilleur;
    let b2 = depart + 1;
    let h2 = m - 1;
    let m2 = -1;
    while (b2 <= h2) {
      const k = (b2 + h2) >> 1;
      if (lignesPara(frag({ para: kp, mot: k }), ctx, 'dernier') <= cible) {
        m2 = k;
        b2 = k + 1;
      } else h2 = k - 1;
    }
    if (m2 < 0) return meilleur;
    return mesurer(frag({ para: kp, mot: m2 }), ctx);
  }
  if (avant < LIGNES_MIN) return meilleur;
  return fragMilieu;
}

export function paginer(livret: Livret, biblio: Map<string, ImageBibliotheque>, reglages: ReglagesMiseEnPage): ResultatPagination {
  const ctx: ContexteRendu = { reglages, biblio };
  const cles = ordreLecture(livret);
  const ecart = ESPACE_BLOCS_MM * MM * reglages.espacement;
  const pages: PageCalculee[] = [];
  let page: PageCalculee | null = null;
  const nouvellePage = () => {
    const i = pages.length;
    page = { cle: cles[i] ?? `x${i - cles.length + 1}`, fragments: [], hauteurUtilisee: 0, tropPlein: false, tourner: [] };
    pages.push(page);
    return page;
  };
  let p = nouvellePage();

  const placer = (fp: FragmentPlace) => {
    const marge = p.fragments.length ? ecart : 0;
    fp.element.style.marginTop = `${marge}px`;
    p.fragments.push(fp);
    p.hauteurUtilisee += marge + fp.hauteur;
  };

  for (const bloc of livret.blocs) {
    const paras = paragraphes(bloc);
    const n = paras.length;
    const finBloc: Position = { para: n, mot: 0 };
    let debut: Position = DEBUT;
    if (bloc.pageSuivante && p.fragments.length) {
      p.blancVoulu = true;
      p = nouvellePage();
    }
    // Un bloc sans texte (titre seul, image seule) est un fragment unique.
    for (;;) {
      const marge = p.fragments.length ? ecart : 0;
      const dispo = CONTENU.hauteur - p.hauteurUtilisee - marge;
      const entier = mesurer({ bloc, debut, fin: finBloc, premier: estDebut(debut), dernier: true }, ctx);
      if (entier.hauteur <= dispo + TOLERANCE) {
        placer(entier);
        break;
      }
      const vide = p.fragments.length === 0;
      const morceau = chercherCoupe({ bloc, debut }, dispo, { ctx, paras, strict: true }) ?? (vide ? chercherCoupe({ bloc, debut }, dispo, { ctx, paras, strict: false }) : null);
      if (morceau) {
        placer(morceau);
        debut = morceau.fin;
        if (bloc.type === 'chant' && pages.length < cles.length && !faceALaSuivante(pages.length - 1, cles.length)) p.tourner.push(bloc.titre || 'Chant');
        p = nouvellePage();
        continue;
      }
      if (!vide) {
        p = nouvellePage();
        continue;
      }
      // Page vide et même un paragraphe ne tient pas : on le place quand même, signalé, sans rien couper.
      const fin: Position = { para: Math.min(n, debut.para + 1), mot: 0 };
      const force = mesurer({ bloc, debut, fin, premier: estDebut(debut), dernier: fin.para >= n }, ctx);
      placer(force);
      p.tropPlein = true;
      if (fin.para >= n) break;
      debut = fin;
      p = nouvellePage();
    }
  }

  const pagesOccupees = pages.filter((x) => x.fragments.length).length;
  const disponibles = cles.length;
  const pagesEnTrop = Math.max(0, pages.length - disponibles);
  // Compléter jusqu'au nombre de pages du livret.
  while (pages.length < disponibles) nouvellePage();
  if (livret.remplirPages) remplirPages(pages, ecart);
  const tient = pagesEnTrop === 0 && !pages.some((x) => x.tropPlein);
  return { pages, disponibles, pagesEnTrop, pagesOccupees, tient, reglages };
}

/**
 * Remplissage harmonieux (choix F) : la place restante d'une page est répartie entre ses blocs,
 * sans dépasser 150 % de l'espace normal. La dernière page de contenu garde son blanc en bas.
 */
function remplirPages(pages: PageCalculee[], ecart: number) {
  const derniere = pages.reduce((d, x, i) => (x.fragments.length ? i : d), -1);
  const ecartMax = ESPACE_BLOCS_MM * MM * ESPACE_REMPLI_MAX;
  pages.forEach((page, i) => {
    if (i >= derniere || page.fragments.length < 2) return;
    const espaces = page.fragments.length - 1;
    const reste = CONTENU.hauteur - page.hauteurUtilisee;
    const ajout = Math.max(0, Math.min(reste / espaces, ecartMax - ecart));
    if (ajout < 0.5) return;
    page.fragments.slice(1).forEach((f) => (f.element.style.marginTop = `${ecart + ajout}px`));
    page.hauteurUtilisee += ajout * espaces;
  });
}

/** Hauteur totale consommée : pages pleines (blancs de coupure compris) plus la hauteur utilisée de la dernière page de contenu. */
export function encombrement(res: ResultatPagination): number {
  let derniere = -1;
  res.pages.forEach((p, i) => p.fragments.length && (derniere = i));
  if (derniere < 0) return 0;
  return derniere * CONTENU.hauteur + res.pages[derniere].hauteurUtilisee;
}

/** Valeurs d'un réglage, de la plus confortable à la plus serrée, sur la grille du pas. */
function grille(depart: number, min: number, pas: number): number[] {
  const v: number[] = [];
  for (let x = depart; x >= min - 1e-9; x -= pas) v.push(Math.round(x * 100) / 100);
  return v;
}

/**
 * Mise en page automatique : réduit d'abord les espaces, puis les images, puis le texte, jusqu'aux limites.
 * Pour chaque réglage, recherche par dichotomie de la valeur la plus confortable qui tient. Ne coupe jamais de texte.
 */
export function miseEnPageAutomatique(livret: Livret, biblio: Map<string, ImageBibliotheque>): ResultatPagination {
  const r: ReglagesMiseEnPage = { ...REGLAGES_PAR_DEFAUT };
  let res = paginer(livret, biblio, r);
  if (res.tient) return res;
  const etapes: [keyof ReglagesMiseEnPage, number][] = [
    ['espacement', LIMITES_AUTO.espacementMin],
    ['echelleImages', LIMITES_AUTO.echelleImagesMin],
    ['taillePolice', LIMITES_AUTO.taillePoliceMin],
  ];
  for (const [cle, min] of etapes) {
    const valeurs = grille(r[cle], min, PAS_AUTO[cle]);
    const auMin = paginer(livret, biblio, { ...r, [cle]: valeurs[valeurs.length - 1] });
    if (!auMin.tient) {
      r[cle] = valeurs[valeurs.length - 1];
      res = auMin;
      continue;
    }
    // valeurs[haut] tient, valeurs[0] ne tient pas : plus petit indice qui tient.
    let bas = 1;
    let haut = valeurs.length - 1;
    let trouve = auMin;
    while (bas < haut) {
      const k = (bas + haut) >> 1;
      const essai = paginer(livret, biblio, { ...r, [cle]: valeurs[k] });
      if (essai.tient) {
        haut = k;
        trouve = essai;
      } else bas = k + 1;
    }
    if (trouve.reglages[cle] !== valeurs[haut]) trouve = paginer(livret, biblio, { ...r, [cle]: valeurs[haut] });
    return trouve;
  }
  return res;
}
