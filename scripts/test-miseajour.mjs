// Test de la mise à jour depuis l'application, avec un faux serveur de versions au format electron-builder (latest.yml).
// Couvre : version plus ancienne, vérification quotidienne, version ignorée, hors ligne, empreinte fausse refusée,
// téléchargement vérifié, parcours dans l'interface et sauvegarde de la base avant installation.
// L'installeur NSIS lui-même n'est pas lancé (Windows seulement).
// Usage (Linux sans écran) : npm run build && xvfb-run -a node scripts/test-miseajour.mjs
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const dossier = path.resolve('test-output', 'miseajour');
const versionActuelle = require('../package.json').version;
await rm(dossier, { recursive: true, force: true });
await mkdir(dossier, { recursive: true });

// ---------- Faux serveur de versions ----------
const installeur = randomBytes(1_500_000);
const empreinte = createHash('sha512').update(installeur).digest('base64');
const fausse = createHash('sha512').update('autre chose').digest('base64');
let telechargements = 0;
let mode = 'ancienne'; // ancienne | nouvelle | fausse | hors-ligne

function latestYml() {
  const version = mode === 'ancienne' ? '0.1.0' : '9.9.9';
  const sha = mode === 'fausse' ? fausse : empreinte;
  const fichier = `Ambon-installation-${version}.exe`;
  return [
    `version: ${version}`,
    'files:',
    `  - url: ${fichier}`,
    `    sha512: ${sha}`,
    `    size: ${installeur.length}`,
    `path: ${fichier}`,
    `sha512: ${sha}`,
    `releaseDate: '2026-12-18T12:00:00.000Z'`,
    `releaseNotes: '<p>Nouveautés de test &amp; corrections</p><script>alert(1)</script>'`,
    '',
  ].join('\n');
}

const serveur = createServer((req, res) => {
  if (mode === 'hors-ligne') return req.socket.destroy();
  if (/^\/latest(-linux)?\.yml/.test(req.url)) return res.end(latestYml());
  if (req.url.endsWith('.exe')) {
    telechargements++;
    res.setHeader('Content-Length', installeur.length);
    return res.end(installeur);
  }
  res.statusCode = 404;
  res.end();
});
await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${serveur.address().port}/`;

// ---------- Application ----------
const profil = path.join(dossier, 'profil');
await mkdir(path.join(dossier, 'base'), { recursive: true });
const app = await electron.launch({
  executablePath: require('electron'),
  args: ['.', '--no-sandbox', `--user-data-dir=${profil}`],
  env: { ...process.env, AMBON_MAJ_URL: url, AMBON_DEMO: '1', AMBON_EXPORT_AUTO: dossier, AMBON_BASE: path.join(dossier, 'base', 'ambon.sqlite'), XDG_CACHE_HOME: path.join(dossier, 'cache') },
});
const page = await app.firstWindow();
await page.waitForSelector('body[data-pret="1"]', { timeout: 30000 });

let echecs = 0;
function verifier(nom, condition, detail = '') {
  console.log(`${condition ? 'OK   ' : 'ÉCHEC'} ${nom}${detail ? ` : ${detail}` : ''}`);
  if (!condition) echecs++;
}
const maj = (fn, ...a) => page.evaluate(([f, args]) => window.ambonMaj[f](...args), [fn, a]);
const reglagesFichier = path.join(profil, 'miseajour.json');

// 1. Vérification au démarrage (version publiée plus ancienne) : aucune fenêtre, date notée.
await page.waitForTimeout(1500);
verifier('vérification au démarrage notée', existsSync(reglagesFichier) && !!JSON.parse(readFileSync(reglagesFichier, 'utf8')).derniereVerification);
verifier('aucune proposition pour une version plus ancienne', (await page.locator('.modale').count()) === 0);
verifier('version 0.1.0 publiée : à jour', (await maj('verifier', true)).statut === 'a-jour');

// 2. Au plus une fois par jour.
mode = 'nouvelle';
verifier('deuxième vérification automatique du jour ignorée', (await maj('verifier', false)).statut === 'pas-maintenant');

// 3. Version ignorée : pas de proposition automatique, mais recherche manuelle possible.
await maj('ignorer', '9.9.9');
writeFileSync(reglagesFichier, JSON.stringify({ ...JSON.parse(readFileSync(reglagesFichier, 'utf8')), derniereVerification: '' }));
verifier('version ignorée : pas de proposition automatique', (await maj('verifier', false)).statut === 'pas-maintenant');
const manuelle = await maj('verifier', true);
verifier('version ignorée : proposée sur demande', manuelle.statut === 'disponible' && manuelle.version === '9.9.9', JSON.stringify(manuelle).slice(0, 160));
verifier('notes en texte, sans balises', manuelle.notes === 'Nouveautés de test & corrections', JSON.stringify(manuelle.notes));

// 4. Réglage automatique désactivé.
await maj('definirAuto', false);
writeFileSync(reglagesFichier, JSON.stringify({ ...JSON.parse(readFileSync(reglagesFichier, 'utf8')), derniereVerification: '', ignoree: '' }));
verifier('vérification automatique désactivée', (await maj('verifier', false)).statut === 'pas-maintenant');
await maj('definirAuto', true);

// 5. Hors ligne : silencieux au démarrage, message sur demande.
mode = 'hors-ligne';
writeFileSync(reglagesFichier, JSON.stringify({ ...JSON.parse(readFileSync(reglagesFichier, 'utf8')), derniereVerification: '' }));
verifier('hors ligne au démarrage : silencieux', (await maj('verifier', false)).statut === 'pas-maintenant');
const horsLigne = await maj('verifier', true);
verifier('hors ligne sur demande : message', horsLigne.statut === 'erreur' && /injoignable|échoué/.test(horsLigne.message), horsLigne.message);

// 6. Empreinte fausse : fichier refusé.
mode = 'fausse';
verifier('version avec empreinte fausse proposée', (await maj('verifier', true)).statut === 'disponible');
const refus = await maj('telecharger');
verifier('empreinte fausse refusée', !refus.ok && /empreinte/.test(refus.message), refus.message);
verifier('pas de redémarrage sans téléchargement valide', (await maj('redemarrer')) === null);

// 7. Parcours complet dans l'interface : À propos, recherche, téléchargement, redémarrage.
mode = 'nouvelle';
await page.click('button[aria-label="À propos"]');
verifier('réglage automatique affiché', (await page.locator('.reglage-maj input').isChecked()) === true);
await page.click('text=Rechercher une mise à jour');
await page.waitForSelector('.modale h2:text("Mise à jour disponible")', { timeout: 10000 });
const textePropose = await page.locator('.modale').innerText();
verifier('proposition : versions affichées', textePropose.includes('9.9.9') && textePropose.includes(versionActuelle));
verifier('proposition : notes sans script', (await page.locator('.notes-maj script').count()) === 0);
const cliquer = (nom) => page.locator('.modale').last().getByRole('button', { name: nom, exact: true }).click();
const attendreFenetre = (titre) => page.locator('.modale h2', { hasText: titre }).waitFor({ timeout: 20000 });
await cliquer('Mettre à jour');
await attendreFenetre('Sauvegarder avant la mise à jour ?');
await page.screenshot({ path: path.join(dossier, '01-sauvegarder.png') });
// 7 a. Sauvegarde impossible : la mise à jour ne commence pas et la sauvegarde précédente reste.
const copieTout = path.join(dossier, `Ambon sauvegarde ${new Date().toISOString().slice(0, 10)}.sqlite`);
writeFileSync(copieTout, 'sauvegarde précédente');
await mkdir(`${copieTout}.en-cours/occupe`, { recursive: true });
telechargements = 0;
await cliquer('Sauvegarder puis mettre à jour');
await attendreFenetre('Sauvegarde impossible');
await page.waitForTimeout(500);
verifier('sauvegarde impossible : rien n’est téléchargé', telechargements === 0 && (await page.locator('.modale').count()) === 1);
verifier('sauvegarde impossible : la copie précédente reste', readFileSync(copieTout, 'utf8') === 'sauvegarde précédente');
await rm(`${copieTout}.en-cours`, { recursive: true });
await cliquer('Fermer');
// 7 b. Emplacement non choisi : la fenêtre reste, rien ne commence. Puis « Annuler ».
const relancer = async () => {
  await page.click('button[aria-label="À propos"]');
  await cliquer('Rechercher une mise à jour');
  await attendreFenetre('Mise à jour disponible');
  await cliquer('Mettre à jour');
  await attendreFenetre('Sauvegarder avant la mise à jour ?');
};
await relancer();
await app.evaluate(({ dialog }) => {
  globalThis.dossierAuto = process.env.AMBON_EXPORT_AUTO;
  delete process.env.AMBON_EXPORT_AUTO;
  dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
});
await cliquer('Sauvegarder puis mettre à jour');
await page.waitForTimeout(500);
verifier('emplacement non choisi : la fenêtre reste, rien n’est téléchargé', telechargements === 0 && (await page.locator('.modale h2').innerText()) === 'Sauvegarder avant la mise à jour ?');
await cliquer('Annuler');
await page.waitForTimeout(300);
verifier('Annuler : rien n’est téléchargé', telechargements === 0 && (await page.locator('.modale').count()) === 0);
await app.evaluate(() => void (process.env.AMBON_EXPORT_AUTO = globalThis.dossierAuto));
// 7 c. Sauvegarde réussie, modification toute récente du livret ouvert comprise, puis téléchargement.
await relancer();
await page.evaluate(() => window.__ambon.modifier((l) => (l.blocs[0].sousTitre = 'Modifié juste avant')));
await cliquer('Sauvegarder puis mettre à jour');
await attendreFenetre('Redémarrage nécessaire');
const { DatabaseSync } = await import('node:sqlite');
const copie = new DatabaseSync(copieTout, { readOnly: true });
verifier('sauvegarde complète avant téléchargement, livret ouvert compris', telechargements === 1 && copie.prepare('SELECT json FROM livrets').all().some((x) => x.json.includes('Modifié juste avant')));
copie.close();
await page.screenshot({ path: path.join(dossier, '02-redemarrer.png') });
// 7 d. « Plus tard » : un bouton reste dans l'en-tête. Puis redémarrage, travail en cours enregistré.
await cliquer('Plus tard');
await page.screenshot({ path: path.join(dossier, '03-bouton.png') });
await page.evaluate(() => window.__ambon.modifier((l) => (l.blocs[0].sousTitre = 'Modifié avant redémarrage')));
await page.getByRole('button', { name: 'Redémarrer pour terminer la mise à jour' }).click();
await cliquer('Redémarrer maintenant');
await page.waitForTimeout(1500);
verifier('livret ouvert enregistré avant le redémarrage', JSON.stringify(await page.evaluate(() => window.ambonBdd.lister('livrets'))).includes('Modifié avant redémarrage'));
const sauvegardes = path.join(dossier, 'base', 'sauvegardes');
const fichiers = existsSync(sauvegardes) ? readdirSync(sauvegardes) : [];
verifier('base copiée avant installation', fichiers.includes(`avant-maj-${versionActuelle}.sqlite`), fichiers.join(', '));

await app.close();
serveur.close();
console.log(echecs ? `${echecs} échec(s)` : 'Tous les contrôles sont passés.');
process.exitCode = echecs ? 1 : 0;
