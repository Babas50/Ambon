// Suggestions pour gagner de la place (« Chercher de la place »). Chaque piste est essayée sur une copie du livret,
// repaginée, et gardée si elle fait gagner de la place. Rien n'est appliqué sans clic (docs/APERCU-IMPRESSION.md).
// L'ordre des blocs n'est jamais remis en cause.

import type { Livret } from '../model';
import type { ImageBibliotheque } from '../library/images';
import { encombrement, paginer, type ResultatPagination } from './pagination';
import { CONTENU, MM } from './rendu';

export interface Suggestion {
  libelle: string;
  /** Gain en millimètres de hauteur de page. */
  gainMm: number;
  /** Avec cette piste, le contenu tient dans les pages du livret. */
  suffit: boolean;
  appliquer: (l: Livret) => void;
}

/** Page (autre que la dernière page de contenu) dont plus de 25 % de la hauteur reste vide sans que ce soit voulu. */
export function videImportant(res: ResultatPagination): boolean {
  const derniere = res.pages.reduce((d, p, i) => (p.fragments.length ? i : d), -1);
  return res.pages.some((p, i) => i < derniere && !p.blancVoulu && p.hauteurUtilisee < CONTENU.hauteur * 0.75);
}

const GAIN_MIN_MM = 2;

export function chercherDeLaPlace(livret: Livret, biblio: Map<string, ImageBibliotheque>): Suggestion[] {
  const base = paginer(livret, biblio, livret.reglages);
  const reference = encombrement(base);
  const pistes: { libelle: string; appliquer: (l: Livret) => void }[] = [];

  for (const b of livret.blocs) {
    if (b.type === 'chant' && b.colonnes === 1 && b.texte.trim())
      pistes.push({ libelle: `« ${b.titre} » en 2 colonnes`, appliquer: (l) => (l.blocs.find((x) => x.id === b.id)!.colonnes = 2) });
    // Une image seule ne peut pas passer derrière un texte ; un motif se règle en hauteur, pas en largeur.
    for (const i of b.images.filter((x) => !x.frise)) {
      const titre = biblio.get(i.imageId)?.titre ?? 'Image';
      if (i.position !== 'filigrane') {
        const reduite = Math.max(5, Math.round(i.largeur * 0.6));
        if (reduite < i.largeur)
          pistes.push({
            libelle: `${titre} (« ${b.titre} ») réduite à ${reduite} %`,
            appliquer: (l) => (l.blocs.find((x) => x.id === b.id)!.images.find((x) => x.id === i.id)!.largeur = reduite),
          });
        if (b.type !== 'image') pistes.push({
          libelle: `${titre} (« ${b.titre} ») en filigrane`,
          appliquer: (l) => {
            const img = l.blocs.find((x) => x.id === b.id)!.images.find((x) => x.id === i.id)!;
            img.position = 'filigrane';
            img.opacite = Math.min(img.opacite, 0.15);
            img.largeur = Math.max(img.largeur, 60);
          },
        });
      }
    }
  }

  const res: Suggestion[] = [];
  for (const piste of pistes) {
    const copie: Livret = JSON.parse(JSON.stringify(livret));
    piste.appliquer(copie);
    const essai = paginer(copie, biblio, copie.reglages);
    const gainMm = (reference - encombrement(essai)) / MM;
    const suffit = essai.tient && !base.tient;
    // On garde aussi une piste au gain faible si elle fait tenir le livret.
    if (gainMm >= GAIN_MIN_MM || suffit) res.push({ ...piste, gainMm: Math.round(gainMm), suffit });
  }
  return res.sort((x, y) => Number(y.suffit) - Number(x.suffit) || y.gainMm - x.gainMm);
}
