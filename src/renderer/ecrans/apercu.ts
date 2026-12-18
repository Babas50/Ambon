// Aperçu avant impression : le livret tel qu'il sera imprimé, en lecture seule.
// Trois vues : livret plié (doubles pages), feuilles à imprimer (imposition du PDF d'impression), mail (ordre de lecture).
// Les pages sont construites comme pour l'export (pagination en mode impression) : ce qu'on voit est ce qui sort.
// Ligne de pli et contour des marges : à l'écran seulement, absents du DOM d'impression.

import type { Livret } from '../model';
import { libellePage, ordreLecture } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { paginer, type ResultatPagination } from '../layout/pagination';
import { construireToutesLesPages } from '../layout/pages';
import { MM, PAGE } from '../layout/rendu';
import { imposer } from '../export/imposition';
import { h } from '../ui';

export type VueApercu = 'livret' | 'feuilles' | 'mail';
export type ZoomApercu = 'ajuster' | number;

const LARGEUR_PAGE = PAGE.largeurMm * MM;
const HAUTEUR_PAGE = PAGE.hauteurMm * MM;
const ECART = 28;

function nomPage(cle: string, livret: Livret): string {
  if (cle.startsWith('x')) return `Page en trop ${cle.slice(1)}`;
  if (cle === 'p1') return 'Page 1 (couverture)';
  if (cle === `p${livret.pages}`) return `${libellePage(cle)} (dos)`;
  return libellePage(cle);
}

/** Une page à l'échelle, clonée pour pouvoir figurer dans plusieurs vues. */
function pageEchelle(source: HTMLElement | undefined, echelle: number, enTrop = false): HTMLElement {
  const cadre = h('div', { class: `ap-page${enTrop ? ' ap-en-trop' : ''}${source ? '' : ' ap-blanche'}`, style: `width:${LARGEUR_PAGE * echelle}px;height:${HAUTEUR_PAGE * echelle}px` });
  if (source) {
    const p = source.cloneNode(true) as HTMLElement;
    p.style.transform = `scale(${echelle})`;
    p.style.transformOrigin = '0 0';
    cadre.appendChild(p);
    if (enTrop) cadre.appendChild(h('div', { class: 'ap-barre' }, 'Ne sera pas imprimée'));
  }
  return cadre;
}

function planche(gauche: HTMLElement, droite: HTMLElement, legende: string, pli: boolean): HTMLElement {
  return h('figure', { class: 'ap-planche' }, h('div', { class: `ap-double${pli ? ' ap-pli' : ''}` }, gauche, droite), h('figcaption', {}, legende));
}

export interface OptionsApercu {
  vue: VueApercu;
  zoom: ZoomApercu;
  /** Largeur disponible pour « Ajuster à la fenêtre ». */
  largeurDispo: number;
}

/** Échelle effective pour la vue (deux pages côte à côte, sauf en vue mail). */
export function echelleApercu(o: OptionsApercu): number {
  if (o.zoom !== 'ajuster') return o.zoom;
  const largeur = o.vue === 'mail' ? LARGEUR_PAGE : 2 * LARGEUR_PAGE;
  return Math.max(0.25, Math.min(1, (o.largeurDispo - 2 * ECART) / largeur));
}

export function construireApercu(livret: Livret, biblio: Map<string, ImageBibliotheque>, o: OptionsApercu): { contenu: HTMLElement; resultat: ResultatPagination } {
  const res = paginer(livret, biblio, livret.reglages, true);
  const pages = construireToutesLesPages(res, livret, biblio);
  const e = echelleApercu(o);
  const cles = ordreLecture(livret);
  const enTrop = res.pages.filter((p) => p.cle.startsWith('x')).map((p) => p.cle);
  const vide = () => pageEchelle(undefined, e);
  const pg = (cle: string) => pageEchelle(pages.get(cle), e, cle.startsWith('x'));
  const contenu = h('div', { class: `ap-vue ap-vue-${o.vue}` });

  if (o.vue === 'livret') {
    // Page 1 seule à droite, puis doubles pages, dernière page seule à gauche : le livret plié qu'on feuillette.
    contenu.appendChild(planche(vide(), pg(cles[0]), nomPage(cles[0], livret), false));
    for (let i = 1; i < cles.length; i += 2) {
      const g = cles[i];
      const d = cles[i + 1];
      if (d) contenu.appendChild(planche(pg(g), pg(d), `${nomPage(g, livret)} et ${nomPage(d, livret).toLowerCase()}`, true));
      else contenu.appendChild(planche(pg(g), vide(), nomPage(g, livret), false));
    }
  } else if (o.vue === 'feuilles') {
    for (const f of imposer(livret.pages, livret.encart)) {
      const nom = (c: string) => (c.startsWith('e') ? `encart ${c.slice(1)}` : c.slice(1));
      const legende = `Feuille ${f.feuille}, ${f.face} : pages ${nom(f.gauche)} et ${nom(f.droite)}`;
      contenu.appendChild(planche(pg(f.gauche), pg(f.droite), legende, true));
    }
    contenu.appendChild(h('p', { class: 'ap-consigne' }, 'Impression recto verso sur A4 paysage, retournement sur le bord court, puis pliage au milieu.'));
  } else {
    const grille = h('div', { class: 'ap-grille' });
    cles.forEach((c) => grille.appendChild(h('figure', { class: 'ap-planche' }, pg(c), h('figcaption', {}, nomPage(c, livret)))));
    contenu.appendChild(grille);
  }

  if (enTrop.length) {
    const grille = h('div', { class: 'ap-grille' });
    enTrop.forEach((c) => grille.appendChild(h('figure', { class: 'ap-planche' }, pg(c), h('figcaption', {}, nomPage(c, livret)))));
    contenu.append(h('h3', { class: 'ap-titre-trop' }, `Contenu en trop : ${enTrop.length} page${enTrop.length > 1 ? 's' : ''}, non imprimée${enTrop.length > 1 ? 's' : ''}`), grille);
  }
  return { contenu, resultat: res };
}

/** Résumé pour l'en-tête de l'aperçu : pages, feuilles A4 par exemplaire. */
export function resumeApercu(livret: Livret): string {
  const feuilles = livret.pages / 4 + (livret.encart ? 1 : 0);
  return `${livret.pages} pages${livret.encart ? ' + encart' : ''}, ${feuilles} feuille${feuilles > 1 ? 's' : ''} A4 par exemplaire`;
}
