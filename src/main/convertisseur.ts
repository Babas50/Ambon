// Conversion d'un dossier de documents Word en PDF allégés, écrits à côté des originaux (voir docs/CONVERTISSEUR.md).

import { app, ipcMain, net, shell } from 'electron';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { Convertisseur, estProtege, trouverMoteurs } from './conversion';
import { dossierProgrammes, ErreurMoteur, MOTEUR, preparerMoteur } from './moteur';

const TAILLE_MAX = 200 * 1024 * 1024;
const NOM_SORTIE = 'PDF allégés';

/** Hors du profil itinérant (Roaming) : le moteur pèse plus d'un gigaoctet. */
const racineMoteur = () => process.env.AMBON_MOTEUR ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('userData'), 'Ambon moteur');

/** Convertisseurs utilisables : ceux du poste et celui d'Ambon. Variable réservée aux tests : ordinateur sans aucun convertisseur. */
export const moteursPresents = async () => (process.env.AMBON_SANS_CONVERTISSEUR ? [] : trouverMoteurs(dossierProgrammes(racineMoteur())));

let preparation: AbortController | null = null;
let lot: { convertisseur: Convertisseur; sortie: string; pris: Set<string> } | null = null;

type Resultat = { reussi: true; avant: number; apres: number; pages: number } | { reussi: false; avant: number; raison: string };

/** Toujours un dossier neuf : rien n'est écrasé, et deux réglages peuvent être comparés. */
async function creerSortie(origine: string) {
  for (let i = 1; ; i++) {
    const d = path.join(origine, i === 1 ? NOM_SORTIE : `${NOM_SORTIE} (${i})`);
    try {
      await fs.mkdir(d);
      return d;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
}

/** Même arborescence que les originaux. « Messe.doc » et « Messe.docx » côte à côte donnent deux PDF. */
function destination(sortie: string, pris: Set<string>, sousDossiers: string[], nom: string) {
  const base = path.join(sortie, ...sousDossiers, nom.replace(/\.[^.]+$/, ''));
  for (let i = 1; ; i++) {
    const d = `${base}${i === 1 ? '' : ` (${i})`}.pdf`;
    if (pris.has(d.toLowerCase())) continue;
    pris.add(d.toLowerCase());
    return d;
  }
}

async function convertir(chemin: string, sousDossiers: string[]): Promise<Resultat> {
  const l = lot;
  const extension = /\.(docx?)$/i.exec(chemin)?.[1].toLowerCase();
  if (!l || !extension || !path.isAbsolute(chemin) || sousDossiers.includes('..')) return { reussi: false, avant: 0, raison: 'fichier refusé' };
  let contenu: Buffer;
  try {
    const { size } = await fs.stat(chemin);
    if (size > TAILLE_MAX) return { reussi: false, avant: size, raison: 'fichier trop volumineux (200 Mo au plus)' };
    contenu = await fs.readFile(chemin);
  } catch {
    return { reussi: false, avant: 0, raison: 'fichier inaccessible' };
  }
  const avant = contenu.length;
  if (estProtege(contenu)) return { reussi: false, avant, raison: 'protégé par un mot de passe' };
  const r = await l.convertisseur.convertir(contenu, extension);
  if (!r) return { reussi: false, avant, raison: 'document abîmé, protégé ou refusé par le moteur' };
  try {
    const cible = destination(l.sortie, l.pris, sousDossiers, path.basename(chemin));
    await fs.mkdir(path.dirname(cible), { recursive: true });
    await fs.writeFile(cible, r.pdf, { flag: 'wx' });
  } catch (e) {
    console.error('PDF non enregistré', e);
    return { reussi: false, avant, raison: 'le PDF n’a pas pu être enregistré : vérifiez la place libre' };
  }
  return { reussi: true, avant, apres: r.pdf.length, pages: (r.pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length };
}

export function installerConvertisseur() {
  ipcMain.handle('convertisseur:etat', async () => ({ moteur: (await moteursPresents())[0]?.nom ?? null, version: MOTEUR.version, taille: MOTEUR.taille }));

  ipcMain.handle('convertisseur:preparer', async (ev) => {
    if (preparation) return 'Une préparation est déjà en cours.';
    const p = (preparation = new AbortController());
    let dernier = 0;
    try {
      await preparerMoteur({
        racine: racineMoteur(),
        telecharger: (adresse, o) => net.fetch(adresse, o),
        signal: p.signal,
        surProgression: (x) => {
          if (x.etape === 'telechargement' && Date.now() - dernier < 200) return;
          dernier = Date.now();
          if (!ev.sender.isDestroyed()) ev.sender.send('convertisseur:progression', x);
        },
      });
      return null;
    } catch (e) {
      if (p.signal.aborted) return 'annule';
      console.error('Moteur de conversion non préparé', e);
      return e instanceof ErreurMoteur ? e.message : 'Le moteur de conversion n’a pas pu être enregistré. Vérifiez la place libre sur le disque, puis réessayez.';
    } finally {
      preparation = null;
    }
  });
  ipcMain.handle('convertisseur:annuler', () => preparation?.abort());

  /** `niveaux` : nombre de dossiers entre le fichier et celui qui contient le dossier choisi (0 pour des fichiers seuls). */
  ipcMain.handle('convertisseur:commencer', async (_e, fichier: string, niveaux: number, ppp: number) => {
    if (!path.isAbsolute(fichier) || !existsSync(fichier)) throw new Error('Fichier introuvable');
    await lot?.convertisseur.terminer();
    let origine = path.dirname(fichier);
    for (let i = 1; i < niveaux; i++) origine = path.dirname(origine);
    const sortie = await creerSortie(origine);
    lot = { convertisseur: new Convertisseur(await moteursPresents(), undefined, undefined, ppp === 300 ? 300 : 150), sortie, pris: new Set() };
    return sortie;
  });
  ipcMain.handle('convertisseur:convertir', (_e, fichier: string, sousDossiers: string[]) => convertir(fichier, sousDossiers));
  ipcMain.handle('convertisseur:terminer', async (_e, bilan: string) => {
    if (!lot) return;
    await lot.convertisseur.terminer();
    // Marque d'ordre des octets : le Bloc-notes et ONLYOFFICE reconnaissent alors les accents.
    await fs.writeFile(path.join(lot.sortie, 'Bilan.txt'), `\ufeff${bilan}`);
  });
  ipcMain.handle('convertisseur:ouvrir', async () => {
    const erreur = lot ? await shell.openPath(lot.sortie) : 'Aucune conversion';
    if (erreur) throw new Error(erreur);
  });
}

export function arreterConvertisseur() {
  preparation?.abort();
  lot?.convertisseur.arreter(true);
}
