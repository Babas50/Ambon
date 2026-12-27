// Modèle de données d'un livret Ambon.
// Le livret est une suite de blocs qui s'écoulent dans des pages A5.

/** `gauche`, `droite` et `centre` sont les positions du haut : leurs noms datent d'avant les positions du milieu et du bas. */
export type PositionImage =
  | 'gauche'
  | 'centre'
  | 'droite'
  | 'milieu-gauche'
  | 'centre-milieu'
  | 'milieu-droite'
  | 'bas-gauche'
  | 'centre-bas'
  | 'bas-droite'
  | 'dessus'
  | 'dessous'
  | 'filigrane';

export const LIBELLES_POSITION: Record<PositionImage, string> = {
  gauche: 'En haut à gauche',
  centre: 'Centre haut',
  droite: 'En haut à droite',
  'milieu-gauche': 'Au milieu à gauche',
  'centre-milieu': 'Centre milieu',
  'milieu-droite': 'Au milieu à droite',
  'bas-gauche': 'En bas à gauche',
  'centre-bas': 'Centre bas',
  'bas-droite': 'En bas à droite',
  dessus: 'Au-dessus du texte',
  dessous: 'En dessous du texte',
  filigrane: 'Filigrane derrière le texte',
};

/** Sur une seule colonne, « Centre haut » et « Centre bas » reviennent à placer l'image au-dessus et en dessous du texte. */
export function positionPour(bloc: Pick<Bloc, 'type' | 'colonnes'>, p: PositionImage): PositionImage {
  if (bloc.type !== 'titre' && bloc.colonnes === 2) return p;
  return p === 'centre' ? 'dessus' : p === 'centre-bas' ? 'dessous' : p;
}

export interface ImageDansBloc {
  /** Image seule répétée sur toute la largeur : hauteur du motif en mm. */
  frise?: number;
  id: string;
  /** Identifiant dans la bibliothèque d'images. */
  imageId: string;
  position: PositionImage;
  /** Largeur en pourcentage de la largeur du bloc (5 à 100). */
  largeur: number;
  /** Opacité de 0 à 1 (utile surtout pour le filigrane). */
  opacite: number;
}

/** Mise en forme d'une partie de texte. La couleur se limite au noir et au rouge des rubriques. */
export interface StyleTexte {
  gras?: boolean;
  italique?: boolean;
  souligne?: boolean;
  barre?: boolean;
  rouge?: boolean;
  /** Pourcentage de la taille du livret (100 par défaut) : la mise en page automatique continue de tout réduire ensemble. */
  taille?: number;
}

export interface Segment extends StyleTexte {
  texte: string;
}

/** Paragraphe d'un texte, couplet ou refrain d'un chant. */
export interface Paragraphe {
  segments: Segment[];
  alignement?: 'centre' | 'droite';
  /** Crans de retrait, de 5 mm. */
  retrait?: number;
  /** Multiple de l'interligne normal. */
  interligne?: number;
  /** Espaces avant et après, en points à 100 % d'espacement. */
  avant?: number;
  apres?: number;
  /** Fiche de chant seulement : ce paragraphe est le refrain. Dans un livret, le refrain se reconnaît à sa marque « R/ ». */
  refrain?: boolean;
  /** Retiré de ce livret, récupérable avec « Remettre ». */
  retire?: boolean;
}

export type Degrade = 'bordeaux' | 'bleu' | 'gris';

/** Effets du titre du livret, tous désactivés par défaut (décision du 27/12/2026 : exception aux deux couleurs). */
export interface EffetsTitre {
  /** Angle de l'arc en degrés, de 0 (droit) à 180. */
  courbure?: number;
  relief?: boolean;
  degrade?: Degrade;
}

export type TypeBloc = 'titre' | 'texte' | 'chant' | 'image';

export interface Bloc {
  id: string;
  type: TypeBloc;
  titre: string;
  /** Sous-titre (bloc titre : paroisse, date). */
  sousTitre?: string;
  /** Bloc titre seulement. */
  effets?: EffetsTitre;
  /** Texte brut : paragraphes séparés par une ligne vide, retours à la ligne conservés. */
  texte: string;
  /** Texte mis en forme, propre à ce livret. Ignoré s'il ne correspond plus à `texte` (voir texte/riche.ts). */
  riche?: Paragraphe[];
  /** Texte d'avant la première modification, pour « Rétablir l'original ». Vide si le bloc a été saisi à la main. */
  original?: string;
  /** Mise en forme d'origine, venue de la bibliothèque : rétablie avec `original`. */
  richeOriginal?: Paragraphe[];
  colonnes: 1 | 2;
  images: ImageDansBloc[];
  /** Fiche de bibliothèque d'où vient le contenu (historique d'utilisation des chants). */
  origine?: { collection: 'chants' | 'textes' | 'notes'; id: string };
  /** Le bloc commence en haut d'une page : ce qui précède laisse sa page finir en blanc. */
  pageSuivante?: boolean;
}

export interface ReglagesMiseEnPage {
  /** Facteur d'espacement entre blocs (1 = normal). */
  espacement: number;
  /** Facteur de taille des images (1 = taille choisie). */
  echelleImages: number;
  /** Taille du texte courant, en points. */
  taillePolice: number;
}

export interface Livret {
  version: 1;
  id: string;
  titre: string;
  /** Nombre de pages du livret plié : multiple de 4 (une feuille A4 pliée = 4 pages A5). */
  pages: number;
  /**
   * Encart A5 recto verso (2 pages) inséré au centre du livret. N'est plus proposé (décision du 18/12/2026) :
   * les livrets qui en ont un restent lisibles et exportables, et Ambon propose de le retirer.
   */
  encart: boolean;
  /** Répartir la place restante entre les blocs de chaque page (choix F, désactivé par défaut). */
  remplirPages?: boolean;
  blocs: Bloc[];
  reglages: ReglagesMiseEnPage;
  /** Images personnelles utilisées, intégrées au fichier .ambon pour qu'il reste complet. */
  imagesPerso?: unknown[];
}

export const REGLAGES_PAR_DEFAUT: ReglagesMiseEnPage = { espacement: 1, echelleImages: 1, taillePolice: 11 };

/**
 * Limites de la mise en page automatique (décision du 18/12/2026) : texte jusqu'à 9 pt,
 * avec un avertissement de lisibilité sous 10 pt.
 */
export const LIMITES_AUTO = { espacementMin: 0.4, echelleImagesMin: 0.6, taillePoliceMin: 9 };
export const POLICE_LISIBLE_MIN = 10;
/** Pas de la mise en page automatique (recherche par dichotomie sur ces grilles). */
export const PAS_AUTO = { espacement: 0.05, echelleImages: 0.05, taillePolice: 0.25 };

/** Le livret plié est lu par doubles pages : la page d'indice i (ordre de lecture, depuis 0) fait face à la suivante si i est impair. */
export function faceALaSuivante(indice: number, total: number): boolean {
  return indice % 2 === 1 && indice + 1 < total;
}

export function nouvelId(prefixe: string): string {
  return `${prefixe}_${Math.random().toString(36).slice(2, 10)}`;
}

export function nouveauBloc(type: TypeBloc): Bloc {
  return {
    id: nouvelId('bloc'),
    type,
    titre: type === 'titre' ? 'Messe du [date]' : type === 'chant' ? 'Chant' : type === 'image' ? '' : 'Texte',
    sousTitre: type === 'titre' ? 'Paroisse [nom]' : undefined,
    texte: '',
    colonnes: 1,
    images: [],
  };
}

export function nouveauLivret(): Livret {
  return {
    version: 1,
    id: nouvelId('livret'),
    titre: 'Nouveau livret',
    pages: 4,
    encart: false,
    blocs: [nouveauBloc('titre')],
    reglages: { ...REGLAGES_PAR_DEFAUT },
  };
}

/** Ordre de lecture des pages : livret plié, avec l'encart éventuel au centre. */
export function ordreLecture(livret: Livret): string[] {
  const n = livret.pages;
  const pages: string[] = [];
  for (let i = 1; i <= n; i++) {
    pages.push(`p${i}`);
    if (livret.encart && i === n / 2) pages.push('e1', 'e2');
  }
  return pages;
}

export function libellePage(cle: string): string {
  if (cle.startsWith('e')) return `Encart ${cle.slice(1)}`;
  return `Page ${cle.slice(1)}`;
}
