// Pagination : les blocs s'écoulent de page en page ; un bloc trop long se coupe entre deux paragraphes,
// jamais au milieu d'un mot. Rien n'est jamais tronqué : ce qui dépasse est signalé.

import type { Livret, ReglagesMiseEnPage } from '../model';
import { LIMITES_AUTO, REGLAGES_PAR_DEFAUT, ordreLecture } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { CONTENU, MM, equilibrer, paragraphes, rendreFragment, type ContexteRendu, type Fragment } from './rendu';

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
}

export interface ResultatPagination {
  pages: PageCalculee[];
  /** Nombre de pages disponibles dans le livret. */
  disponibles: number;
  /** Nombre de pages en trop (0 si tout tient). */
  pagesEnTrop: number;
  tient: boolean;
  reglages: ReglagesMiseEnPage;
}

export const ESPACE_BLOCS_MM = 5;

let hote: HTMLElement | null = null;
function hoteMesure(): HTMLElement {
  if (hote && hote.isConnected) return hote;
  hote = document.createElement('div');
  hote.className = 'hote-mesure page-contenu';
  hote.style.width = `${CONTENU.largeur}px`;
  document.body.appendChild(hote);
  return hote;
}

function mesurer(f: Fragment, ctx: ContexteRendu): FragmentPlace {
  const el = rendreFragment(f, ctx);
  const h = hoteMesure();
  h.appendChild(el);
  equilibrer(el);
  const hauteur = el.offsetHeight;
  h.removeChild(el);
  return { ...f, element: el, hauteur };
}

export function paginer(livret: Livret, biblio: Map<string, ImageBibliotheque>, reglages: ReglagesMiseEnPage, impression = false): ResultatPagination {
  const ctx: ContexteRendu = { reglages, biblio, impression };
  const cles = ordreLecture(livret);
  const ecart = ESPACE_BLOCS_MM * MM * reglages.espacement;
  const pages: PageCalculee[] = [];
  let page: PageCalculee | null = null;
  const nouvellePage = () => {
    const i = pages.length;
    page = { cle: cles[i] ?? `x${i - cles.length + 1}`, fragments: [], hauteurUtilisee: 0, tropPlein: false };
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
    const n = paragraphes(bloc).length;
    let debut = 0;
    // Un bloc sans texte (titre seul, image seule) est un fragment unique.
    for (;;) {
      const marge = p.fragments.length ? ecart : 0;
      const dispo = CONTENU.hauteur - p.hauteurUtilisee - marge;
      const entier = mesurer({ bloc, debut, fin: n, premier: debut === 0, dernier: true }, ctx);
      if (entier.hauteur <= dispo + 0.5) {
        placer(entier);
        break;
      }
      // Plus grand nombre de paragraphes qui tient dans la place restante.
      let meilleur: FragmentPlace | null = null;
      let bas = debut + 1;
      let haut = n - 1;
      while (bas <= haut) {
        const k = (bas + haut) >> 1;
        const essai = mesurer({ bloc, debut, fin: k, premier: debut === 0, dernier: false }, ctx);
        if (essai.hauteur <= dispo + 0.5) {
          meilleur = essai;
          bas = k + 1;
        } else haut = k - 1;
      }
      if (meilleur) {
        placer(meilleur);
        debut = meilleur.fin;
        p = nouvellePage();
        continue;
      }
      if (p.fragments.length) {
        p = nouvellePage();
        continue;
      }
      // Page vide et même un paragraphe ne tient pas : on le place quand même, signalé, sans rien couper.
      const fin = Math.min(n, debut + 1);
      const force = mesurer({ bloc, debut, fin, premier: debut === 0, dernier: fin === n }, ctx);
      placer(force);
      p.tropPlein = true;
      if (fin >= n) break;
      debut = fin;
      p = nouvellePage();
    }
  }

  const disponibles = cles.length;
  const pagesEnTrop = Math.max(0, pages.length - disponibles);
  // Compléter jusqu'au nombre de pages du livret.
  while (pages.length < disponibles) nouvellePage();
  const tient = pagesEnTrop === 0 && !pages.some((x) => x.tropPlein);
  return { pages, disponibles, pagesEnTrop, tient, reglages };
}

/**
 * Mise en page automatique : réduit d'abord les espaces, puis les images, puis le texte,
 * jusqu'à la taille minimale. Ne coupe jamais de texte.
 */
export function miseEnPageAutomatique(livret: Livret, biblio: Map<string, ImageBibliotheque>): ResultatPagination {
  const r: ReglagesMiseEnPage = { ...REGLAGES_PAR_DEFAUT };
  let res = paginer(livret, biblio, r);
  const etapes: [keyof ReglagesMiseEnPage, number, number][] = [
    ['espacement', 0.1, LIMITES_AUTO.espacementMin],
    ['echelleImages', 0.1, LIMITES_AUTO.echelleImagesMin],
    ['taillePolice', 0.5, LIMITES_AUTO.taillePoliceMin],
  ];
  for (const [cle, pas, min] of etapes) {
    while (!res.tient && r[cle] - pas >= min - 1e-9) {
      r[cle] = Math.round((r[cle] - pas) * 100) / 100;
      res = paginer(livret, biblio, { ...r });
    }
    if (res.tient) break;
  }
  return res;
}
