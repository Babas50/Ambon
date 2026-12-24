// Bibliothèque d'images : chaque image porte sa source, son auteur et sa licence.

export interface ImageBibliotheque {
  id: string;
  titre: string;
  fichier: string;
  theme: string[];
  usage: ('illustration' | 'filigrane' | 'ornement' | 'logo')[];
  /** Largeur / hauteur. */
  ratio: number;
  auteur: string;
  source: string;
  licence: string;
  urlLicence: string;
  creditObligatoire: boolean;
  dateAjout: string;
  /** Pour les images matricielles : dimensions en pixels (alerte si trop petite à l'impression). */
  pixels?: { largeur: number; hauteur: number };
  /** Image importée par l'utilisateur (logo de la paroisse, photo...) : contenu intégré en data URL. */
  perso?: boolean;
  donnees?: string;
  /** Image supprimée de la liste (fonds Ambon, ou image importée utilisée par un livret) : les livrets qui l'utilisent la gardent, et elle peut être remise. */
  masquee?: boolean;
}

const CLE_PERSO = 'ambon.images.perso';

// Le manifeste est intégré à la compilation : pas de fetch(), qui ne fonctionne pas en file:// sous Electron.
import manifeste from '../../../public/bibliotheque/images/manifest.json';
import { charger, enregistrer, supprimer } from '../donnees/depot';

let cache: Map<string, ImageBibliotheque> | null = null;

export async function chargerBibliotheque(): Promise<Map<string, ImageBibliotheque>> {
  if (cache) return cache;
  const donnees = manifeste as { images: ImageBibliotheque[] };
  cache = new Map(donnees.images.map((i) => [i.id, i]));
  // Reprise des images importées avec le premier prototype (stockage local du navigateur).
  const ancien = localStorage.getItem(CLE_PERSO);
  if (ancien) {
    try {
      for (const i of JSON.parse(ancien) as ImageBibliotheque[]) await enregistrer('images', { ...i, perso: true });
    } catch {
      /* ignoré */
    }
    localStorage.removeItem(CLE_PERSO);
  }
  const fonds = new Set(cache.keys());
  for (const i of await charger('images')) {
    const duFonds = cache.get(i.id);
    if (!fonds.has(i.id)) cache.set(i.id, { ...i, perso: true });
    else cache.set(i.id, { ...duFonds!, titre: i.titre, theme: i.theme, usage: i.usage, masquee: i.masquee });
  }
  return cache;
}

/** Change une image du fonds Ambon : titre, thèmes, usage, ou retrait de la liste. Le dessin et sa licence restent. */
export async function enregistrerImageFonds(biblio: Map<string, ImageBibliotheque>, img: ImageBibliotheque) {
  biblio.set(img.id, img);
  await enregistrer('images', { ...img, perso: false });
}

/** Ajoute ou remplace des images personnelles (import, ou ouverture d'un livret qui les contient). */
export async function enregistrerImagesPerso(biblio: Map<string, ImageBibliotheque>, images: ImageBibliotheque[]) {
  for (const i of images) {
    const img = { ...i, perso: true };
    biblio.set(img.id, img);
    await enregistrer('images', img);
  }
}

/** Retire une image de la liste sans l'effacer (les livrets qui l'utilisent la gardent), ou la remet. */
export async function masquerImage(biblio: Map<string, ImageBibliotheque>, img: ImageBibliotheque, masquee: boolean) {
  const i = { ...img, masquee: masquee || undefined };
  if (img.perso) await enregistrerImagesPerso(biblio, [i]);
  else await enregistrerImageFonds(biblio, i);
}

export async function supprimerImagePerso(biblio: Map<string, ImageBibliotheque>, id: string) {
  biblio.delete(id);
  await supprimer('images', id);
}

export function urlImage(img: ImageBibliotheque): string {
  return img.donnees ?? `./bibliotheque/images/${img.fichier}`;
}

/** Lit un fichier image, le réduit si besoin (2400 px de large suffisent pour du 300 dpi en A5) et mesure ses pixels. */
export async function lireFichierImage(f: File): Promise<{ donnees: string; ratio: number; pixels?: { largeur: number; hauteur: number } }> {
  const brut = await new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => ko(r.error);
    r.readAsDataURL(f);
  });
  const img = new Image();
  img.src = brut;
  await img.decode();
  const vectoriel = /svg/i.test(f.type) || /\.svg$/i.test(f.name);
  if (vectoriel) return { donnees: brut, ratio: img.naturalWidth / img.naturalHeight || 1 };
  const max = 2400;
  let donnees = brut;
  let l = img.naturalWidth;
  let h = img.naturalHeight;
  if (l > max) {
    h = Math.round((h * max) / l);
    l = max;
    const c = document.createElement('canvas');
    c.width = l;
    c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, l, h);
    donnees = c.toDataURL(/png/i.test(f.type) ? 'image/png' : 'image/jpeg', 0.9);
  }
  return { donnees, ratio: l / h, pixels: { largeur: l, hauteur: h } };
}

/** Résolution effective en points par pouce une fois imprimée à la largeur donnée (mm). */
export function resolutionImpression(img: ImageBibliotheque, largeurMm: number): number {
  if (!img.pixels) return Infinity; // image vectorielle
  return img.pixels.largeur / (largeurMm / 25.4);
}

export const RESOLUTION_MIN_DPI = 150;
