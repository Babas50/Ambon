// Construction des pages A5 à partir d'une pagination.

import { libellePage } from '../model';
import type { PageCalculee, ResultatPagination } from './pagination';
import { CONTENU } from './rendu';

export function construirePage(page: PageCalculee, numero: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'page';
  el.dataset.cle = page.cle;
  if (page.cle.startsWith('x')) el.classList.add('page-en-trop');
  if (page.tropPlein) el.classList.add('page-trop-pleine');
  const contenu = document.createElement('div');
  contenu.className = 'page-contenu';
  page.fragments.forEach((f) => contenu.appendChild(f.element));
  el.appendChild(contenu);
  const pied = document.createElement('div');
  pied.className = 'pied-page';
  // Pas de numéro sur la couverture (page 1) ni sur l'encart.
  if (numero > 1) {
    const num = document.createElement('span');
    num.className = 'numero';
    num.textContent = String(numero);
    pied.appendChild(num);
  }
  el.appendChild(pied);
  return el;
}

export function remplissage(page: PageCalculee): number {
  return page.hauteurUtilisee / CONTENU.hauteur;
}

export function construireToutesLesPages(res: ResultatPagination): Map<string, HTMLElement> {
  const map = new Map<string, HTMLElement>();
  // La numérotation suit l'ordre de lecture du livret (encart compris, sans numéro).
  let numero = 0;
  res.pages.forEach((p) => {
    if (!p.cle.startsWith('e')) numero++;
    const el = construirePage(p, p.cle.startsWith('e') ? 0 : numero);
    el.setAttribute('aria-label', p.cle.startsWith('x') ? `Page en trop ${p.cle.slice(1)}` : libellePage(p.cle));
    map.set(p.cle, el);
  });
  return map;
}
