// Processus principal Electron : fenêtre, exports PDF (printToPDF de Chromium) et PNG (rendu hors écran).

import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { BaseAmbon } from './bdd';
import { arreterArchives, installerArchives } from './archives';
import { arreterConvertisseur, installerConvertisseur } from './convertisseur';
import { installerMiseAJour, sauvegarderAvantMiseAJour } from './miseajour';

const DPI_PNG = 300;
const A5_PX = { largeur: Math.round((148 / 25.4) * 96), hauteur: Math.round((210 / 25.4) * 96) };

let fenetre: BrowserWindow | null = null;
let base: BaseAmbon | null = null;
let copieAvantMigration: string | null = null;

function bdd(): BaseAmbon {
  if (!base) {
    base = new BaseAmbon(process.env.AMBON_BASE ?? path.join(app.getPath('userData'), 'ambon.sqlite'));
    try {
      copieAvantMigration = base.migrer(path.join(path.dirname(base.chemin), 'sauvegardes'));
    } catch (e) {
      // Base inchangée : les anciens champs sont ignorés par l'interface, nouvel essai au prochain démarrage.
      console.error('Retrait des anciens champs reporté', e);
    }
  }
  return base;
}

installerArchives(bdd);
installerConvertisseur();
installerMiseAJour({ cheminBase: () => bdd().chemin, sauvegarder: (d) => bdd().sauvegarderVers(d) });

ipcMain.handle('bdd:lister', (_e, c: string) => bdd().lister(c));
ipcMain.handle('bdd:enregistrer', (_e, c: string, fiche: { id: string }) => bdd().enregistrer(c, fiche));
ipcMain.handle('bdd:enregistrer-lot', (_e, lot: { collection: string; fiche: { id: string } }[]) => bdd().enregistrerLot(lot));
ipcMain.handle('bdd:supprimer', (_e, c: string, id: string) => bdd().supprimer(c, id));
ipcMain.handle('bdd:copie-migration', () => (bdd(), copieAvantMigration));
ipcMain.handle('bdd:emplacement', () => bdd().chemin);
ipcMain.handle('bdd:sauvegarder', async () => {
  const date = new Date().toISOString().slice(0, 10);
  const nom = `Ambon sauvegarde ${date}.sqlite`;
  const destination = process.env.AMBON_EXPORT_AUTO
    ? path.join(process.env.AMBON_EXPORT_AUTO, nom)
    : (
        await dialog.showSaveDialog(fenetre!, {
          title: 'Sauvegarder toutes les bibliothèques',
          defaultPath: nom,
          filters: [{ name: 'Sauvegarde Ambon', extensions: ['sqlite'] }],
        })
      ).filePath;
  if (!destination) return null;
  // La copie est faite à côté puis renommée : un échec ne détruit pas une sauvegarde précédente du même nom.
  const provisoire = `${destination}.en-cours`;
  await fs.rm(provisoire, { force: true });
  try {
    bdd().sauvegarderVers(provisoire);
    await fs.rename(provisoire, destination);
  } catch (e) {
    await fs.rm(provisoire, { force: true });
    throw e;
  }
  return destination;
});

// « Ouvrir le fichier d'origine » pendant un import : seulement un document Word ou PDF, dans le logiciel habituel.
ipcMain.handle('import:ouvrir', async (_e, chemin: string) => {
  if (!path.isAbsolute(chemin) || !/\.(docx|pdf)$/i.test(chemin)) throw new Error('Seuls les fichiers Word et PDF peuvent être ouverts.');
  const erreur = await shell.openPath(chemin);
  if (erreur) throw new Error(erreur);
});

function creerFenetre() {
  fenetre = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Ambon',
    backgroundColor: '#eef0f3',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  fenetre.removeMenu();
  const urlDev = process.env.AMBON_URL_DEV;
  if (urlDev) void fenetre.loadURL(urlDev);
  else void fenetre.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), process.env.AMBON_DEMO ? { query: { demo: '1' } } : undefined);
  // Aucun lien externe ne s'ouvre dans l'application.
  fenetre.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

async function demanderChemin(nom: string, extension: 'pdf' | 'png', titre: string): Promise<string | null> {
  // Tests automatisés : pas de boîte de dialogue, écriture directe dans le dossier indiqué.
  if (process.env.AMBON_EXPORT_AUTO) return path.join(process.env.AMBON_EXPORT_AUTO, `${nom}.${extension}`);
  const r = await dialog.showSaveDialog(fenetre!, {
    title: titre,
    defaultPath: `${nom}.${extension}`,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  return r.canceled || !r.filePath ? null : r.filePath;
}

ipcMain.handle('exporter-pdf', async (ev, o: { type: 'pdf-impression' | 'pdf-leger'; nom: string }) => {
  const suffixe = o.type === 'pdf-leger' ? ' (mail)' : ' (impression)';
  const chemin = await demanderChemin(o.nom + suffixe, 'pdf', 'Enregistrer le PDF');
  if (!chemin) return null;
  // La taille de page vient de la règle @page posée par le moteur de rendu (A4 paysage ou A5).
  const pdf = await ev.sender.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    generateTaggedPDF: true,
  });
  await fs.writeFile(chemin, pdf);
  return chemin;
});

ipcMain.handle('exporter-png', async (_ev, o: { pages: string[]; nom: string; base: string }) => {
  const premier = await demanderChemin(`${o.nom} page 1`, 'png', 'Enregistrer les pages en PNG');
  if (!premier) return null;
  const dossier = path.dirname(premier);
  const racineNom = path.basename(premier, '.png').replace(/ page 1$/, '');
  const echelle = DPI_PNG / 96;
  // Fenêtre cachée à la taille d'une page A5 ; la capture à 300 points par pouce passe par le protocole
  // DevTools (clip + scale), qui ne dépend pas de la taille de l'écran.
  const hors = new BrowserWindow({
    show: false,
    width: A5_PX.largeur,
    height: A5_PX.hauteur,
    useContentSize: true,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, sandbox: true, javascript: false },
  });
  try {
    const styles = (fenetre
      ? await fenetre.webContents.executeJavaScript(
          `Array.from(document.querySelectorAll('link[rel=stylesheet], style')).map(e => e.outerHTML).join('\\n')`,
        )
      : '') as string;
    hors.webContents.debugger.attach('1.3');
    for (let i = 0; i < o.pages.length; i++) {
      const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8">${styles}<style>body{margin:0;background:#fff}</style></head><body>${o.pages[i]}</body></html>`;
      await hors.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`, { baseURLForDataURL: new URL('.', o.base).href });
      hors.webContents.setZoomFactor(1);
      await new Promise((r) => setTimeout(r, 300));
      const { data } = (await hors.webContents.debugger.sendCommand('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: (148 / 25.4) * 96, height: (210 / 25.4) * 96, scale: echelle },
      })) as { data: string };
      await fs.writeFile(path.join(dossier, `${racineNom} page ${i + 1}.png`), Buffer.from(data, 'base64'));
    }
  } finally {
    hors.destroy();
  }
  return dossier;
});

app.whenReady().then(() => {
  creerFenetre();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && creerFenetre());
});
app.on('window-all-closed', () => {
  arreterArchives();
  arreterConvertisseur();
  // Une mise à jour téléchargée s'installe à la fermeture : copie de la base juste avant.
  try {
    sauvegarderAvantMiseAJour();
  } catch (e) {
    console.error('Sauvegarde avant mise à jour impossible', e);
  }
  base?.fermer();
  base = null;
  if (process.platform !== 'darwin') app.quit();
});
