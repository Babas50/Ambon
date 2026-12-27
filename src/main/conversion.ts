// Conversion de documents Word en PDF allégés, par Word ou LibreOffice, installé sur le poste ou mis en place par Ambon (voir docs/ARCHIVES.md et docs/CONVERTISSEUR.md).
// Sans dépendance à Electron, pour être essayé seul (scripts/test-conversion.mjs).
// Le logiciel ne reçoit que des copies, dans un dossier temporaire : les fichiers d'origine ne sont que lus.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const executer = promisify(execFile);
const windows = process.platform === 'win32';

export type Moteur = { nom: 'Word' } | { nom: 'LibreOffice'; programme: string };

/** Sans réponse du convertisseur sur un fichier pendant ce temps, on l'arrête et on passe au suivant. */
const DELAI_FICHIER = 180_000;

const cleRegistre = (cle: string, ...options: string[]) =>
  executer('reg.exe', ['query', cle, ...options], { windowsHide: true }).then(
    (r) => r.stdout,
    () => '',
  );

/** Convertisseurs présents, le préféré d'abord : Word rend ses propres documents plus fidèlement. `moteurAmbon` : dossier du moteur d'Ambon, préféré à un LibreOffice installé. */
export async function trouverMoteurs(moteurAmbon?: string): Promise<Moteur[]> {
  const moteurs: Moteur[] = [];
  const candidats: string[] = moteurAmbon ? [moteurAmbon] : [];
  if (windows) {
    if (await cleRegistre('HKCR\\Word.Application\\CLSID')) moteurs.push({ nom: 'Word' });
    for (const cle of ['HKLM\\SOFTWARE\\LibreOffice\\UNO\\InstallPath', 'HKLM\\SOFTWARE\\WOW6432Node\\LibreOffice\\UNO\\InstallPath']) {
      const dossier = /REG_SZ\s+(.+)/.exec(await cleRegistre(cle, '/ve'))?.[1].trim();
      if (dossier) candidats.push(dossier);
    }
    for (const racine of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) if (racine) candidats.push(path.join(racine, 'LibreOffice', 'program'));
  } else candidats.push('/usr/bin', '/usr/local/bin', '/Applications/LibreOffice.app/Contents/MacOS');
  // soffice.com attend la fin de la conversion et écrit ses messages ; soffice.exe est la version fenêtrée.
  const programme = candidats.flatMap((d) => (windows ? ['soffice.com', 'soffice.exe'] : ['soffice']).map((f) => path.join(d, f))).find((f) => existsSync(f));
  if (programme) moteurs.push({ nom: 'LibreOffice', programme });
  return moteurs;
}

/**
 * Script PowerShell qui pilote un Word sans fenêtre. Word reste ouvert d'un document à l'autre : le démarrer prend plusieurs secondes.
 * Ambon dépose des ordres numérotés (1.ordre, 2.ordre...) contenant un nom de fichier, puis un fichier « arret ».
 * Le script écrit une ligne par événement : PID (Word démarré), ABSENT, OK ou KO suivi du nom du fichier.
 * Uniquement des apostrophes : le texte est passé tel quel en argument, sans fichier de script ni encodage.
 */
export const SCRIPT_WORD = `
$ErrorActionPreference = 'Stop'
function Dire($ligne) { [Console]::Out.WriteLine($ligne); [Console]::Out.Flush() }
$avant = @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
try { $word = New-Object -ComObject Word.Application } catch { Dire 'ABSENT'; exit 3 }
$rien = [Type]::Missing
try {
  Get-CimInstance Win32_Process -Filter 'Name = ''WINWORD.EXE''' -ErrorAction SilentlyContinue |
    Where-Object { ($avant -notcontains $_.ProcessId) -and ($_.CommandLine -like '*-Embedding*') } |
    Select-Object -First 1 | ForEach-Object { Dire ('PID ' + $_.ProcessId) }
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $n = 1
  $attente = 0
  while (($attente -lt 1200) -and -not (Test-Path -LiteralPath (Join-Path $env:AMBON_ORDRES 'arret'))) {
    $ordre = Join-Path $env:AMBON_ORDRES ([string]$n + '.ordre')
    if (-not (Test-Path -LiteralPath $ordre)) { Start-Sleep -Milliseconds 100; $attente++; continue }
    $attente = 0
    $n++
    $nom = [IO.File]::ReadAllText($ordre)
    $doc = $null
    try {
      $source = Join-Path $env:AMBON_TRAVAIL $nom
      $doc = $word.Documents.Open($source, $false, $true, $false, 'ambon', $rien, $false, $rien, $rien, 0, $rien, $false, $rien, $rien, $true)
      $doc.ExportAsFixedFormat(($source + '.pdf'), 17, $false, [int]$env:AMBON_OPTIMISER, 0, 1, 1, 0, $true, $true, 0, $true, $true, $false)
      $etat = 'OK '
    } catch { $etat = 'KO ' }
    if ($doc -ne $null) { try { $doc.Close([ref]0) } catch { } }
    Dire ($etat + $nom)
  }
} finally {
  # Un document ouvert ici par l'utilisateur pendant la conversion ne doit jamais être perdu : on lui laisse Word.
  $reste = 0
  try { $reste = @($word.Documents | Where-Object { -not $_.FullName.StartsWith($env:AMBON_TRAVAIL) }).Count } catch { }
  if ($reste -gt 0) { $word.Visible = $true; $word.DisplayAlerts = -1 } else { try { $word.Quit([ref]0) } catch { } }
  try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch { }
}
`;

const optionsPdf = (ppp: number) =>
  JSON.stringify({
    UseLosslessCompression: { type: 'boolean', value: 'false' },
    Quality: { type: 'long', value: ppp > 150 ? '88' : '75' },
    ReduceImageResolution: { type: 'boolean', value: 'true' },
    MaxImageResolution: { type: 'long', value: String(ppp) },
  });

/** Programme lancé par Ambon, avec ce qu'il écrit. */
class Processus {
  texte = '';
  fini = false;
  private p: ChildProcess;
  private reveils = new Set<() => void>();

  constructor(programme: string, args: string[], env: Record<string, string> = {}) {
    this.p = spawn(programme, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], detached: !windows });
    this.p.stdout!.on('data', (d: Buffer) => {
      this.texte += d.toString('latin1');
      this.reveiller();
    });
    const terminer = () => {
      this.fini = true;
      this.reveiller();
    };
    this.p.on('error', terminer);
    this.p.on('close', terminer);
  }

  private reveiller() {
    for (const f of [...this.reveils]) f();
  }

  /** Attend la fin du programme. */
  attendreFin(delai: number) {
    return this.attendre(/(?!)/, delai);
  }

  /** Attend que le motif soit écrit ; null si le programme s'arrête avant. Passé le délai, il est arrêté. */
  attendre(motif: RegExp, delai: number): Promise<RegExpExecArray | null> {
    return new Promise((ok) => {
      const minuterie = setTimeout(() => {
        this.tuer();
        rendre(null);
      }, delai);
      const rendre = (r: RegExpExecArray | null) => {
        clearTimeout(minuterie);
        this.reveils.delete(verifier);
        ok(r);
      };
      const verifier = () => {
        const r = motif.exec(this.texte);
        if (r || this.fini) rendre(r);
      };
      this.reveils.add(verifier);
      verifier();
    });
  }

  /** Arrêt forcé. Seul le Word démarré par Ambon est fermé, jamais celui de l'utilisateur. */
  tuer() {
    const pid = this.p.pid;
    if (!pid || this.fini) return;
    if (!windows) {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        /* déjà terminé */
      }
      return;
    }
    const pidWord = /^PID (\d+)/m.exec(this.texte)?.[1];
    for (const x of [String(pid), pidWord]) if (x) spawn('taskkill.exe', ['/PID', x, '/T', '/F'], { windowsHide: true, stdio: 'ignore', detached: true }).unref();
  }
}

/** Un lot de conversions, qu'on peut arrêter. */
export class Convertisseur {
  private dossier = '';
  private numero = 0;
  private enCours: Processus | null = null;
  private word: { p: Processus; ordres: string; n: number } | null = null;
  arrete = false;

  /** `scriptWord` n'est remplacé que par les essais. */
  constructor(
    private moteurs: Moteur[],
    private scriptWord = SCRIPT_WORD,
    private delai = DELAI_FICHIER,
    /** Finesse maximale des images, en points par pouce. */
    private ppp = 150,
  ) {}

  /** Convertit un document ; renvoie le PDF et le logiciel utilisé, ou null si aucun n'y arrive. */
  async convertir(contenu: Uint8Array, extension: string): Promise<{ pdf: Buffer; outil: string } | null> {
    this.dossier ||= await fs.mkdtemp(path.join(os.tmpdir(), 'ambon-archives-'));
    // Réécrit plutôt que copié : la copie ne garde pas la marque « venu d'Internet », qui bloquerait Word en mode protégé.
    const nom = `${++this.numero}.${extension}`;
    const copie = path.join(this.dossier, nom);
    const sortie = `${copie}.pdf`;
    await fs.writeFile(copie, contenu);
    try {
      for (const m of [...this.moteurs]) {
        if (this.arrete) return null;
        if (m.nom === 'Word') await this.avecWord(nom);
        else await this.avecLibreOffice(m.programme, copie, sortie);
        const pdf = await fs.readFile(sortie).catch(() => null);
        if (pdf && estPdf(pdf)) return { pdf, outil: m.nom };
      }
      return null;
    } finally {
      for (const f of [copie, sortie]) await fs.rm(f, { force: true, maxRetries: 3 }).catch(() => undefined);
    }
  }

  private async avecWord(nom: string) {
    if (!this.word || this.word.p.fini) {
      const ordres = await fs.mkdtemp(path.join(this.dossier, 'ordres-'));
      const p = new Processus('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', this.scriptWord], { AMBON_TRAVAIL: this.dossier, AMBON_ORDRES: ordres, AMBON_OPTIMISER: this.ppp > 150 ? '0' : '1' });
      this.word = { p, ordres, n: 0 };
    }
    const w = this.word;
    this.enCours = w.p;
    const ordre = path.join(w.ordres, `${++w.n}.ordre`);
    // Écrit à côté puis renommé : le script ne lit jamais un ordre incomplet.
    await fs.writeFile(`${ordre}.tmp`, nom);
    await fs.rename(`${ordre}.tmp`, ordre);
    const r = await w.p.attendre(new RegExp(`^(ABSENT|(OK|KO) ${nom.replace('.', '\\.')})\\r?$`, 'm'), this.delai);
    // Word annoncé par Windows mais impossible à démarrer : inutile de réessayer pour chaque fichier.
    if (r?.[1] === 'ABSENT') this.moteurs = this.moteurs.filter((m) => m.nom !== 'Word');
    this.enCours = null;
  }

  private async avecLibreOffice(programme: string, copie: string, sortie: string) {
    // Profil à part : la conversion marche même si LibreOffice est déjà ouvert.
    const profil = pathToFileURL(path.join(this.dossier, 'profil')).href;
    const p = new Processus(programme, [`-env:UserInstallation=${profil}`, '--headless', '--norestore', '--convert-to', `pdf:writer_pdf_Export:${optionsPdf(this.ppp)}`, '--outdir', this.dossier, copie]);
    this.enCours = p;
    await p.attendreFin(this.delai);
    this.enCours = null;
    await fs.rename(copie.replace(/\.[^.]+$/, '.pdf'), sortie).catch(() => undefined);
  }

  /** `immediat` à la fermeture d'Ambon ; sinon le fichier en cours se termine. */
  arreter(immediat = false) {
    this.arrete = true;
    if (!immediat) return;
    this.enCours?.tuer();
    this.word?.p.tuer();
  }

  /** À appeler à la fin du lot : ferme Word et efface les copies. */
  async terminer() {
    if (this.word && !this.word.p.fini) {
      await fs.writeFile(path.join(this.word.ordres, 'arret'), '').catch(() => undefined);
      await this.word.p.attendreFin(20_000);
    }
    this.word = null;
    if (this.dossier) await fs.rm(this.dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
    this.dossier = '';
  }
}

export const estPdf = (b: Uint8Array) => Buffer.from(b.subarray(0, 1024)).includes('%PDF-');

/** Un .docx chiffré n'est plus une archive zip : c'est un ancien conteneur Microsoft avec un flux « EncryptedPackage ». */
export const estProtege = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && Buffer.from(b).includes(Buffer.from('EncryptedPackage', 'utf16le'));
