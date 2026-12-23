// Suggestions pour gagner de la place (« Chercher de la place »). Chaque piste est essayée sur une copie du livret,
// repaginée, et gardée si elle fait gagner de la place. Rien n'est appliqué sans clic (docs/APERCU-IMPRESSION.md).
// L'ordre des blocs ne change que pour les blocs cochés « ordre libre » (choix E).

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
    for (const i of b.images) {
      const titre = biblio.get(i.imageId)?.titre ?? 'Image';
      if (i.position !== 'filigrane') {
        const reduite = Math.max(5, Math.round(i.largeur * 0.6));
        if (reduite < i.largeur)
          pistes.push({
            libelle: `${titre} (« ${b.titre} ») réduite à ${reduite} %`,
            appliquer: (l) => (l.blocs.find((x) => x.id === b.id)!.images.find((x) => x.id === i.id)!.largeur = reduite),
          });
        pistes.push({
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
  // Échanges entre blocs « ordre libre » seulement.
  const libres = livret.blocs.filter((b) => b.ordreLibre);
  for (let a = 0; a < libres.length; a++)
    for (let c = a + 1; c < libres.length; c++) {
      const ba = libres[a];
      const bc = libres[c];
      pistes.push({
        libelle: `Échanger « ${ba.titre} » et « ${bc.titre} »`,
        appliquer: (l) => {
          const x = l.blocs.findIndex((y) => y.id === ba.id);
          const y = l.blocs.findIndex((z) => z.id === bc.id);
          if (x < 0 || y < 0) return;
          [l.blocs[x], l.blocs[y]] = [l.blocs[y], l.blocs[x]];
        },
      });
    }

  const res: Suggestion[] = [];
  for (const piste of pistes) {
    const copie: Livret = JSON.parse(JSON.stringify(livret));
    piste.appliquer(copie);
    const essai = paginer(copie, biblio, copie.reglages);
    const gainMm = (reference - encombrement(essai)) / MM;
    const suffit = essai.tient && !base.tient;
    // Pour un échange, le gain se lit en blancs de coupure évités ; on garde aussi une piste qui fait tenir le livret.
    if (gainMm >= GAIN_MIN_MM || suffit) res.push({ ...piste, gainMm: Math.round(gainMm), suffit });
  }
  return res.sort((x, y) => Number(y.suffit) - Number(x.suffit) || y.gainMm - x.gainMm);
}
