// Test de fumée de l'application Electron : démarrage, export PDF d'impression, PDF léger et PNG par le vrai processus principal.
// Usage (Linux sans écran) : xvfb-run -a node scripts/test-electron.mjs
import { createRequire } from 'node:module';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const dossier = path.resolve('test-output', 'electron');
await rm(dossier, { recursive: true, force: true });
await mkdir(dossier, { recursive: true });

const app = await electron.launch({
  executablePath: require('electron'),
  args: ['.', '--no-sandbox'],
  env: { ...process.env, LC_ALL: 'C.UTF-8', AMBON_DEMO: '1', AMBON_EXPORT_AUTO: dossier, AMBON_BASE: path.join(dossier, 'test.sqlite') },
});
const page = await app.firstWindow();
await page.waitForSelector('body[data-pret="1"]', { timeout: 30000 });
for (const type of ['pdf-impression', 'pdf-leger', 'png']) {
  await page.evaluate(async (t) => {
    await window.__ambon.preparerImpression(t);
    const racine = document.getElementById('impression');
    if (t === 'png') await window.ambon.exporterPng({ pages: Array.from(racine.querySelectorAll('.page')).map((p) => p.outerHTML), nom: 'test', base: location.href });
    else await window.ambon.exporterPdf({ type: t, nom: 'test' });
    document.body.classList.remove('mode-impression');
  }, type);
}
// Base SQLite : enregistrement, relecture, sauvegarde complète.
const bdd = await page.evaluate(async () => {
  await window.ambonBdd.enregistrer('chants', { id: 'chant_test', titre: 'Chant de test', refrain: '', couplets: [], auteurs: '', cote: '', moments: [], temps: [], source: '', droits: 'libre', utilisations: [], favori: false, etiquettes: [], cree: '', modifie: '' });
  const chants = await window.ambonBdd.lister('chants');
  const livrets = await window.ambonBdd.lister('livrets');
  const sauvegarde = await window.ambonBdd.sauvegarder();
  return { chants: chants.length, livrets: livrets.length, sauvegarde, emplacement: await window.ambonBdd.emplacement() };
});
console.log('Base SQLite :', JSON.stringify(bdd));
if (bdd.chants !== 1 || bdd.livrets < 1 || !bdd.sauvegarde) process.exitCode = 1;
// Lot de fiches : une fiche refusée annule tout le lot.
const lot = await page.evaluate(async () => {
  const essayer = (fiches) => window.ambonBdd.enregistrerLot(fiches.map((fiche) => ({ collection: 'textes', fiche }))).then(() => 'fait', () => 'refusé');
  const refuse = await essayer([{ id: 'a' }, {}]);
  const apresRefus = (await window.ambonBdd.lister('textes')).length;
  const accepte = await essayer([{ id: 'a', titre: 'A' }, { id: 'b', titre: 'B' }]);
  return { refuse, apresRefus, accepte, apres: (await window.ambonBdd.lister('textes')).length };
});
console.log('Lot en une transaction :', JSON.stringify(lot));
if (lot.refuse !== 'refusé' || lot.apresRefus !== 0 || lot.accepte !== 'fait' || lot.apres !== 2) process.exitCode = 1;

// Import Word et PDF dans la vraie application (interface chargée depuis le disque, lecteur de PDF dans son propre fil).
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
await page.locator('.entete nav a', { hasText: 'Chants' }).click();
await page.getByRole('button', { name: 'Importer Word ou PDF' }).click();
const choix = page.waitForEvent('filechooser');
await page.locator('.modale').getByRole('button', { name: 'Fichiers', exact: true }).click();
const fixtures = path.resolve('scripts/fixtures/import');
await (await choix).setFiles(['Chant d_essai à lignes vides.docx', 'Chant en PDF.pdf'].map((f) => path.join(fixtures, f)));
await page.waitForSelector('.ecran-import');
// « Ouvrir le fichier d'origine » : le bon chemin arrive au système, rien ne s'ouvre pendant le test.
await app.evaluate(({ shell }) => {
  shell.openPath = async (c) => ((globalThis.ouvert = c), '');
});
await page.getByRole('button', { name: 'Ouvrir le fichier d’origine' }).click();
await page.waitForTimeout(200);
const ouvert = await app.evaluate(() => globalThis.ouvert);
await page.locator('.ecran-import .barre-outils button.principal').click();
await page.locator('.modale h2', { hasText: 'Import terminé' }).waitFor();
const importes = (await page.evaluate(() => window.ambonBdd.lister('chants'))).filter((c) => c.importe).map((c) => `${c.titre} (${c.couplets.length} couplets)`);
console.log('Import :', JSON.stringify(importes), '; fichier ouvert :', ouvert, erreurs.length ? `; erreurs : ${erreurs.join(' | ')}` : '');
if (importes.length !== 2 || !importes.every((x) => x.endsWith('(2 couplets)')) || ouvert !== path.join(fixtures, 'Chant d_essai à lignes vides.docx') || erreurs.length) process.exitCode = 1;
await app.close();
for (const f of await readdir(dossier)) console.log(`${f}  ${(await stat(path.join(dossier, f))).size} octets`);
