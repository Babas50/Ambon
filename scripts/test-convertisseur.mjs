// « Convertir Word en PDF » dans la vraie application, et mise en place du moteur avec un faux serveur.
// Usage (Linux sans écran) : xvfb-run -a npm run test:convertisseur  (LibreOffice et python-docx doivent être installés)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const { preparerMoteur, dossierProgrammes } = require(path.resolve('dist-electron/moteur.js'));
const sortie = path.resolve('test-output/convertisseur');
await rm(sortie, { recursive: true, force: true });
const livrets = path.join(sortie, 'Mes livrets');
execFileSync('python3', ['scripts/generer_fixtures_conversion.py', livrets]);
execFileSync('soffice', ['--headless', `-env:UserInstallation=file://${sortie}/profil`, '--convert-to', 'doc', '--outdir', livrets, path.join(livrets, 'Planning.docx')], { stdio: 'ignore' });

const echecs = [];
const verifier = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
};

// ---------- Mise en place du moteur ----------
{
  const contenu = Buffer.alloc(3_000_000, 'moteur');
  const serveur = http.createServer((q, r) => {
    if (q.url === '/absent') return r.writeHead(404).end();
    r.writeHead(200, { 'content-length': contenu.length });
    if (q.url === '/coupe') return r.write(contenu.subarray(0, 1000), () => r.destroy());
    if (q.url === '/lent') return r.write(contenu.subarray(0, 1000));
    r.end(contenu);
  });
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  const url = (c) => `http://127.0.0.1:${serveur.address().port}/${c}`;
  const racine = path.join(sortie, 'moteur');
  const essayer = async (chemins, { empreinte = createHash('sha256').update(contenu).digest('hex'), signal = new AbortController().signal, extraire = async (_msi, d) => void (await Promise.all(['program', 'System64', 'Fonts'].map((x) => mkdir(path.join(d, x), { recursive: true })))), vues = [] } = {}) => {
    await rm(racine, { recursive: true, force: true });
    const source = { version: '1.2.3', taille: contenu.length, empreinte, adresses: chemins.map(url) };
    const erreur = await preparerMoteur({ racine, telecharger: fetch, signal, surProgression: (p) => vues.push(p), source, extraire }).then(() => null, (e) => e);
    return { erreur, pret: existsSync(dossierProgrammes(racine, '1.2.3')), restes: await readdir(racine) };
  };
  const avertir = console.warn;
  const signaler = console.error;
  console.warn = console.error = () => undefined;
  const vues = [];
  const bon = await essayer(['absent', 'coupe', 'bon'], { vues });
  verifier(bon.pret && bon.restes.join() === '1.2.3', 'moteur : adresse absente puis coupure, la suivante est essayée ; rien d’autre ne reste');
  verifier(vues.some((v) => v.etape === 'extraction') && vues.some((v) => v.recus === contenu.length), 'moteur : progression annoncée');
  const faux = await essayer(['bon'], { empreinte: 'autre', extraire: () => verifier(false, 'un fichier inattendu ne doit pas être déplié') });
  verifier(!faux.pret && !faux.restes.length && faux.erreur?.message.includes('pas celui attendu'), 'moteur : fichier inattendu refusé et effacé');
  const casse = await essayer(['bon'], { extraire: async () => Promise.reject(new Error('disque plein')) });
  verifier(!casse.pret && !casse.restes.length && casse.erreur?.message.includes('3 Go'), 'moteur : échec de mise en place expliqué');
  const hors = await essayer(['absent']);
  verifier(!hors.pret && hors.erreur?.message.includes('connexion'), 'moteur : hors ligne expliqué');
  const c = new AbortController();
  setTimeout(() => c.abort(), 300);
  const annule = await essayer(['lent', 'bon'], { signal: c.signal });
  verifier(!annule.pret && !annule.restes.length && c.signal.aborted, 'moteur : annulation sans reste');
  console.warn = avertir;
  console.error = signaler;
  serveur.closeAllConnections();
  serveur.close();
}

// ---------- Dans Ambon ----------
const empreintes = async () => {
  const l = [];
  for (const f of (await readdir(livrets, { recursive: true })).sort()) {
    const c = path.join(livrets, f);
    if (!f.startsWith('PDF allégés') && (await stat(c)).isFile()) l.push(`${f} ${createHash('sha256').update(await readFile(c)).digest('hex')} ${(await stat(c)).mtimeMs}`);
  }
  return l.join('\n');
};
const avant = await empreintes();
const lancer = async (env = {}) => {
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env: { ...process.env, LC_ALL: 'C.UTF-8', AMBON_DEMO: '', AMBON_EXPORT_AUTO: sortie, AMBON_MOTEUR: path.join(sortie, 'aucun'), AMBON_BASE: path.join(sortie, 'test.sqlite'), ...env } });
  const page = await app.firstWindow();
  await page.waitForSelector('body[data-pret="1"]', { timeout: 30000 });
  await page.getByRole('button', { name: 'Convertir Word en PDF' }).click();
  await page.waitForSelector('body[data-ecran="convertisseur"]');
  return { app, page };
};
const donner = async (page, bouton, fichiers) => {
  const choix = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: bouton }).click();
  await (await choix).setFiles(fichiers);
};
const finir = (page) => page.getByRole('button', { name: 'Ouvrir le dossier des PDF' }).waitFor({ timeout: 180000 });

{
  const { app, page } = await lancer({ AMBON_SANS_CONVERTISSEUR: '1' });
  await donner(page, 'Convertir un dossier', livrets);
  await page.locator('.modale h2', { hasText: 'Préparer le moteur' }).waitFor();
  await page.screenshot({ path: path.join(sortie, 'moteur.png') });
  await page.getByRole('button', { name: 'Annuler' }).click();
  verifier(!(await readdir(livrets)).includes('PDF allégés'), 'moteur refusé : rien n’est écrit');
  await app.close();
}

const { app, page } = await lancer();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
await donner(page, 'Convertir un dossier', livrets);
await finir(page);
await page.screenshot({ path: path.join(sortie, 'resultat.png') });
const lignes = await page.locator('.table-conversion tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => td.textContent)));
console.table(lignes);
console.log(await page.locator('.bilan-conversion').innerText());
const ligne = (nom) => lignes.find((l) => l[0] === nom);
verifier(lignes.length === 9, `verrou de Word ignoré, neuf documents traités (${lignes.length})`);
verifier(ligne('Livret plié Noël 24-12-2025.docx')?.[3] === '2' && !ligne('Livret plié Noël 24-12-2025.docx')[4].includes('pages'), 'livret plié : deux pages, comme annoncé');
verifier(ligne('Police absente.docx')?.[4].includes('Gothique Imaginaire') && !ligne('Police absente.docx')[4].includes('Jamais'), 'police absente signalée, police inutilisée ignorée');
verifier(ligne('Modifications suivies.docx')?.[4].includes('3 pages dans Word, 1 dans le PDF') && ligne('Modifications suivies.docx')[4].includes('modifications suivies'), 'écart de pages et modifications suivies signalés');
verifier(ligne('Protégé.docx')?.[4].includes('mot de passe') && ligne('Abîmé.docx')?.[4].startsWith('Échec'), 'document protégé et document abîmé expliqués');
const produits = (await readdir(path.join(livrets, 'PDF allégés'), { recursive: true })).sort();
console.log(produits);
verifier(produits.includes('Planning.pdf') && produits.includes('Planning (2).pdf'), '« Planning.doc » et « Planning.docx » donnent deux PDF');
verifier(produits.includes('Sous-dossier/Recueil de chants, été & automne (n° 1).pdf'), 'sous-dossier et nom difficile conservés');
verifier((await readFile(path.join(livrets, 'PDF allégés', 'Bilan.txt'), 'utf8')).includes('Gothique Imaginaire'), 'bilan écrit');
const taille = async (d, f) => (await stat(path.join(livrets, d, f))).size;
const photo = 'Livret plié Noël 24-12-2025';
verifier((await taille('PDF allégés', `${photo}.pdf`)) * 10 < (await taille('', `${photo}.docx`)), 'PDF au moins dix fois plus léger que le Word à photos');

await page.getByLabel('Qualité des images').selectOption('300');
await donner(page, 'Convertir des fichiers', [path.join(livrets, `${photo}.docx`)]);
await page.locator('.modale').waitFor();
await finir(page);
verifier((await taille('PDF allégés (2)', `${photo}.pdf`)) > (await taille('PDF allégés', `${photo}.pdf`)), 'qualité impression : nouveau dossier, images plus fines');
verifier((await empreintes()) === avant, 'documents d’origine inchangés, dates comprises');
verifier(!erreurs.length, `aucune erreur dans l’interface ${erreurs.join()}`);
await app.close();

if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
