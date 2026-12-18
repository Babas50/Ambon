// Mise à jour d'Ambon depuis les versions publiées sur GitHub (voir docs/MISE-A-JOUR.md).
// Vérification au plus une fois par jour ou à la demande, téléchargement seulement après confirmation,
// empreinte SHA-512 contrôlée par electron-updater, sauvegarde de la base, installation à la fermeture.

import { app, ipcMain, type WebContents } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { CancellationToken, NsisUpdater, type UpdateInfo } from 'electron-updater';

const UN_JOUR = 24 * 60 * 60 * 1000;
const SAUVEGARDES_GARDEES = 3;

interface Reglages {
  auto: boolean;
  derniereVerification: string;
  ignoree: string;
}

export type ResultatVerification =
  | { statut: 'pas-maintenant' | 'inactif' }
  | { statut: 'a-jour'; actuelle: string }
  | { statut: 'disponible'; actuelle: string; version: string; notes: string; taille: number; date: string }
  | { statut: 'erreur'; message: string };

export interface OptionsMiseAJour {
  /** Chemin de la base SQLite, pour placer les sauvegardes à côté. */
  cheminBase: () => string;
  /** Copie cohérente de la base (VACUUM INTO). */
  sauvegarder: (destination: string) => void;
}

let options: OptionsMiseAJour;
let maj: NsisUpdater | null = null;
let derniereInfo: UpdateInfo | null = null;
let telechargee = false;
let sauvegardeFaite: string | null = null;
let annulation: CancellationToken | null = null;

const fichierReglages = () => path.join(app.getPath('userData'), 'miseajour.json');

function lireReglages(): Reglages {
  const defaut: Reglages = { auto: true, derniereVerification: '', ignoree: '' };
  try {
    return { ...defaut, ...JSON.parse(fs.readFileSync(fichierReglages(), 'utf8')) };
  } catch {
    return defaut;
  }
}

function ecrireReglages(r: Partial<Reglages>) {
  const complet = { ...lireReglages(), ...r };
  fs.mkdirSync(path.dirname(fichierReglages()), { recursive: true });
  fs.writeFileSync(fichierReglages(), JSON.stringify(complet, null, 2));
  return complet;
}

function updater(): NsisUpdater | null {
  if (maj) return maj;
  // Tests automatisés : serveur local au format de electron-builder (latest.yml), application non empaquetée.
  const urlTest = process.env.AMBON_MAJ_URL;
  if (!app.isPackaged && !urlTest) return null;
  maj = urlTest ? new NsisUpdater({ provider: 'generic', url: urlTest }) : new NsisUpdater();
  if (urlTest) {
    const config = path.join(app.getPath('userData'), 'dev-app-update.yml');
    fs.mkdirSync(path.dirname(config), { recursive: true });
    fs.writeFileSync(config, `provider: generic\nurl: ${urlTest}\nupdaterCacheDirName: ambon-updater\n`);
    maj.updateConfigPath = config;
    maj.forceDevUpdateConfig = true;
  }
  maj.autoDownload = false;
  maj.autoInstallOnAppQuit = true;
  maj.allowPrerelease = false;
  maj.allowDowngrade = false;
  maj.logger = null;
  return maj;
}

/** Notes de version en texte simple (GitHub les fournit en HTML). L'interface les affiche comme texte. */
function notesEnTexte(notes: UpdateInfo['releaseNotes']): string {
  const brut = Array.isArray(notes) ? notes.map((n) => n.note ?? '').join('\n\n') : (notes ?? '');
  return brut
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function messageErreur(e: unknown): string {
  const texte = e instanceof Error ? e.message : String(e);
  if (/sha512 checksum mismatch/i.test(texte)) return 'Le fichier téléchargé ne correspond pas à l’empreinte publiée. Il a été supprimé et ne sera pas installé.';
  if (/not signed by the application owner/i.test(texte)) return 'Le fichier téléchargé n’est pas signé par l’éditeur d’Ambon. Il ne sera pas installé.';
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|net::ERR_/i.test(texte)) return 'GitHub est injoignable. Vérifiez la connexion à Internet et réessayez plus tard.';
  if (/cancel/i.test(texte)) return 'Téléchargement annulé.';
  return `La mise à jour a échoué : ${texte.split('\n')[0]}`;
}

async function verifier(manuel: boolean): Promise<ResultatVerification> {
  const u = updater();
  if (!u) return { statut: 'inactif' };
  const reglages = lireReglages();
  if (!manuel) {
    if (!reglages.auto) return { statut: 'pas-maintenant' };
    const depuis = Date.now() - Date.parse(reglages.derniereVerification || '1970-01-01');
    if (depuis < UN_JOUR) return { statut: 'pas-maintenant' };
  }
  try {
    const r = await u.checkForUpdates();
    ecrireReglages({ derniereVerification: new Date().toISOString() });
    const actuelle = app.getVersion();
    if (!r || !r.isUpdateAvailable) return { statut: 'a-jour', actuelle };
    if (!manuel && reglages.ignoree === r.updateInfo.version) return { statut: 'pas-maintenant' };
    derniereInfo = r.updateInfo;
    return {
      statut: 'disponible',
      actuelle,
      version: r.updateInfo.version,
      notes: notesEnTexte(r.updateInfo.releaseNotes),
      taille: r.updateInfo.files[0]?.size ?? 0,
      date: r.updateInfo.releaseDate ?? '',
    };
  } catch (e) {
    // Hors ligne au démarrage : aucune alerte.
    return manuel ? { statut: 'erreur', message: messageErreur(e) } : { statut: 'pas-maintenant' };
  }
}

async function telecharger(destinataire: WebContents): Promise<{ ok: true } | { ok: false; message: string }> {
  const u = updater();
  if (!u || !derniereInfo) return { ok: false, message: 'Aucune mise à jour à télécharger. Relancez la recherche.' };
  const progression = (p: { percent: number; transferred: number; total: number }) => {
    if (!destinataire.isDestroyed()) destinataire.send('maj:progression', { pourcent: p.percent, transferes: p.transferred, total: p.total });
  };
  u.on('download-progress', progression);
  annulation = new CancellationToken();
  try {
    // electron-updater recalcule l'empreinte SHA-512 et supprime le fichier si elle diffère de latest.yml.
    await u.downloadUpdate(annulation);
    telechargee = true;
    return { ok: true };
  } catch (e) {
    return { ok: false, message: messageErreur(e) };
  } finally {
    u.off('download-progress', progression);
    annulation = null;
  }
}

/**
 * Copie la base avant l'installation, dans un dossier « sauvegardes » à côté d'elle, et ne garde que les dernières.
 * Sans effet si aucune mise à jour n'est téléchargée ou si la copie est déjà faite.
 */
export function sauvegarderAvantMiseAJour(): string | null {
  if (!telechargee || sauvegardeFaite) return sauvegardeFaite;
  const dossier = path.join(path.dirname(options.cheminBase()), 'sauvegardes');
  fs.mkdirSync(dossier, { recursive: true });
  const destination = path.join(dossier, `avant-maj-${app.getVersion()}.sqlite`);
  fs.rmSync(destination, { force: true });
  options.sauvegarder(destination);
  sauvegardeFaite = destination;
  const anciennes = fs
    .readdirSync(dossier)
    .filter((f) => /^avant-maj-.*\.sqlite$/.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(dossier, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(SAUVEGARDES_GARDEES);
  for (const { f } of anciennes) fs.rmSync(path.join(dossier, f), { force: true });
  return destination;
}

export function installerMiseAJour(o: OptionsMiseAJour) {
  options = o;
  ipcMain.handle('maj:version', () => app.getVersion());
  ipcMain.handle('maj:verifier', (_e, manuel: boolean) => verifier(!!manuel));
  ipcMain.handle('maj:telecharger', (e) => telecharger(e.sender));
  ipcMain.handle('maj:annuler', () => annulation?.cancel());
  ipcMain.handle('maj:ignorer', (_e, version: string) => void ecrireReglages({ ignoree: String(version) }));
  ipcMain.handle('maj:reglages', () => ({ auto: lireReglages().auto, active: !!updater() }));
  ipcMain.handle('maj:auto', (_e, auto: boolean) => void ecrireReglages({ auto: !!auto }));
  ipcMain.handle('maj:redemarrer', () => {
    if (!telechargee) return null;
    const sauvegarde = sauvegarderAvantMiseAJour();
    // Tests automatisés : on s'arrête après la sauvegarde, sans lancer d'installeur.
    if (process.env.AMBON_MAJ_URL) return sauvegarde;
    // Installation silencieuse puis relance d'Ambon.
    setImmediate(() => maj?.quitAndInstall(true, true));
    return sauvegarde;
  });
}
