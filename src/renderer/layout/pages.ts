// Construction des pages A5 à partir d'une pagination.

import type { Livret } from '../model';
import { libellePage } from '../model';
import type { ImageBibliotheque } from '../library/images';
import type { PageCalculee, ResultatPagination } from './pagination';
import { CONTENU } from './rendu';

export function creditsImages(livret: Livret, biblio: Map<string, ImageBibliotheque>): string[] {
  const vus = new Set<string>();
  const credits: string[] = [];
  for (const b of livret.blocs)
    for (const i of b.images) {
      const info = biblio.get(i.imageId);
      if (info?.creditObligatoire && !vus.has(info.id)) {
        vus.add(info.id);
        credits.push(`${info.titre} : ${info.auteur}, ${info.licence}`);
      }
    }
  return credits;
}

/** Mentions des textes (ex. « Textes liturgiques © AELF, Paris ») : sources des blocs de texte qui portent un ©. */
export function mentionsTextes(livret: Livret): string[] {
  const mentions: string[] = [];
  for (const b of livret.blocs) {
    const s = b.source.trim();
    if (b.type === 'texte' && s.includes('©') && !mentions.includes(s)) mentions.push(s);
  }
  return mentions;
}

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

export function construireToutesLesPages(res: ResultatPagination, livret: Livret, biblio: Map<string, ImageBibliotheque>): Map<string, HTMLElement> {
  const credits = creditsImages(livret, biblio);
  const mentions = mentionsTextes(livret);
  const map = new Map<string, HTMLElement>();
  // La numérotation suit l'ordre de lecture du livret (encart compris, sans numéro).
  let numero = 0;
  res.pages.forEach((p) => {
    if (!p.cle.startsWith('e')) numero++;
    const el = construirePage(p, p.cle.startsWith('e') ? 0 : numero);
    el.setAttribute('aria-label', p.cle.startsWith('x') ? `Page en trop ${p.cle.slice(1)}` : libellePage(p.cle));
    map.set(p.cle, el);
  });
  // Crédits toujours sur la dernière page du livret (page 4 de couverture).
  const derniere = map.get(`p${livret.pages}`);
  if (derniere && (credits.length || mentions.length)) {
    const c = document.createElement('div');
    c.className = 'credits';
    c.textContent = [mentions.length ? `${mentions.join(' ; ')}.` : '', credits.length ? `Crédits images. ${credits.join(' ; ')}` : ''].filter(Boolean).join(' ');
    derniere.querySelector('.pied-page')!.appendChild(c);
  }
  return map;
}
