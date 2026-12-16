// Bibliothèque d'images : chaque image porte sa source, son auteur et sa licence.

export interface ImageBibliotheque {
  id: string;
  titre: string;
  fichier: string;
  theme: string[];
  usage: ('illustration' | 'filigrane' | 'ornement')[];
  /** Largeur / hauteur. */
  ratio: number;
  auteur: string;
  source: string;
  licence: string;
  urlLicence: string;
  creditObligatoire: boolean;
  statutDroits: 'libre' | 'autorise' | 'attente';
  dateAjout: string;
  /** Pour les images matricielles : dimensions en pixels (alerte si trop petite à l'impression). */
  pixels?: { largeur: number; hauteur: number };
}

// Le manifeste est intégré à la compilation : pas de fetch(), qui ne fonctionne pas en file:// sous Electron.
import manifeste from '../../../public/bibliotheque/images/manifest.json';

let cache: Map<string, ImageBibliotheque> | null = null;

export async function chargerBibliotheque(): Promise<Map<string, ImageBibliotheque>> {
  if (cache) return cache;
  const donnees = manifeste as { images: ImageBibliotheque[] };
  cache = new Map(donnees.images.map((i) => [i.id, i]));
  return cache;
}

export function urlImage(img: ImageBibliotheque): string {
  return `./bibliotheque/images/${img.fichier}`;
}

/** Résolution effective en points par pouce une fois imprimée à la largeur donnée (mm). */
export function resolutionImpression(img: ImageBibliotheque, largeurMm: number): number {
  if (!img.pixels) return Infinity; // image vectorielle
  return img.pixels.largeur / (largeurMm / 25.4);
}

export const RESOLUTION_MIN_DPI = 150;
