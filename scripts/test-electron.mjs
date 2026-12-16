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
  env: { ...process.env, AMBON_DEMO: '1', AMBON_EXPORT_AUTO: dossier, AMBON_BASE: path.join(dossier, 'test.sqlite') },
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
await app.close();
for (const f of await readdir(dossier)) console.log(`${f}  ${(await stat(path.join(dossier, f))).size} octets`);
