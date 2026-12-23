// Document Word ou PDF lu par Ambon : des lignes de texte mis en forme, rien d'autre.

import type { Segment } from '../model';

export interface LigneLue {
  /** Une ligne sans segments est une ligne vide. */
  segments: Segment[];
  /** Word : première ligne d'un paragraphe. */
  paragraphe?: boolean;
  /** PDF : numéro de page. */
  page?: number;
  /** PDF : ligne répétée en haut ou en bas des pages (en-tête, pied de page, numéro). */
  repetee?: boolean;
}

export interface DocumentLu {
  source: 'word' | 'pdf';
  lignes: LigneLue[];
  /** Raisons de relire ce document, affichées telles quelles. */
  raisons: string[];
}

/** Échec de lecture : le message s'affiche tel quel dans la liste des fichiers. */
export class ErreurLecture extends Error {}

export const ligneVide = (l: LigneLue) => !l.segments.some((s) => s.texte.trim());

export const MESSAGES = {
  scan: 'Ce PDF est une image : son texte ne peut pas être lu.',
  protege: 'Fichier protégé : retirez le mot de passe, puis recommencez.',
  illisible: 'Fichier illisible : il est abîmé ou n’est pas un vrai fichier Word ou PDF.',
  incoherent: 'Texte illisible dans ce PDF. Essayez de partir du fichier Word d’origine.',
  vide: 'Aucun texte trouvé dans ce fichier.',
  volumineux: 'Fichier trop volumineux.',
  inaccessible: 'Fichier inaccessible : fermez-le ou téléchargez-le, puis recommencez.',
  ancienWord: 'Ouvrez ce fichier dans Word, puis Enregistrer sous, format .docx.',
  image: 'Les photos et les scans ne peuvent pas encore être lus. Une image s’importe dans la bibliothèque d’images.',
  format: 'Format non pris en charge : seuls les fichiers Word (.docx) et PDF peuvent être importés.',
};

/** Raisons que le découpage peut lever : numéros d'un chant (retirés de toute façon), lignes répétées retirées. */
export const RAISON_NUMEROS = 'Numérotation automatique de Word recomptée';
export const RAISON_REPETEES = 'Lignes répétées en haut ou en bas des pages';
