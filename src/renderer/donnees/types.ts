// Fiches des bibliothèques d'Ambon.

import type { Livret, Paragraphe, StatutDroits } from '../model';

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
  auteurs: string;
  cote: string;
  moments: string[];
  temps: string[];
  source: string;
  droits: StatutDroits;
  /** Historique d'utilisation : dates ISO des livrets exportés qui contenaient ce chant. */
  utilisations: string[];
}

export const TYPES_TEXTE = ['Lecture', 'Psaume', 'Évangile', 'Prière', 'Prière universelle', 'Autre'] as const;

export interface Texte extends FicheCommune {
  titre: string;
  type: string;
  contenu: string;
  /** Contenu mis en forme. Ignoré s'il ne correspond plus à `contenu` (voir texte/fiche.ts). */
  riche?: Paragraphe[];
  reference: string;
  /** Année liturgique A, B, C, ou vide si toutes. */
  annee: '' | 'A' | 'B' | 'C';
  temps: string[];
  source: string;
  droits: StatutDroits;
}

export interface Paroisse extends FicheCommune {
  nom: string;
  commune: string;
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
  paroisse: string;
  livret: Livret;
  derniereOuverture: string;
}

export interface CollectionsAmbon {
  chants: Chant;
  textes: Texte;
  paroisses: Paroisse;
  livrets: FicheLivret;
  categories: Categorie;
  /** Images importées (les images du fonds Ambon viennent du manifeste). */
  images: import('../library/images').ImageBibliotheque & Partial<FicheCommune>;
}

export type NomCollection = keyof CollectionsAmbon;
