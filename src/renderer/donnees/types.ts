// Fiches des bibliothèques d'Ambon.

import type { Livret, Paragraphe } from '../model';

export interface FicheCommune {
  id: string;
  favori: boolean;
  etiquettes: string[];
  /** Dates ISO. */
  cree: string;
  modifie: string;
  /** Fiche dont celle-ci est une variante (« Enregistrer comme variante »). */
  varianteDe?: string;
  /** Fiche venue d'un document Word ou PDF : nom du fichier et date ISO. Le document n'est pas copié. */
  importe?: { fichier: string; date: string };
}

export const MOMENTS = [
  'Entrée',
  'Pénitence',
  'Gloire à Dieu',
  'Psaume',
  'Acclamation',
  'Prière universelle',
  'Offertoire',
  'Sanctus',
  'Anamnèse',
  'Agneau de Dieu',
  'Communion',
  'Action de grâce',
  'Envoi',
  'Marial',
  'Autre',
] as const;

export const TEMPS = ['Avent', 'Noël', 'Carême', 'Semaine sainte', 'Pâques', 'Pentecôte', 'Temps ordinaire', 'Défunts', 'Marial', 'Tous temps'] as const;

export interface Chant extends FicheCommune {
  titre: string;
  refrain: string;
  couplets: string[];
  /** Refrain et couplets mis en forme. Ignoré s'il ne correspond plus au texte brut (voir texte/fiche.ts). */
  riche?: Paragraphe[];
  moments: string[];
  temps: string[];
  /** Historique d'utilisation : dates ISO des livrets exportés qui contenaient ce chant. */
  utilisations: string[];
}

export const TYPES_TEXTE = ['Lecture', 'Psaume', 'Évangile', 'Prière', 'Prière universelle', 'Autre'] as const;

export const TYPES_NOTE = ['Note personnelle', 'Extrait'] as const;

/** Note personnelle ou extrait : un texte sans les champs liturgiques, pour partager l'éditeur, l'import et l'insertion. */
export interface Note extends FicheCommune {
  titre: string;
  type: string;
  contenu: string;
  /** Contenu mis en forme. Ignoré s'il ne correspond plus à `contenu` (voir texte/fiche.ts). */
  riche?: Paragraphe[];
}

export interface Texte extends Note {
  reference: string;
  /** Année liturgique A, B, C, ou vide si toutes. */
  annee: '' | 'A' | 'B' | 'C';
  temps: string[];
}

export interface Paroisse extends FicheCommune {
  nom: string;
  communes: string[];
  /** Identifiant de l'image du logo dans la bibliothèque d'images. */
  logo: string;
}

export interface Categorie {
  id: string;
  nom: string;
  ordre: number;
}

export interface FicheLivret extends FicheCommune {
  titre: string;
  categorie: string;
  /** Date de la célébration (AAAA-MM-JJ). */
  date: string;
  statut: 'brouillon' | 'termine';
  modele: boolean;
  /** Fiche de la paroisse au moment de la création, vide si aucune. */
  paroisse: string;
  /** Copie figée : nom, logo et commune du livret, inchangés quand la paroisse change. Absents avant la version 0.8. */
  paroisseNom?: string;
  paroisseLogo?: string;
  commune?: string;
  livret: Livret;
  derniereOuverture: string;
}

/** Ancien livret conservé en PDF. Le PDF est dans la base, à part de cette fiche. */
export interface Archive {
  id: string;
  titre: string;
  /** AAAA-MM-JJ, vide si inconnue. */
  date: string;
  /** Date lue dans le document, ou écrite avec une année à deux chiffres. */
  dateAVerifier?: boolean;
  /** Dossier d'origine, depuis celui qui a été choisi. */
  dossier: string;
  /** Nom et date de modification (ISO) du fichier d'origine, qui n'est jamais modifié. */
  fichier: string;
  fichierModifie: string;
  /** Taille du PDF en octets. */
  taille: number;
  /** Logiciel qui a fait le PDF ; vide si le fichier d'origine était déjà un PDF. */
  outil: string;
  /** SHA-256 du fichier d'origine : le même fichier n'est ajouté qu'une fois. */
  empreinte: string;
  cree: string;
  modifie: string;
}

export interface CollectionsAmbon {
  archives: Archive;
  chants: Chant;
  textes: Texte;
  notes: Note;
  paroisses: Paroisse;
  livrets: FicheLivret;
  categories: Categorie;
  /** Images importées (les images du fonds Ambon viennent du manifeste). */
  images: import('../library/images').ImageBibliotheque & Partial<FicheCommune>;
}

export type NomCollection = keyof CollectionsAmbon;
