// Moteur de conversion d'Ambon : LibreOffice, téléchargé une fois chez son éditeur et déplié dans un dossier privé.
// Rien n'est installé dans Windows (voir docs/CONVERTISSEUR.md). Sans dépendance à Electron, pour être essayé seul.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';

export const MOTEUR = {
  version: '26.8.4',
  /** Taille du téléchargement, en octets. */
  taille: 376_360_960,
  empreinte: 'ee44cbdb322e78eb730ccc4f6a3363443f71918b8ac7970dd3297a44da4588db',
  adresses: [
    'https://download.documentfoundation.org/libreoffice/stable/26.8.4/win/x86_64/LibreOffice_26.8.4_Win_x86-64.msi',
    // Adresse durable : l'éditeur y range les versions remplacées.
    'https://downloadarchive.documentfoundation.org/libreoffice/old/26.8.4.1/win/x86_64/LibreOffice_26.8.4.1_Win_x86-64.msi',
  ],
};

/** « /a » déplie les fichiers dans un dossier, sans installer ni inscrire quoi que ce soit dans Windows. */
const deplier = async (msi: string, dossier: string, signal: AbortSignal) => {
  await promisify(execFile)('msiexec.exe', ['/a', `"${msi}"`, '/qn', `TARGETDIR="${dossier}"`], { windowsHide: true, windowsVerbatimArguments: true, signal, timeout: 15 * 60_000 });
};

/** Dossier des programmes du moteur ; il n'existe que si le moteur est complet. */
export const dossierProgrammes = (racine: string, version = MOTEUR.version) => path.join(racine, version, 'program');

export type Progression = { etape: 'telechargement' | 'extraction'; recus: number; total: number };

export interface OptionsMoteur {
  racine: string;
  /** Celui d'Electron suit le proxy réglé dans Windows. */
  telecharger: (adresse: string, options: { signal: AbortSignal }) => Promise<Response>;
  signal: AbortSignal;
  surProgression: (p: Progression) => void;
  /** Remplacés seulement par les essais. */
  source?: typeof MOTEUR;
  extraire?: typeof deplier;
}

/** Erreur dont le message est destiné à l'utilisateur. */
export class ErreurMoteur extends Error {}

export async function preparerMoteur({ racine, telecharger, signal, surProgression, source = MOTEUR, extraire = deplier }: OptionsMoteur) {
  const definitif = path.join(racine, source.version);
  if (existsSync(definitif)) return;
  // Reste d'une préparation interrompue par une coupure ou une fermeture forcée.
  const effacer = (c: string) => fs.rm(c, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  await effacer(racine);
  await fs.mkdir(racine, { recursive: true });
  const msi = path.join(racine, 'moteur.msi');
  const provisoire = path.join(racine, 'en-cours');
  try {
    if ((await recuperer(source, msi, telecharger, signal, surProgression)) !== source.empreinte)
      throw new ErreurMoteur('Le fichier reçu n’est pas celui attendu : il a été effacé sans être utilisé. Réessayez plus tard.');
    surProgression({ etape: 'extraction', recus: 0, total: 0 });
    try {
      await extraire(msi, provisoire, signal);
      await fs.access(path.join(provisoire, 'program'));
      // Une vraie installation met ces fichiers dans Windows ; ici, le moteur les trouve chez lui.
      // System64 : composants de Visual C++, sans lesquels il ne démarre pas. Fonts : polices de remplacement (Carlito pour Calibri...).
      await ranger(path.join(provisoire, 'System64'), path.join(provisoire, 'program'));
      await ranger(path.join(provisoire, 'Fonts'), path.join(provisoire, 'share', 'fonts', 'truetype'));
    } catch (e) {
      signal.throwIfAborted();
      console.error('Moteur de conversion non déplié', e);
      throw new ErreurMoteur('Le moteur de conversion n’a pas pu être mis en place. Vérifiez qu’il reste au moins 3 Go libres sur le disque, puis réessayez.');
    }
    // Renommé une fois complet : un moteur à moitié déplié n'est jamais utilisé.
    await fs.rename(provisoire, definitif);
  } finally {
    await effacer(msi).catch(() => undefined);
    await effacer(provisoire).catch(() => undefined);
  }
}

/** Copie les fichiers d'un dossier dans un autre, sans remplacer ceux qui y sont. */
async function ranger(de: string, vers: string) {
  await fs.mkdir(vers, { recursive: true });
  for (const f of await fs.readdir(de)) await fs.cp(path.join(de, f), path.join(vers, f), { force: false, recursive: true });
}

/** Télécharge depuis la première adresse qui répond ; renvoie l'empreinte SHA-256 de ce qui a été écrit. */
async function recuperer(source: typeof MOTEUR, destination: string, telecharger: OptionsMoteur['telecharger'], signal: AbortSignal, surProgression: OptionsMoteur['surProgression']) {
  for (const adresse of source.adresses) {
    const fichier = await fs.open(destination, 'w');
    try {
      const r = await telecharger(adresse, { signal });
      if (!r.ok || !r.body) throw new Error(`Réponse ${r.status}`);
      const total = Number(r.headers.get('content-length')) || source.taille;
      const empreinte = createHash('sha256');
      let recus = 0;
      for await (const morceau of r.body) {
        signal.throwIfAborted();
        empreinte.update(morceau);
        await fichier.write(morceau);
        recus += morceau.length;
        surProgression({ etape: 'telechargement', recus, total });
      }
      return empreinte.digest('hex');
    } catch (e) {
      signal.throwIfAborted();
      console.warn(`Téléchargement impossible : ${adresse}`, e);
    } finally {
      await fichier.close();
    }
  }
  throw new ErreurMoteur('Le téléchargement n’a pas abouti. Vérifiez la connexion à Internet et la place libre sur le disque, puis réessayez.');
}
