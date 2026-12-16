// Préparation des sorties : PDF d'impression imposé, PDF léger (ordre de lecture), PNG (une image par page).
// Le DOM d'impression est construit à partir des mêmes pages que l'aperçu.

import type { Livret } from '../model';
import { ordreLecture } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { paginer } from '../layout/pagination';
import { construireToutesLesPages } from '../layout/pages';
import { imposer } from './imposition';

export type TypeSortie = 'pdf-impression' | 'pdf-leger' | 'png';

export interface AlerteExport {
  niveau: 'bloquant' | 'avertissement';
  message: string;
}

/** Contrôles avant export : droits en attente, mentions de chants manquantes, débordement. */
export function controlerAvantExport(livret: Livret, biblio: Map<string, ImageBibliotheque>): AlerteExport[] {
  const alertes: AlerteExport[] = [];
  for (const b of livret.blocs) {
    if (b.type !== 'titre' && b.droits === 'attente')
      alertes.push({ niveau: 'avertissement', message: `« ${b.titre} » : droits en attente.` });
    if (b.type === 'chant' && (!b.auteurs?.trim() || !b.cote?.trim()))
      alertes.push({ niveau: 'avertissement', message: `« ${b.titre} » : auteurs ou cote manquants.` });
    for (const i of b.images) {
      const info = biblio.get(i.imageId);
      if (!info) alertes.push({ niveau: 'avertissement', message: `« ${b.titre} » : image introuvable dans la bibliothèque.` });
      else if (info.statutDroits === 'attente')
        alertes.push({ niveau: 'avertissement', message: `Image « ${info.titre} » : droits en attente.` });
    }
  }
  const res = paginer(livret, biblio, livret.reglages, true);
  if (!res.tient)
    alertes.push({ niveau: 'bloquant', message: `Le contenu dépasse les ${res.disponibles} pages du livret.` });
  return alertes;
}

function styleTaillePage(css: string) {
  let s = document.getElementById('style-page-impression') as HTMLStyleElement | null;
  if (!s) {
    s = document.createElement('style');
    s.id = 'style-page-impression';
    document.head.appendChild(s);
  }
  s.textContent = css;
}

/**
 * Construit le DOM d'impression dans #impression et bascule le document en mode impression.
 * Retourne la fonction qui rétablit l'écran normal.
 */
export function preparerImpression(livret: Livret, biblio: Map<string, ImageBibliotheque>, type: TypeSortie): () => void {
  const res = paginer(livret, biblio, livret.reglages, true);
  const pages = construireToutesLesPages(res, livret, biblio);
  const racine = document.getElementById('impression')!;
  racine.replaceChildren();
  racine.dataset.type = type;

  if (type === 'pdf-impression') {
    styleTaillePage('@page { size: 297mm 210mm; margin: 0; }');
    for (const face of imposer(livret.pages, livret.encart)) {
      const feuille = document.createElement('div');
      feuille.className = 'feuille-a4';
      feuille.dataset.face = `${face.feuille}-${face.face}`;
      const g = pages.get(face.gauche)!;
      const d = pages.get(face.droite)!;
      feuille.append(g.cloneNode(true), d.cloneNode(true));
      racine.appendChild(feuille);
    }
  } else {
    styleTaillePage('@page { size: 148mm 210mm; margin: 0; }');
    for (const cle of ordreLecture(livret)) {
      const p = pages.get(cle)!;
      if (type === 'pdf-leger') alleger(p);
      racine.appendChild(p);
    }
  }
  document.body.classList.add('mode-impression');
  return () => {
    document.body.classList.remove('mode-impression');
    racine.replaceChildren();
    styleTaillePage('');
  };
}

/**
 * PDF léger : les images matricielles sont réduites à 150 points par pouce et recompressées en JPEG.
 * Les images vectorielles (SVG) restent telles quelles : elles sont déjà légères.
 */
function alleger(page: HTMLElement) {
  page.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    if (/\.svg($|\?)/i.test(img.src)) return;
    img.dataset.alleger = '1';
  });
}

export async function appliquerAllegement(racine: HTMLElement) {
  const imgs = Array.from(racine.querySelectorAll<HTMLImageElement>('img[data-alleger]'));
  await Promise.all(
    imgs.map(async (img) => {
      await img.decode().catch(() => undefined);
      const largeurMm = img.getBoundingClientRect().width / (96 / 25.4);
      const cible = Math.max(1, Math.round((largeurMm / 25.4) * 150));
      if (img.naturalWidth <= cible) return;
      const c = document.createElement('canvas');
      c.width = cible;
      c.height = Math.round((cible * img.naturalHeight) / img.naturalWidth);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      img.src = c.toDataURL('image/jpeg', 0.72);
      await img.decode().catch(() => undefined);
    }),
  );
}

export async function attendreImagesEtPolices(racine: HTMLElement) {
  await document.fonts.ready;
  await Promise.all(Array.from(racine.querySelectorAll('img')).map((i) => i.decode().catch(() => undefined)));
}
