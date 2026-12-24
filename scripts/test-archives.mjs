// Archives des anciens livrets dans la vraie application : dossier Word et PDF, conversion par LibreOffice, ouverture, dépôt.
// Usage (Linux sans écran) : xvfb-run -a npm run test:archives  (LibreOffice doit être installé)

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const sortie = path.resolve('test-output/archives');
await rm(sortie, { recursive: true, force: true });
const livrets = path.join(sortie, 'Anciens livrets');
await mkdir(path.join(livrets, 'Noël 2017'), { recursive: true });
const fixtures = path.resolve('scripts/fixtures/import');

const echecs = [];
const verifier = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
};

// Documents d'essai, sans texte liturgique.
const provisoire = path.join(sortie, 'provisoire');
await mkdir(provisoire);
await writeFile(path.join(provisoire, 'date.txt'), 'Livret d’essai\nDimanche 12 mai 2019\nTexte de remplissage.\n');
await writeFile(path.join(provisoire, 'vieux.txt'), 'Ancien format, sans date.\n');
const soffice = (format, f) => execFileSync('soffice', ['--headless', `-env:UserInstallation=file://${provisoire}/profil`, '--convert-to', format, '--outdir', provisoire, path.join(provisoire, f)], { stdio: 'ignore' });
soffice('docx', 'date.txt');
soffice('doc', 'vieux.txt');
await copyFile(path.join(provisoire, 'date.docx'), path.join(livrets, 'Fête_paroissiale.docx'));
await copyFile(path.join(provisoire, 'vieux.doc'), path.join(livrets, 'Noël 2017', 'Veillée.doc'));
await copyFile(path.join(fixtures, 'Tableau et image.docx'), path.join(livrets, 'Messe du 25 décembre 2018.docx'));
await copyFile(path.join(fixtures, 'Paragraphes.docx'), path.join(livrets, 'Rameaux 14-04-19.docx'));
await copyFile(path.join(fixtures, 'Chant en PDF.pdf'), path.join(livrets, 'Rameaux 14-04-19.pdf'));
await copyFile(path.join(fixtures, 'Abîmé.docx'), path.join(livrets, 'Abîmé.docx'));
await writeFile(path.join(livrets, '~$verrou.docx'), 'x');
await writeFile(path.join(livrets, 'notes.txt'), 'x');
const empreintes = async () => {
  const l = [];
  for (const f of (await readdir(livrets, { recursive: true })).sort()) {
    const c = path.join(livrets, f);
    if ((await stat(c)).isFile()) l.push(`${f} ${createHash('sha256').update(await readFile(c)).digest('hex')} ${(await stat(c)).mtimeMs}`);
  }
  return l.join('\n');
};
const avant = await empreintes();

const lancer = async (env = {}) => {
  const app = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env: { ...process.env, LC_ALL: 'C.UTF-8', AMBON_DEMO: '', AMBON_EXPORT_AUTO: sortie, AMBON_BASE: path.join(sortie, 'test.sqlite'), ...env } });
  const page = await app.firstWindow();
  await page.waitForSelector('body[data-pret="1"]', { timeout: 30000 });
  await page.getByRole('button', { name: /^Archives \(/ }).click();
  await page.waitForSelector('body[data-ecran="archives"]');
  return { app, page };
};
const deposer = async (page, bouton, fichiers) => {
  const choix = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: bouton }).click();
  await (await choix).setFiles(fichiers);
};
const ajouter = async (page) => {
  await page.locator('.modale').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.locator('.modale h2', { hasText: 'Ajout terminé' }).waitFor({ timeout: 120000 });
  const t = await page.locator('.modale').innerText();
  return t;
};
const fermer = (page) => page.locator('.modale').getByRole('button', { name: 'Fermer' }).click();
const lignes = (page) => page.locator('.liste-archives .infos').allInnerTexts();

// Sans convertisseur : message clair, et les PDF restent possibles.
{
  const { app, page } = await lancer({ AMBON_SANS_CONVERTISSEUR: '1', AMBON_BASE: path.join(sortie, 'sans.sqlite') });
  await deposer(page, 'Ajouter un dossier', livrets);
  const m = page.locator('.modale');
  await m.waitFor();
  verifier((await m.innerText()).includes('ni Word ni LibreOffice'), 'aucun convertisseur : message clair');
  await page.screenshot({ path: path.join(sortie, 'sans-convertisseur.png') });
  await m.getByRole('button', { name: 'Ajouter seulement le PDF' }).click();
  await page.locator('.modale h2', { hasText: 'Ajout terminé' }).waitFor();
  await fermer(page);
  verifier((await lignes(page)).length === 1, 'aucun convertisseur : le PDF est ajouté');
  await app.close();
}

const { app, page } = await lancer();
const erreurs = [];
page.on('pageerror', (e) => erreurs.push(e.message));
await deposer(page, 'Ajouter un dossier', livrets);
await page.locator('.modale').waitFor();
const annonce = await page.locator('.modale').innerText();
verifier(annonce.includes('4 documents Word') && annonce.includes('LibreOffice') && annonce.includes('1 PDF') && annonce.includes('1 document Word laissé de côté') && annonce.includes('1 autre fichier ignoré'), 'annonce avant l’ajout');
const bilan = await ajouter(page);
console.log(bilan);
verifier(bilan.includes('4 archives ajoutées') && bilan.includes('1 fichier en échec') && bilan.includes('Abîmé.docx'), 'bilan : quatre ajoutées, un échec');
await page.screenshot({ path: path.join(sortie, 'bilan.png') });
await fermer(page);
const l = await lignes(page);
console.log(l);
verifier(l[0].includes('Fête paroissiale') && l[0].includes('12 mai 2019 (date à vérifier)'), 'date lue dans le document, signalée');
verifier(l[1].includes('14 avril 2019 (date à vérifier)') && l[1].includes('PDF d’origine'), 'PDF gardé tel quel, année à deux chiffres signalée');
verifier(l[2].includes('25 décembre 2018 ·') && l[2].includes('converti par LibreOffice'), 'date lue dans le nom');
verifier(l[3].includes('sans date') && l[3].includes('Noël 2017'), 'ancien .doc converti, sans date inventée');
await page.screenshot({ path: path.join(sortie, 'archives.png') });
await page.getByLabel('Filtrer : Année').selectOption('2017');
verifier((await lignes(page)).length === 1, 'filtre par année, d’après le dossier à défaut de date');
await page.getByLabel('Filtrer : Année').selectOption('');
verifier((await empreintes()) === avant, 'fichiers d’origine inchangés');

// Même dossier une seconde fois : rien en double.
await deposer(page, 'Ajouter un dossier', livrets);
await page.locator('.modale').waitFor();
verifier((await ajouter(page)).includes('4 fichiers déjà dans les archives'), 'second ajout : aucun doublon');
await fermer(page);

// Dépôt d'un dossier à la souris, avec de vrais chemins de fichiers.
const depot = path.join(sortie, 'Dépôt');
await mkdir(path.join(depot, 'Sous'), { recursive: true });
await copyFile(path.join(fixtures, 'Texte en PDF.pdf'), path.join(depot, 'Sous', 'Essai 2020-02-02.pdf'));
const cdp = await page.context().newCDPSession(page);
const zone = await page.locator('.zone-archives').boundingBox();
const data = { items: [], files: [depot], dragOperationsMask: 1 };
for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: zone.x + 200, y: zone.y + zone.height - 40, data });
await page.locator('.modale').waitFor();
verifier((await ajouter(page)).includes('1 archive ajoutée'), 'dossier déposé à la souris');
await fermer(page);
verifier((await lignes(page))[0].includes('Dépôt/Sous'), 'dossier d’origine noté');

// Ouverture : un vrai PDF, avec un nom lisible, est remis au lecteur du système.
await app.evaluate(({ shell }) => {
  shell.openPath = async (c) => ((globalThis.ouvert = c), '');
});
await page.getByRole('button', { name: /^Ouvrir : Messe du 25/ }).click();
await page.waitForTimeout(300);
const ouvert = await app.evaluate(() => globalThis.ouvert);
verifier(path.basename(ouvert ?? '') === 'Livret Messe du 25 décembre 2018.pdf' && (await readFile(ouvert)).subarray(0, 5).toString() === '%PDF-', `ouverture d’un clic (${ouvert})`);

// Modifier, supprimer.
await page.getByRole('button', { name: /^Modifier : Veillée/ }).click();
await page.getByLabel('Date de la célébration').fill('2017-12-24');
await page.locator('.modale').getByRole('button', { name: 'Enregistrer' }).click();
await page.waitForTimeout(200);
verifier((await lignes(page)).at(-1).includes('24 décembre 2017 ·'), 'date complétée à la main');
await page.getByRole('button', { name: /^Supprimer : Fête/ }).click();
await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
await page.waitForTimeout(200);

// Sauvegarde complète : les PDF y sont, celui de l'archive supprimée n'y est plus.
const sauvegarde = await page.evaluate(() => window.ambonBdd.sauvegarder());
await app.close();
const { DatabaseSync } = await import('node:sqlite');
const bd = new DatabaseSync(sauvegarde, { readOnly: true });
const n = bd.prepare('SELECT (SELECT count(*) FROM archives) AS fiches, (SELECT count(*) FROM archives_pdf) AS pdf').get();
bd.close();
verifier(n.fiches === 4 && n.pdf === 4, `« Sauvegarder tout » contient les archives (${JSON.stringify(n)})`);

// Relance : tout est là.
const relance = await lancer();
verifier((await lignes(relance.page)).length === 4, 'archives conservées après redémarrage');
await relance.app.close();
verifier(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? ` : ${erreurs.join(' | ')}` : ''}`);

if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
