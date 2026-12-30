// Test de fumée de l'application Electron : démarrage, export PDF d'impression, PDF léger et PNG par le vrai processus principal.
// Usage (Linux sans écran) : xvfb-run -a node scripts/test-electron.mjs
import { createRequire } from 'node:module';
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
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
// Une note enregistrée dans la base, insérée dans le livret : elle doit sortir dans les exports et dans la sauvegarde.
const texteNote = 'Complément imprimable venu des notes.';
await page.evaluate((contenu) => window.ambonBdd.enregistrer('notes', { id: 'note_test', titre: 'Note de test', type: 'Extrait', contenu, favori: false, etiquettes: ['essai'], cree: '2026-12-24T10:00:00.000Z', modifie: '' }), texteNote);
await page.getByRole('button', { name: '+ Texte' }).click();
await page.waitForTimeout(200);
// Écriture sur la page : le bloc vide sélectionné est rempli par la note choisie dans le volet.
await page.locator('.rail [data-volet="notes"]').click();
await page.locator('.ligne-choix', { hasText: 'Note de test' }).click();
await page.waitForTimeout(400);
// Menu du clic droit dans la vraie application : « Coller » lit le presse-papiers du système.
await app.evaluate(({ clipboard }) => clipboard.writeText('collé par le menu '));
await page.locator('.planche .bloc .corps p').first().click({ button: 'right' });
await page.locator('.menu-contextuel').getByRole('menuitem', { name: 'Coller' }).click();
await page.waitForTimeout(400);
const colle = await page.evaluate(() => window.__ambon.livret().blocs.some((b) => b.texte.includes('collé par le menu')));
console.log('Menu : coller', colle);
if (!colle) process.exitCode = 1;
await page.keyboard.press('Control+Z');
// Titre avec courbure, relief et dégradé : il doit sortir à l'identique dans les trois exports.
await page.evaluate(() => window.__ambon.modifier((l) => Object.assign(l.blocs.find((b) => b.type === 'titre'), { titre: 'Dimanche\nde la Pentecôte', effets: { courbure: 90, relief: true, degrade: 'bordeaux' } })));
await page.waitForTimeout(300);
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
  await window.ambonBdd.enregistrer('chants', { id: 'chant_test', titre: 'Chant de test', refrain: '', couplets: [], moments: [], temps: [], utilisations: [], favori: false, etiquettes: [], cree: '', modifie: '' });
  const chants = await window.ambonBdd.lister('chants');
  const livrets = await window.ambonBdd.lister('livrets');
  const sauvegarde = await window.ambonBdd.sauvegarder();
  return { chants: chants.length, livrets: livrets.length, sauvegarde, emplacement: await window.ambonBdd.emplacement() };
});
const { DatabaseSync } = await import('node:sqlite');
const copieComplete = new DatabaseSync(bdd.sauvegarde, { readOnly: true });
const noteSauvee = JSON.parse(copieComplete.prepare(`SELECT json FROM notes WHERE id = 'note_test'`).get()?.json ?? '{}');
copieComplete.close();
const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
const pdfAvecNote = [];
for (const f of (await readdir(dossier)).filter((x) => x.endsWith('.pdf'))) {
  const doc = await getDocument({ data: new Uint8Array(await readFile(path.join(dossier, f))), verbosity: 0 }).promise;
  let texte = '';
  for (let i = 1; i <= doc.numPages; i++) texte += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join('');
  if (texte.replace(/\s+/g, '').includes(texteNote.replace(/\s+/g, ''))) pdfAvecNote.push(f);
}
console.log('Note : sauvegardée', noteSauvee.contenu === texteNote, '; présente dans', JSON.stringify(pdfAvecNote));
if (noteSauvee.contenu !== texteNote || pdfAvecNote.length !== 2) process.exitCode = 1;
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

// Base d'une version précédente : copie intacte, puis retrait des champs abandonnés (droits, source, auteurs, cote), une seule fois.
const ancienne = path.join(dossier, 'ancienne', 'ambon.sqlite');
await mkdir(path.dirname(ancienne));
const avant = {
  chants: { id: 'c', titre: 'Chant', refrain: 'R', couplets: ['un'], auteurs: 'A', cote: 'X', moments: [], temps: [], source: 'Recueil', droits: 'autorise', utilisations: ['2026-01-01'], favori: true, etiquettes: ['e'], cree: 'c', modifie: 'm' },
  textes: { id: 't', titre: 'Texte', type: 'Lecture', contenu: 'Texte', reference: '', annee: '', temps: [], source: '© Test', droits: 'attente', favori: false, etiquettes: [], cree: 'c', modifie: 'm' },
  images: { id: 'perso_1', titre: 'Logo', source: 'Paroisse', auteur: 'P', licence: 'L', statutDroits: 'autorise', theme: [], usage: ['logo'], ratio: 1, donnees: 'data:,' },
  livrets: { id: 'l', titre: 'Livret', categorie: '', paroisse: '', date: '', statut: 'brouillon', modele: false, favori: false, etiquettes: [], cree: 'c', modifie: 'm', derniereOuverture: '', livret: { version: 1, id: 'x', titre: 'L', pages: 4, encart: false, reglages: { espacement: 1, echelleImages: 1, taillePolice: 11 }, blocs: [{ id: 'b', type: 'texte', titre: 'T', texte: 'Mot', colonnes: 1, images: [], source: 'S', droits: 'libre', auteurs: 'A', cote: 'X' }] } },
};
const bd = new DatabaseSync(ancienne);
bd.exec(`CREATE TABLE meta (cle TEXT PRIMARY KEY, valeur TEXT); INSERT INTO meta VALUES ('version_schema', '1');`);
for (const [c, f] of Object.entries(avant)) {
  bd.exec(`CREATE TABLE ${c} (id TEXT PRIMARY KEY, json TEXT NOT NULL, modifie TEXT NOT NULL DEFAULT (datetime('now')))`);
  bd.prepare(`INSERT INTO ${c} (id, json) VALUES (?, ?)`).run(f.id, JSON.stringify(f));
}
bd.close();
const lancer = async () => {
  const a = await electron.launch({ executablePath: require('electron'), args: ['.', '--no-sandbox'], env: { ...process.env, LC_ALL: 'C.UTF-8', AMBON_DEMO: '', AMBON_BASE: ancienne } });
  const p = await a.firstWindow();
  await p.waitForSelector('body[data-pret="1"]', { timeout: 30000 });
  await p.waitForTimeout(300);
  const r = await p.evaluate(async () => {
    const lus = {};
    for (const c of ['chants', 'textes', 'images', 'livrets']) [lus[c]] = await window.ambonBdd.lister(c);
    return { lus, message: document.querySelector('.modale')?.textContent ?? '' };
  });
  await a.close();
  return r;
};
const attendu = structuredClone(avant);
for (const f of [attendu.chants, attendu.textes, attendu.livrets.livret.blocs[0]]) (delete f.source, delete f.droits, delete f.auteurs, delete f.cote);
delete attendu.images.statutDroits;
const premier = await lancer();
const second = await lancer();
const copies = await readdir(path.join(path.dirname(ancienne), 'sauvegardes'));
const copie = new DatabaseSync(path.join(path.dirname(ancienne), 'sauvegardes', copies[0]), { readOnly: true });
const intacte = Object.entries(avant).every(([c, f]) => copie.prepare(`SELECT json FROM ${c}`).get().json === JSON.stringify(f));
copie.close();
const migration = {
  champsRetires: JSON.stringify(premier.lus) === JSON.stringify(attendu),
  copieIntacte: intacte,
  uneSeuleCopie: copies.length === 1,
  message: premier.message.includes(copies[0]) && !second.message.includes('copie'),
  stable: JSON.stringify(second.lus) === JSON.stringify(attendu),
};
console.log('Migration :', JSON.stringify(migration));
if (!Object.values(migration).every(Boolean)) process.exitCode = 1;

for (const f of await readdir(dossier)) console.log(`${f}  ${(await stat(path.join(dossier, f))).size} octets`);
