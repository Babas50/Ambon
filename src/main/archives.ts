// Archives des anciens livrets : le PDF de chaque document est rangé dans la base (voir docs/ARCHIVES.md).

import { app, ipcMain, shell } from 'electron';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { BaseAmbon } from './bdd';
import { Convertisseur, estPdf, estProtege, trouverMoteurs } from './conversion';

const TAILLE_MAX = 200 * 1024 * 1024;

type Resultat = { statut: 'ajoute' | 'doublon' } | { statut: 'echec'; raison: string };
const echec = (raison: string): Resultat => ({ statut: 'echec', raison });

let lot: Convertisseur | null = null;
/** Ambon se ferme : la conversion interrompue ne doit plus toucher à la base. */
let ferme = false;

const dossierLecture = () => path.join(app.getPath('temp'), 'Ambon archives');

async function ajouter(base: () => BaseAmbon, chemin: string, fiche: { id: string }): Promise<Resultat> {
  const extension = /\.(docx?|pdf)$/i.exec(chemin)?.[1].toLowerCase();
  if (!lot || !extension || !path.isAbsolute(chemin)) return echec('Fichier refusé.');
  let contenu: Buffer;
  try {
    if ((await fs.stat(chemin)).size > TAILLE_MAX) return echec('Fichier trop volumineux.');
    contenu = await fs.readFile(chemin);
  } catch {
    return echec('Fichier inaccessible : fermez-le ou téléchargez-le, puis recommencez.');
  }
  const empreinte = createHash('sha256').update(contenu).digest('hex');
  if ((base().lister('archives') as { empreinte: string }[]).some((a) => a.empreinte === empreinte)) return { statut: 'doublon' };
  let pdf = contenu;
  let outil = '';
  if (extension === 'pdf') {
    if (!estPdf(contenu)) return echec('Ce fichier est abîmé ou n’est pas un vrai PDF.');
  } else {
    if (estProtege(contenu)) return echec('Fichier protégé : retirez le mot de passe, puis recommencez.');
    const r = await lot.convertir(contenu, extension);
    if (!r) return echec('Conversion impossible : fichier abîmé, protégé par un mot de passe ou refusé par le logiciel.');
    ({ pdf, outil } = r);
  }
  if (ferme) return echec('Ambon a été fermé.');
  try {
    base().ajouterArchive({ ...fiche, empreinte, outil, taille: pdf.length } as { id: string }, pdf);
  } catch (e) {
    console.error('Archive non enregistrée', e);
    return echec('L’enregistrement a échoué : vérifiez la place disponible sur le disque.');
  }
  return { statut: 'ajoute' };
}

/** Écrit une copie du PDF dans un dossier temporaire et l'ouvre dans le lecteur habituel. */
async function ouvrir(base: BaseAmbon, id: string) {
  const a = base.lireArchive(String(id));
  if (!a) throw new Error('Archive introuvable.');
  const empreinte = createHash('sha256').update(a.pdf).digest('hex').slice(0, 16);
  const nom = a.fiche.titre.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').slice(0, 100).replace(/[. ]+$/, '').trim();
  const chemin = path.join(dossierLecture(), empreinte, `Livret ${nom}.pdf`);
  await fs.mkdir(path.dirname(chemin), { recursive: true });
  // Déjà ouvert dans un lecteur qui verrouille le fichier : la copie précédente est la bonne si elle est intacte.
  await fs.writeFile(chemin, a.pdf).catch(async (e) => {
    if (!(await fs.readFile(chemin).catch(() => Buffer.alloc(0))).equals(a.pdf)) throw e;
  });
  const erreur = await shell.openPath(chemin);
  if (erreur) throw new Error(erreur);
}

export function installerArchives(base: () => BaseAmbon) {
  void app.whenReady().then(() => fs.rm(dossierLecture(), { recursive: true, force: true }).catch(() => undefined));
  /** Ouvre un lot et indique les convertisseurs présents. */
  ipcMain.handle('archives:commencer', async () => {
    await lot?.terminer();
    // Tests automatisés : ordinateur sans Word ni LibreOffice.
    const moteurs = process.env.AMBON_SANS_CONVERTISSEUR ? [] : await trouverMoteurs();
    lot = new Convertisseur(moteurs);
    return moteurs.map((m) => m.nom);
  });
  ipcMain.handle('archives:ajouter', (_e, chemin: string, fiche: { id: string }) => ajouter(base, chemin, fiche));
  ipcMain.handle('archives:terminer', async () => {
    const l = lot;
    lot = null;
    await l?.terminer();
  });
  ipcMain.handle('archives:ouvrir', (_e, id: string) => ouvrir(base(), id));
}

export function arreterArchives() {
  ferme = true;
  lot?.arreter(true);
}
