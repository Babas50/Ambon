// Test de fumée de l'application Electron : démarrage, export PDF d'impression, PDF léger et PNG par le vrai processus principal.
// Usage (Linux sans écran) : xvfb-run -a node scripts/test-electron.mjs
import { createRequire } from 'node:module';
import { mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const dossier = path.resolve('test-output', 'electron');
await mkdir(dossier, { recursive: true });

const app = await electron.launch({
  executablePath: require('electron'),
  args: ['.', '--no-sandbox'],
  env: { ...process.env, AMBON_DEMO: '1', AMBON_EXPORT_AUTO: dossier },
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
await app.close();
for (const f of await readdir(dossier)) console.log(`${f}  ${(await stat(path.join(dossier, f))).size} octets`);
