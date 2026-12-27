// Choix des fichiers et lecture d'un fichier. Rien ne sort du poste.

import { ErreurLecture, MESSAGES, type DocumentLu } from './document';
import { lirePdf } from './pdf';
import { lireWord } from './word';

const TAILLE_MAX = 50 * 1024 * 1024;

export const extension = (nom: string) => /\.([^.]+)$/.exec(nom)?.[1].toLowerCase() ?? '';
export const pris = (f: File) => ['docx', 'pdf'].includes(extension(f.name));

/** Fichier de travail laissé par Word, ou fichier caché. */
export const temporaire = (f: File) => /^(~\$|\.)/.test(f.name);

/** Dossiers traversés sous le dossier choisi, du plus haut au plus bas. */
export const sousDossiers = (f: File) => f.webkitRelativePath.split('/').slice(1, -1);

export async function lireDocument(f: File): Promise<DocumentLu> {
  const ext = extension(f.name);
  if (['doc', 'docm', 'dot', 'dotx', 'rtf', 'odt'].includes(ext)) throw new ErreurLecture(MESSAGES.ancienWord);
  if (['jpg', 'jpeg', 'png', 'tif', 'tiff', 'heic', 'webp', 'bmp', 'gif'].includes(ext)) throw new ErreurLecture(MESSAGES.image);
  if (!pris(f)) throw new ErreurLecture(MESSAGES.format);
  if (f.size > TAILLE_MAX) throw new ErreurLecture(MESSAGES.volumineux);
  let contenu: ArrayBuffer;
  try {
    contenu = await f.arrayBuffer();
  } catch {
    throw new ErreurLecture(MESSAGES.inaccessible);
  }
  return ext === 'pdf' ? lirePdf(contenu) : lireWord(contenu);
}

export function choisirFichiers(dossier: boolean, accept = '.docx,.pdf'): Promise<File[]> {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (dossier) input.webkitdirectory = true;
    else input.accept = accept;
    input.addEventListener('change', () => ok([...(input.files ?? [])]));
    input.addEventListener('cancel', () => ok([]));
    input.click();
  });
}

/** Fichier choisi et son dossier d'origine, depuis celui qui a été choisi ou déposé. */
export interface Source {
  fichier: File;
  dossier: string;
}

export async function choisirSources(dossier: boolean, accept: string): Promise<Source[]> {
  return (await choisirFichiers(dossier, accept)).map((fichier) => ({ fichier, dossier: fichier.webkitRelativePath.split('/').slice(0, -1).join('/') }));
}

/** Fichiers et dossiers déposés à la souris. */
export async function sourcesDeposees(e: DragEvent): Promise<Source[]> {
  // Les entrées ne sont lisibles que pendant l'événement : elles sont prises avant toute attente.
  const entrees = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry()).filter((x) => x !== null);
  return (await Promise.all(entrees.map(parcourir))).flat();
}

/** Fichiers d'un élément déposé, sous-dossiers compris. */
async function parcourir(e: FileSystemEntry): Promise<Source[]> {
  if (e.isFile) return [{ fichier: await new Promise<File>((ok, ko) => (e as FileSystemFileEntry).file(ok, ko)), dossier: e.fullPath.split('/').slice(1, -1).join('/') }];
  const lecteur = (e as FileSystemDirectoryEntry).createReader();
  const enfants: FileSystemEntry[] = [];
  // readEntries rend au plus 100 éléments à la fois.
  for (;;) {
    const lus = await new Promise<FileSystemEntry[]>((ok, ko) => lecteur.readEntries(ok, ko));
    if (!lus.length) break;
    enfants.push(...lus);
  }
  return (await Promise.all(enfants.map(parcourir))).flat();
}
