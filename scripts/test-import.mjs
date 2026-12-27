// Test de bout en bout de l'import Word et PDF : lecture, découpage, écran de vérification, enregistrement.
// Usage : npm run test:import  (captures dans test-output/import/)

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const racine = path.resolve('dist');
const fixtures = path.resolve('scripts/fixtures/import');
const sortie = path.resolve('test-output', 'import');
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
const verifier = (cond, msg, detail) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}${cond || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
  if (!cond) echecs.push(msg);
};

// Sans réglage de langue, Chromium sous Linux ne retrouve pas les fichiers dont le nom porte des accents.
const navigateur = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 920 } });
  // Panneau de droite et fenêtre flottante : l'ancien éditeur, gardé en secours. L'écriture sur la page : test-page.mjs.
  await page.addInitScript(() => localStorage.setItem('ambon.editeur', 'ancien'));
  const erreurs = [];
  const requetes = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  page.on('request', (r) => !r.url().startsWith('http://127.0.0.1') && !/^(blob|data):/.test(r.url()) && requetes.push(r.url()));
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  const nav = (nom) => page.locator('.entete nav a', { hasText: nom }).click();
  const capture = (nom) => page.screenshot({ path: path.join(sortie, `${nom}.png`) });
  const fiches = (c) => page.evaluate((cle) => JSON.parse(localStorage.getItem(`ambon.bdd.${cle}`) ?? '[]'), c);
  const ligne = (nom) => page.locator('.liste-import li', { has: page.locator('.nom', { hasText: new RegExp(`^${nom.replace(/[()]/g, '\\$&')}(\\.\\w+)?$`) }) });
  const etat = async (nom) => (await ligne(nom).locator('small').textContent()) ?? '';
  const ouvrir = (nom) => ligne(nom).locator('button').click();
  const cartes = () => page.locator('.fiche-import .para').evaluateAll((els) => els.map((e) => [e.dataset.nom, e.textContent]));
  const importer = async (choix, fichiers) => {
    await page.getByRole('button', { name: 'Importer Word ou PDF' }).click();
    const attente = page.waitForEvent('filechooser');
    await page.locator('.modale').getByRole('button', { name: choix, exact: true }).click();
    await (await attente).setFiles(fichiers);
    await page.waitForSelector('.ecran-import');
  };
  const valider = async () => {
    await page.locator('.ecran-import .barre-outils button.principal').click();
    await page.locator('.modale h2', { hasText: 'Import terminé' }).waitFor();
    const message = await page.locator('.modale p').first().textContent();
    await page.locator('.modale button.principal').click();
    return message;
  };

  // ---------- AELF retiré ----------
  await nav('Textes');
  verifier((await page.getByRole('button', { name: /AELF/ }).count()) === 0, 'import AELF retiré de la bibliothèque des textes');

  // ---------- Dossier entier, chants ----------
  await nav('Chants');
  await importer('Dossier entier', fixtures);
  await capture('01-dossier');
  const noms = await page.locator('.liste-import .nom').allTextContents();
  verifier(noms.length === 15 && !noms.some((n) => n.includes('Temporaire')), 'dossier : sous-dossiers lus, fichier temporaire de Word ignoré', noms);
  verifier((await page.locator('.autres-formats').textContent()).includes('Ancien.doc'), 'dossier : autre format compté et listé');

  verifier((await etat('Chant d essai à lignes vides')) === 'Prêt', 'chant à lignes vides : prêt', await etat('Chant d essai à lignes vides'));
  await ouvrir('Chant d essai à lignes vides');
  let c = await cartes();
  verifier(
    JSON.stringify(c) ===
      JSON.stringify([
        ['Refrain', 'Refrain pour essai,\nseconde ligne du refrain\u00a0!'],
        ['Couplet 1', 'Premier vers avec un italique et un souligné\ndeuxième vers du couplet un'],
        ['Couplet 2', 'Premier vers du couplet deux\ndeuxième vers du couplet deux'],
      ]),
    'titre répété retiré, refrain gardé une fois, marques retirées, insécable gardée',
    c,
  );
  await page.waitForTimeout(100);
  const apercu = await page.locator('.apercu-import-texte .corps p').allTextContents();
  verifier(apercu.length === 3 && apercu[0].startsWith('R/ Refrain') && apercu[1].startsWith('1. Premier'), 'aperçu : marques et numéros réécrits', apercu);
  await capture('02-chant');

  await ouvrir('Sans lignes vides');
  c = await cartes();
  verifier(c.length === 3 && c[0][1] === 'Ligne unique du refrain' && c[2][1] === 'Couplet deux, vers un\ncouplet deux, vers deux', 'chant sans lignes vides : découpé sur « Refrain » et les numéros', c);
  await ouvrir('Couplets numérotés');
  c = await cartes();
  verifier(c.length === 2 && c[1][1] === 'Vers numéroté par Word, deux\nsuite du vers' && (await etat('Couplets numérotés')) === 'Prêt', 'numéros automatiques de Word', [c, await etat('Couplets numérotés')]);

  // Sans repère : un seul passage, Ctrl+Entrée, annulation, réunion, refrain.
  await ouvrir('Sans repère');
  verifier((await etat('Sans repère')).startsWith('À vérifier') && !(await ligne('Sans repère').locator('input').isChecked()) && (await cartes()).length === 1, 'aucun repère : un seul couplet, à vérifier, non cochée');
  const placer = (i, position) =>
    page.evaluate(
      ([n, p]) => {
        const zone = document.querySelectorAll('.fiche-import .para')[n];
        zone.closest('.saisie').focus();
        const t = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT).nextNode();
        getSelection().setBaseAndExtent(t, p, t, p);
      },
      [i, position],
    );
  await placer(0, 12);
  await page.waitForTimeout(50);
  await page.keyboard.press('Control+Enter');
  c = await cartes();
  verifier(c.length === 2 && c[0][1] === 'Ligne alpha' && c[1][1] === 'ligne bêta\nligne gamma', 'Ctrl+Entrée : couplet coupé au curseur', c);
  await page.keyboard.press('Control+z');
  verifier((await cartes()).length === 1, 'Ctrl+Z annule la coupure');
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await placer(1, 0);
  await page.waitForTimeout(50);
  await page.keyboard.press('Backspace');
  verifier((await cartes()).length === 1, 'retour arrière en début de couplet : réuni au précédent');
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await page.locator('.fiche-import .para').nth(1).click();
  await page.getByRole('button', { name: 'C’est le refrain : Couplet 2' }).click();
  c = await cartes();
  verifier(c[0][0] === 'Refrain' && c[0][1] === 'ligne bêta\nligne gamma' && c[1][0] === 'Couplet 1', '« C’est le refrain » : placé en tête', c);
  await page.getByRole('button', { name: 'J’ai relu, importer cette fiche' }).click();
  verifier((await etat('Sans repère')).startsWith('Relu') && (await ligne('Sans repère').locator('input').isChecked()), 'fiche relue : cochée');

  // PDF.
  await ouvrir('Chant en PDF');
  c = await cartes();
  verifier(
    c.length === 3 && c[0][1] === 'Refrain du chant en PDF,\nsuite du refrain' && c[2][1] === 'Couplet deux du PDF\nvers deux du couplet deux' && (await page.locator('.fiche-import .para span[data-style*="gras"]').count()) === 1,
    'chant PDF : lignes, couplets, refrain en gras',
    c,
  );
  await ouvrir('Deux colonnes');
  c = await cartes();
  verifier((await etat('Deux colonnes')).includes('Deux colonnes') && c.at(-1)[1] === '4. Droite quatre\ndroite cinq' && c.at(-3)[1] === '2. Gauche quatre\ngauche cinq', 'PDF en deux colonnes : lu colonne après colonne, à vérifier', c);

  // Échecs.
  const messages = { Scan: 'est une image', Protégé: 'mot de passe', Abîmé: 'illisible', Vide: 'Aucun texte' };
  for (const [nom, attendu] of Object.entries(messages)) {
    const l = ligne(nom).first();
    verifier((await l.textContent()).includes(attendu) && (await l.locator('input').isDisabled()), `échec signalé : ${nom}`, await l.textContent());
  }
  verifier((await etat('Mixte')).includes('Page scannée ignorée : 2'), 'PDF mixte : page scannée ignorée et signalée', await etat('Mixte'));
  verifier((await etat('Tableau et image')).includes('Tableau') && (await etat('Tableau et image')).includes('Image'), 'tableau et image signalés', await etat('Tableau et image'));

  // Nature : textes.
  await ouvrir('Paragraphes');
  await page.getByLabel('Bibliothèque', { exact: true }).selectOption('textes');
  c = await cartes();
  verifier(c.length === 3 && c[2][1].includes('<img src=x') && !(await page.evaluate(() => 'piege' in window)), 'chant ou texte au choix ; document piégé affiché comme du texte', c);
  await page.getByRole('button', { name: 'Utiliser la première ligne comme titre' }).click();
  verifier((await page.getByLabel('Titre', { exact: true }).inputValue()) === 'Première ligne différente du nom' && (await cartes()).length === 2, 'première ligne utilisée comme titre');
  await ouvrir('Texte en PDF');
  await page.getByLabel('Bibliothèque', { exact: true }).selectOption('textes');
  c = await cartes();
  verifier(c[1]?.[1] === 'Un paragraphe de remplissage dont les lignes sont coupées par la largeur de la page, et non par son auteur, peut-être sur trois ou quatre lignes.', 'texte PDF : lignes et mots coupés recollés', c);
  await page.getByLabel(/^Lignes répétées/).check();
  c = await cartes();
  verifier(c.length === 3 && c[2][1] === 'Paragraphe de la page deux.', 'en-têtes et pieds de page retirés sur demande', c);
  await page.getByLabel('Garder les retours à la ligne du PDF').check();
  verifier((await cartes())[0][1].includes('cou-\npées'), 'retours à la ligne du PDF gardés sur demande');
  await page.getByLabel('Garder les retours à la ligne du PDF').uncheck();
  await capture('03-texte-pdf');

  verifier((await page.getByLabel(/^Source|droits/i).count()) === 0, 'import : ni source ni statut des droits');

  // Nature : note, puis retour au texte.
  await page.getByLabel('Bibliothèque', { exact: true }).selectOption('notes');
  verifier((await page.getByLabel('Type', { exact: true }).inputValue()) === 'Note personnelle' && (await page.getByLabel('Référence biblique').count()) === 0 && (await cartes()).length === 3, 'texte importé comme note : champs de la note, découpage gardé');
  await page.getByLabel('Bibliothèque', { exact: true }).selectOption('textes');

  // Séparer une fiche en deux, puis la rejoindre.
  await ouvrir('Chant en PDF');
  await page.locator('.fiche-import .para').nth(2).click();
  await page.getByRole('button', { name: 'Nouvelle fiche à partir du passage 3' }).click();
  verifier((await page.locator('.liste-import li').count()) === 16 && (await cartes()).length === 1, '« Nouvelle fiche ici »');
  await page.getByRole('button', { name: 'Rejoindre la fiche précédente' }).click();
  verifier((await page.locator('.liste-import li').count()) === 15 && (await cartes()).length === 3, 'fiche séparée rejointe');

  // Abandon : rien n'est écrit. On garde l'écran ouvert en annulant l'abandon.
  await page.getByRole('button', { name: 'Fermer sans importer' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Annuler' }).click();
  verifier((await fiches('chants')).length === 0 && (await page.locator('.ecran-import').count()) === 1, 'rien n’est écrit avant la validation ; abandon à confirmer');

  // Échec d'écriture : rien n'est ajouté, l'écran reste.
  await page.evaluate(() => {
    window.__set = Storage.prototype.setItem;
    let n = 0;
    Storage.prototype.setItem = function (...a) {
      if (++n === 3) throw new Error('disque plein');
      return window.__set.apply(this, a);
    };
  });
  await page.locator('.ecran-import .barre-outils button.principal').click();
  await page.locator('.modale h2', { hasText: 'Import impossible' }).waitFor();
  await page.locator('.modale button.principal').click();
  await page.evaluate(() => (Storage.prototype.setItem = window.__set));
  verifier((await fiches('chants')).length === 0 && (await page.locator('.ecran-import').count()) === 1, 'échec d’écriture : aucune fiche ajoutée, écran gardé');

  const bilan = await valider();
  const chants = await fiches('chants');
  const textes = await fiches('textes');
  verifier(bilan.startsWith('6 fiches ajoutées, 0 remplacée') && bilan.includes('5 en échec') && chants.length === 5 && textes.length === 1, `bilan : ${bilan}`, [chants.map((x) => x.titre), textes.map((x) => x.titre)]);
  const chant = chants.find((x) => x.titre === 'Chant d essai à lignes vides');
  verifier(chant && !('droits' in chant) && !('source' in chant) && chant.importe.fichier === 'Chant d_essai à lignes vides.docx' && chant.refrain.startsWith('Refrain pour') && chant.couplets.length === 2, 'fiche : fichier d’origine, texte brut', chant);
  await capture('04-bibliotheque');

  // ---------- La fiche garde la mise en forme après une correction à la main ----------
  await page.locator('.ligne-fiche', { hasText: 'à lignes vides' }).click();
  verifier((await page.locator('.fiche .para span[data-style*="souligne"]').textContent()) === 'un souligné', 'fiche : souligné conservé');
  await page.locator('.fiche .para').nth(2).click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' corrigé');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(150);
  const corrige = (await fiches('chants')).find((x) => x.id === chant.id);
  verifier(corrige.couplets[1].endsWith('corrigé') && JSON.stringify(corrige.riche).includes('"souligne":true'), 'correction à la main : la mise en forme reste', corrige);
  await capture('05-fiche');

  // ---------- Doublons : ignorer, variante, remplacer ----------
  await page.locator('.fiche').getByLabel('Favori').check();
  await page.locator('.fiche').locator('fieldset', { hasText: 'Moment de la messe' }).getByLabel('Envoi').check();
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(150);
  const un = path.join(fixtures, 'Chant d_essai à lignes vides.docx');
  const deux = path.join(fixtures, 'Chant en PDF.pdf');
  await importer('Fichiers', [un, deux, path.join(fixtures, 'Ancien.doc')]);
  verifier((await etat('Chant d essai à lignes vides')) === 'Doublon' && (await page.locator('.ecran-import .barre-outils button.principal').isDisabled()), 'doublons détectés, non cochés');
  verifier((await etat('Ancien')).includes('Enregistrer sous'), 'ancien format Word : marche à suivre');
  await ouvrir('Chant d essai à lignes vides');
  await page.getByLabel('Que faire ?').selectOption('remplacer');
  await ouvrir('Chant en PDF');
  await page.getByLabel('Que faire ?').selectOption('variante');
  await capture('06-doublons');
  verifier((await valider()).startsWith('1 fiche ajoutée, 1 remplacée'), 'doublons : une variante, un remplacement');
  const apres = await fiches('chants');
  const remplace = apres.find((x) => x.id === chant.id);
  verifier(apres.length === 6 && remplace.favori && remplace.moments.join() === 'Envoi' && !remplace.couplets[1].endsWith('corrigé'), 'remplacement : favori et moment gardés, texte remplacé', remplace);
  verifier(apres.some((x) => x.titre === 'Chant en PDF (variante)' && x.varianteDe), 'variante : titre et lien vers l’original');

  // ---------- Import depuis la bibliothèque des notes ----------
  await nav('Notes');
  await importer('Fichiers', [path.join(fixtures, 'Paragraphes.docx')]);
  await page.getByLabel('Type', { exact: true }).selectOption('Extrait');
  await capture('06b-note');
  if (!(await ligne('Paragraphes').locator('input').isChecked())) await ligne('Paragraphes').locator('input').check();
  verifier((await valider()).startsWith('1 fiche ajoutée'), 'import d’une note depuis Word');
  const [note] = await fiches('notes');
  verifier(note?.type === 'Extrait' && note.contenu.includes('\n\n') && note.importe.fichier === 'Paragraphes.docx' && !('temps' in note) && !('reference' in note), 'note importée : type, contenu, fichier d’origine, sans champ liturgique', note);

  // ---------- Insertion dans un livret ----------
  await nav('Livrets');
  await page.getByRole('button', { name: 'Nouveau livret' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Livret d’essai');
  await page.getByRole('button', { name: 'Créer et ouvrir' }).click();
  await page.waitForSelector('body[data-ecran="editeur"]');
  await page.getByRole('button', { name: '+ Chant' }).click();
  await page.getByRole('button', { name: 'Choisir un chant dans la bibliothèque' }).click();
  await page.locator('.modale input[type="search"]').fill('lignes vides');
  await page.locator('.ligne-choix').first().click();
  await page.waitForTimeout(300);
  const dernier = () => page.evaluate(() => window.__ambon.livret().blocs.at(-1));
  const insere = await dernier();
  verifier(insere.texte.startsWith('R/ Refrain pour') && insere.texte.includes('\n\n1. Premier vers') && !JSON.stringify(insere.riche).includes('"refrain"') && JSON.stringify(insere.riche).includes('souligne'), 'livret : mise en forme, marques et numéros repris', insere);
  verifier((await page.locator('.planche .bloc-chant .corps span[style*="underline"]').count()) > 0, 'livret : souligné visible sur la page');
  await page.locator('.para').first().click();
  await page.keyboard.type('Ajout ');
  await page.getByRole('button', { name: /Revenir au texte/ }).click();
  const retabli = await dernier();
  verifier(retabli.texte === insere.texte && JSON.stringify(retabli.riche) === JSON.stringify(insere.riche), '« Rétablir l’original » ramène aussi la mise en forme de la bibliothèque', retabli);
  await capture('07-livret');

  verifier(requetes.length === 0, 'aucune requête vers l’extérieur', requetes);
  verifier(erreurs.length === 0, 'aucune erreur JavaScript', erreurs);
} finally {
  await navigateur.close();
  serveur.close();
}
if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
