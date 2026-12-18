// Test de bout en bout des bibliothèques (Chromium, stockage du navigateur ; même code d'écran que dans l'application).
// Usage : npm run test:biblio  (captures dans test-output/biblio/)

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const racine = path.resolve('dist');
const sortie = path.resolve('test-output', 'biblio');
await mkdir(sortie, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const serveur = createServer(async (req, res) => {
  const chemin = path.join(racine, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!chemin.startsWith(racine)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { 'content-type': types[path.extname(chemin)] ?? 'application/octet-stream' }).end(await readFile(chemin));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => serveur.listen(0, r));
const url = `http://127.0.0.1:${serveur.address().port}/index.html`;

const echecs = [];
const verifier = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
};

const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 920 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  const nav = (nom) => page.locator('.entete nav a', { hasText: nom }).click();
  const capture = (nom) => page.screenshot({ path: path.join(sortie, `${nom}.png`) });
  await capture('01-livrets-vide');

  // Chants : ajout, recherche sans accents, filtre, variante.
  await nav('Chants');
  await page.getByRole('button', { name: 'Ajouter un chant' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Chant d’ÉVEIL de test');
  await page.getByLabel(/^Auteurs/).fill('Auteur Test');
  await page.getByLabel('Cote', { exact: true }).fill('T 00-01');
  await page.locator('fieldset', { hasText: 'Moment de la messe' }).getByLabel('Entrée').check();
  await page.locator('fieldset', { hasText: 'Temps liturgique' }).getByLabel('Avent').check();
  await page.getByLabel('Refrain').fill('Ligne de refrain de test');
  await page.getByLabel('Couplet 1').fill('Ligne un du couplet\nligne deux du couplet');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Ajouter un chant' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Autre chant');
  await page.locator('fieldset', { hasText: 'Moment de la messe' }).getByLabel('Communion').check();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole('searchbox').fill('eveil');
  verifier((await page.locator('.ligne-fiche').count()) === 1, 'recherche « eveil » trouve « ÉVEIL » (accents et majuscules ignorés)');
  await page.getByRole('searchbox').fill('');
  await page.getByLabel('Filtrer : Moment').selectOption('Communion');
  verifier((await page.locator('.ligne-fiche').count()) === 1 && (await page.locator('.ligne-fiche').first().textContent()).includes('Autre chant'), 'filtre par moment de la messe');
  await page.getByLabel('Filtrer : Moment').selectOption('');
  await page.locator('.ligne-fiche', { hasText: 'ÉVEIL' }).click();
  await page.getByRole('button', { name: 'Enregistrer comme variante' }).click();
  await page.waitForTimeout(150);
  verifier((await page.locator('.ligne-fiche').count()) === 3 && (await page.locator('.ligne-fiche', { hasText: '(variante)' }).count()) === 1, 'enregistrement comme variante (l’original reste)');
  await capture('02-chants');

  // Textes : import AELF (réponse de l'API simulée), puis statut des droits.
  const ficheAelf = await readFile(path.resolve('scripts/fixtures/aelf-messe.json'), 'utf8');
  const appelsAelf = [];
  await page.route('https://api.aelf.org/**', (route) => {
    appelsAelf.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: ficheAelf });
  });
  await nav('Textes');
  verifier(await page.getByRole('button', { name: 'Importer depuis l’AELF' }).isEnabled(), 'import AELF activé');
  const importerAelf = async () => {
    await page.getByRole('button', { name: 'Importer depuis l’AELF' }).click();
    await page.getByLabel('Date de la messe').fill('2026-12-20');
    await page.getByLabel('Statut des droits des textes importés').selectOption('autorise');
    await page.getByRole('button', { name: 'Chercher les lectures' }).click();
    await page.locator('.lectures-aelf label').first().waitFor();
    const n = await page.locator('.lectures-aelf input:checked').count();
    await page.getByRole('button', { name: 'Importer dans la bibliothèque' }).click();
    await page.waitForTimeout(200);
    const message = await page.locator('.modale p').first().textContent();
    await page.locator('.modale button.principal').click();
    return { n, message };
  };
  const premier = await importerAelf();
  verifier(appelsAelf[0]?.endsWith('/v1/messes/2026-12-20/france'), `appel de l’API publique AELF (${appelsAelf[0]})`);
  verifier(premier.n === 5 && premier.message.startsWith('5 textes ajoutés'), `5 textes AELF importés (${premier.message})`);
  const textesAelf = await page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.textes')));
  const psaume = textesAelf.find((t) => t.type === 'Psaume');
  const lecture1 = textesAelf.find((t) => t.titre === 'Première lecture');
  verifier(
    textesAelf.every((t) => t.source === 'Textes liturgiques © AELF, Paris' && t.droits === 'autorise' && t.annee === 'B' && t.temps.includes('Avent') && t.etiquettes.includes('4ème Dimanche de l\'Avent')),
    'textes AELF : source, statut des droits choisi, année, temps et étiquettes',
  );
  verifier(psaume?.contenu.startsWith('R/ Refrain de test,\nfin du refrain !\n\nStrophe de test,') && psaume.reference === '88 (89), 2-3', `psaume : refrain R/ puis strophes (${JSON.stringify(psaume?.contenu)})`);
  verifier(
    lecture1?.contenu === 'Lecture de test du livre un\n\nLigne un de test,\nligne deux de test.\n\nSecond paragraphe de test.\n\n– Parole du Seigneur.',
    `lecture : paragraphes et retours à la ligne conservés (${JSON.stringify(lecture1?.contenu)})`,
  );
  verifier(textesAelf.some((t) => t.titre === 'Acclamation de l’Évangile' && t.reference === 'Lc 1, 38'), 'acclamation de l’Évangile importée');
  const second = await importerAelf();
  verifier(second.message.startsWith('0 texte ajouté, 5 doublons ignorés'), `second import : doublons ignorés (${second.message})`);
  await capture('03-textes-aelf');
  await page.getByRole('button', { name: 'Ajouter un texte' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Prière de test');
  await page.getByLabel('Type', { exact: true }).selectOption('Prière');
  await page.getByLabel('Statut des droits', { exact: true }).selectOption('libre');
  await page.getByLabel(/^Texte \(ligne vide/).fill('Paragraphe de test.\n\nSecond paragraphe de test.');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await capture('03-textes');

  // Paroisse avec logo.
  await nav('Paroisses');
  await page.getByRole('button', { name: 'Ajouter une paroisse' }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Paroisse Test');
  await page.getByLabel('Commune').fill('Villetest');
  const choix = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ajouter le logo' }).click();
  await (await choix).setFiles(path.resolve('scripts/fixtures/logo-test.png'));
  await page.locator('.modale button.principal').click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await capture('04-paroisses');

  // Images : filtre « Mes images ».
  await nav('Images');
  await page.getByLabel('Filtrer : Origine').selectOption('perso');
  verifier((await page.locator('.grille-biblio .vignette').count()) === 1, 'bibliothèque d’images : filtre « Mes images »');
  await page.getByLabel('Filtrer : Origine').selectOption('');
  await page.getByLabel('Filtrer : Usage').selectOption('filigrane');
  verifier((await page.locator('.grille-biblio .vignette').count()) === 6, 'bibliothèque d’images : 6 filigranes');
  await page.locator('.grille-biblio .vignette').first().click();
  await capture('05-images');

  // Nouveau livret pour la paroisse : logo et sous-titre appliqués au bloc titre.
  await nav('Livrets');
  await page.getByRole('button', { name: 'Nouveau livret' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Messe de test');
  await page.getByLabel('Date de la célébration').fill('2026-12-20');
  await page.getByLabel('Paroisse', { exact: true }).selectOption({ label: 'Paroisse Test' });
  await page.getByRole('button', { name: 'Créer et ouvrir' }).click();
  await page.waitForSelector('body[data-ecran="editeur"]');
  await page.waitForTimeout(300);
  const titre = await page.evaluate(() => {
    const b = window.__ambon.livret().blocs[0];
    return { sousTitre: b.sousTitre, logo: b.images[0]?.position, perso: b.images[0]?.imageId.startsWith('perso_') };
  });
  verifier(titre.sousTitre === 'Paroisse Test, Villetest' && titre.logo === 'gauche' && titre.perso, `livret créé avec le logo et le nom de la paroisse (${JSON.stringify(titre)})`);

  // Choisir un chant de la bibliothèque dans un bloc.
  await page.getByRole('button', { name: '+ Chant' }).click();
  await page.getByRole('button', { name: 'Choisir un chant dans la bibliothèque' }).click();
  await page.locator('.modale input[type="search"]').fill('eveil');
  await page.locator('.ligne-choix').first().click();
  await page.waitForTimeout(300);
  const bloc = await page.evaluate(() => window.__ambon.livret().blocs.at(-1));
  verifier(bloc.titre.includes('ÉVEIL') && bloc.texte.startsWith('R/') && bloc.auteurs === 'Auteur Test' && bloc.origine?.collection === 'chants', 'chant inséré depuis la bibliothèque (refrain, couplets, auteurs, cote)');
  const mention = await page.locator('.planche .mention-chant').last().textContent();
  verifier(mention.includes('Auteur Test') && mention.includes('T 00-01'), `mention automatique sous le chant (« ${mention} »)`);
  await capture('06-editeur-chant');

  // Texte AELF dans le livret : mention « © AELF » en dernière page.
  await page.getByRole('button', { name: '+ Texte' }).click();
  await page.getByRole('button', { name: 'Choisir un texte dans la bibliothèque' }).click();
  await page.locator('.modale input[type="search"]').fill('en ce temps-la');
  await page.locator('.ligne-choix').first().click();
  await page.waitForTimeout(400);
  const blocAelf = await page.evaluate(() => window.__ambon.livret().blocs.at(-1));
  verifier(blocAelf.titre === 'Évangile (Lc 1, 26-38)' && blocAelf.droits === 'autorise', `texte AELF inséré (${blocAelf.titre})`);
  const credits = (await page.locator('.planche .credits').allTextContents()).join(' ');
  verifier(credits.includes('Textes liturgiques © AELF, Paris.'), `mention AELF imprimée en dernière page (« ${credits} »)`);

  // Retour à la liste : le livret est enregistré, la recherche par chant utilisé le retrouve.
  await page.getByRole('button', { name: '← Livrets' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('searchbox').fill('eveil');
  const nLivrets = await page.locator('.ligne-livret').count();
  if (nLivrets !== 1) console.log(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k).length]))), await page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.livrets')).map((f) => f.livret.blocs.map((b) => b.type + ':' + b.titre))));
  verifier(nLivrets === 1, 'recherche d’un livret par chant utilisé');
  await page.getByRole('searchbox').fill('');
  await capture('07-livrets');

  // Duplication sans toucher à l'original.
  await page.locator('.ligne-livret', { hasText: 'Messe de test' }).getByRole('button', { name: 'Dupliquer' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Copie de test');
  await page.getByRole('button', { name: 'Créer et ouvrir' }).click();
  await page.waitForSelector('body[data-ecran="editeur"]');
  await page.waitForTimeout(300);
  const copie = await page.evaluate(() => window.__ambon.livret().blocs.length);
  await page.getByRole('button', { name: '← Livrets' }).click();
  await page.waitForTimeout(300);
  verifier(copie >= 2 && (await page.locator('.ligne-livret').count()) === 2, 'duplication d’un livret (original conservé)');

  // Persistance : rechargement de la page.
  await page.reload();
  await page.waitForSelector('body[data-pret="1"]');
  verifier((await page.locator('.ligne-livret').count()) === 2, 'livrets conservés après redémarrage');

  verifier(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? ' : ' + erreurs.join(' | ') : ''}`);
} finally {
  await navigateur.close();
  serveur.close();
}
if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
