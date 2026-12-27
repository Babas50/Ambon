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
  // Panneau de droite et fenêtre flottante : l'ancien éditeur, gardé en secours. L'écriture sur la page : test-page.mjs.
  await page.addInitScript(() => localStorage.setItem('ambon.editeur', 'ancien'));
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
  verifier((await page.getByLabel(/^Auteurs|^Cote/).count()) === 0, 'fiche de chant : ni auteurs ni cote');
  await page.locator('fieldset', { hasText: 'Moment de la messe' }).getByLabel('Entrée').check();
  await page.locator('fieldset', { hasText: 'Temps liturgique' }).getByLabel('Avent').check();
  await page.locator('.para[data-nom="Refrain"]').click();
  await page.keyboard.type('Ligne de refrain de test');
  await page.locator('.para[data-nom="Couplet 1"]').click();
  await page.keyboard.type('Ligne un du couplet');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ligne deux du couplet');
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

  // La fiche s'ouvre d'un clic sur sa ligne ; la suppression passe par les cases à cocher.
  const cocher = (nom) => page.locator('.liste-fiches li', { hasText: nom }).getByRole('checkbox').check();
  const supprimerCochees = () => page.locator('.barre-selection').getByRole('button', { name: 'Supprimer' }).click();
  await page.locator('.liste-fiches li', { hasText: 'Autre chant' }).locator('.ligne-fiche').click();
  await page.waitForTimeout(100);
  await page.getByLabel('Titre', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' corrigé');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(150);
  verifier((await page.locator('.ligne-fiche', { hasText: 'Autre chant corrigé' }).count()) === 1 && (await page.locator('.ligne-fiche').count()) === 3, 'fiche ouverte depuis la liste : changée, pas dupliquée');
  await cocher('(variante)');
  await supprimerCochees();
  await page.locator('.modale').getByRole('button', { name: 'Annuler' }).click();
  verifier((await page.locator('.ligne-fiche').count()) === 3, 'Supprimer, puis Annuler : rien ne change');
  const sauvegarde = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder la bibliothèque' }).click();
  const fichierSauvegarde = path.join(sortie, 'chants.json');
  await (await sauvegarde).saveAs(fichierSauvegarde);
  await cocher('(variante)');
  await supprimerCochees();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  verifier((await page.locator('.ligne-fiche').count()) === 2 && (await page.locator('.ligne-fiche', { hasText: '(variante)' }).count()) === 0, 'Supprimer depuis la liste, après confirmation');
  // Suppression groupée : annulable, et jamais une fiche masquée par un filtre.
  const nombre = () => page.locator('.ligne-fiche').count();
  await page.getByLabel('Tout cocher').check();
  await page.getByRole('searchbox').fill('eveil');
  verifier((await page.locator('.nombre-cochees').textContent()) === '1 fiche cochée', 'une fiche masquée par la recherche n’est plus cochée');
  await page.getByRole('searchbox').fill('');
  await page.locator('.barre-selection input').check();
  await supprimerCochees();
  verifier((await page.locator('.modale').textContent()).includes('Supprimer 2 fiches'), 'la confirmation annonce le nombre de fiches');
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  verifier((await nombre()) === 0, 'suppression de toutes les fiches cochées');
  await page.getByRole('button', { name: 'Annuler la suppression' }).click();
  await page.waitForTimeout(150);
  verifier((await nombre()) === 2 && (await page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.chants')).length)) === 2, 'suppression groupée annulée');
  const reprise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importer une sauvegarde' }).click();
  await (await reprise).setFiles(fichierSauvegarde);
  await page.waitForTimeout(200);
  verifier((await page.locator('.modale').textContent()).includes('1 fiche ajoutée. 2 déjà présentes') && (await page.locator('.ligne-fiche').count()) === 3, 'sauvegarde importée : la fiche supprimée revient, les autres restent');
  await page.keyboard.press('Escape');

  // Textes : une lecture, puis une prière.
  await nav('Textes');
  await page.getByRole('button', { name: 'Ajouter un texte' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Évangile de test');
  await page.getByLabel('Référence biblique').fill('Lc 0, 1-2');
  verifier((await page.getByLabel(/^Source|Statut des droits|Droits/).count()) === 0, 'fiche de texte : ni source ni statut des droits');
  await page.locator('.para').first().click();
  await page.keyboard.type('Texte de remplissage pour l’essai.');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Ajouter un texte' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Prière de test');
  await page.getByLabel('Type', { exact: true }).selectOption('Prière');
  await page.locator('.para').first().click();
  await page.keyboard.type('Paragraphe de test.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraphe de test.');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  const priere = await page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.textes')).find((t) => t.titre === 'Prière de test'));
  verifier(priere?.contenu === 'Paragraphe de test.\n\nSecond paragraphe de test.' && !priere.riche, 'texte saisi avec une ligne vide, enregistré en texte brut');
  await capture('03-textes');

  // Notes : même éditeur que les textes, sans champ liturgique, type et étiquettes filtrables.
  await nav('Notes');
  await page.getByRole('button', { name: 'Ajouter une note' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Méditation d’ÉTÉ');
  await page.getByLabel('Type', { exact: true }).selectOption('Extrait');
  await page.getByLabel('Étiquettes', { exact: true }).fill('Mariage, Homélie');
  verifier((await page.locator('.fiche').getByLabel(/Auteur|Source|Droits|Cote|Référence|Année|Temps/i).count()) === 0, 'fiche de note : ni auteur, source, droits, cote, ni champ liturgique');
  verifier((await page.getByLabel('Date de création').inputValue()) === new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), 'fiche de note : date de création affichée');
  await page.locator('.fiche .para').first().click();
  await page.keyboard.press('Control+b');
  await page.keyboard.type('Passage en gras.');
  await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraphe de la note.');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Ajouter une note' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Mot du célébrant');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  const nomsNotes = () => page.locator('.ligne-fiche .nom').allTextContents();
  const notes = () => page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.notes') ?? '[]'));
  const extrait = (await notes()).find((n) => n.type === 'Extrait');
  verifier(extrait?.contenu === 'Passage en gras.\n\nSecond paragraphe de la note.' && JSON.stringify(extrait.riche).includes('"gras":true') && extrait.etiquettes.join() === 'Mariage,Homélie', 'note enregistrée : contenu, mise en forme, étiquettes');
  await page.getByLabel('Filtrer : Type').selectOption('Note personnelle');
  verifier((await nomsNotes()).join() === 'Mot du célébrant', 'notes : filtre par type');
  await page.getByLabel('Filtrer : Type').selectOption('');
  await page.getByLabel('Filtrer : Étiquette').selectOption('Mariage');
  verifier((await nomsNotes()).join() === 'Méditation d’ÉTÉ', 'notes : filtre par étiquette');
  await page.getByLabel('Filtrer : Étiquette').selectOption('');
  await page.getByRole('searchbox').fill('second PARAGRAPHE');
  verifier((await nomsNotes()).join() === 'Méditation d’ÉTÉ', 'notes : recherche dans le contenu');
  await page.getByRole('searchbox').fill('');
  await page.locator('.ligne-fiche', { hasText: 'ÉTÉ' }).click();
  await capture('03b-notes');
  const copieNotes = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder la bibliothèque' }).click();
  const fichierNotes = path.join(sortie, 'notes.json');
  await (await copieNotes).saveAs(fichierNotes);
  await cocher('ÉTÉ');
  await supprimerCochees();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  const repriseNotes = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importer une sauvegarde' }).click();
  await (await repriseNotes).setFiles(fichierNotes);
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape');
  const revenue = (await notes()).find((n) => n.type === 'Extrait');
  verifier((await notes()).length === 2 && revenue?.cree === extrait.cree && JSON.stringify(revenue.riche) === JSON.stringify(extrait.riche), 'sauvegarde des notes importée : note revenue avec sa date et sa mise en forme');
  const copieTout = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder tout' }).click();
  const tout = JSON.parse(await readFile(await (await copieTout).path(), 'utf8'));
  verifier(tout.notes?.length === 2 && tout.textes.length === 2, '« Sauvegarder tout » contient les notes');
  await page.keyboard.press('Escape');
  await nav('Textes');

  // Filtres : le choix neutre est en tête, avec le même libellé partout.
  const neutres = () => page.locator('.barre-filtres select[aria-label^="Filtrer"]').evaluateAll((l) => l.map((s) => s.options[0].textContent));
  verifier((await neutres()).join(' | ') === 'Type : tous | Année : toutes | Temps : tous | Étiquette : toutes', `filtres des textes (${(await neutres()).join(' | ')})`);
  await nav('Notes');
  verifier((await neutres()).join(' | ') === 'Type : tous | Étiquette : toutes', `filtres des notes (${(await neutres()).join(' | ')})`);
  await nav('Chants');
  verifier((await neutres()).join(' | ') === 'Moment : tous | Temps : tous | Fréquence : toutes | Utilisation : toutes | Étiquette : toutes', `filtres des chants (${(await neutres()).join(' | ')})`);
  await nav('Livrets');
  verifier((await neutres()).join(' | ') === 'Statut : tous | Étiquette : toutes', `filtres des livrets (${(await neutres()).join(' | ')})`);

  // Paroisse unique, communes et logo.
  await nav('Paroisse');
  await page.getByLabel('Nom', { exact: true }).fill('Paroisse Test');
  await page.getByRole('button', { name: '+ Ajouter une commune' }).click();
  await page.keyboard.type('Villetest');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Bourg-Essai');
  await page.keyboard.press('Enter');
  await page.keyboard.type('villetest');
  const choix = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Ajouter le logo' }).click();
  await (await choix).setFiles(path.resolve('scripts/fixtures/logo-test.png'));
  await page.locator('.modale button.principal').click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  const paroisse = async () => page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.paroisses') ?? '[]'));
  verifier((await paroisse()).length === 1 && (await paroisse())[0].communes.join() === 'Villetest,Bourg-Essai', 'paroisse enregistrée, commune en double écartée');
  await capture('04-paroisse');

  // Images : filtre « Mes images ».
  await nav('Images');
  await page.getByLabel('Filtrer : Origine').selectOption('perso');
  verifier((await page.locator('.grille-biblio .vignette').count()) === 1, 'bibliothèque d’images : filtre « Mes images »');
  await page.getByLabel('Filtrer : Origine').selectOption('');
  await page.getByLabel('Filtrer : Usage').selectOption('filigrane');
  verifier((await page.locator('.grille-biblio .vignette').count()) === 11, 'bibliothèque d’images : 11 filigranes');
  await page.locator('.grille-biblio .vignette').first().click();
  await capture('05-images');
  const anciens = /source|auteur|licence|cr[ée]dit|droits/i;
  verifier(!anciens.test(await page.locator('.ecran-biblio').innerText()) && !anciens.test(await page.getByLabel('Rechercher').getAttribute('placeholder')), 'images : ni source, ni auteur, ni licence, ni crédit');
  // Image du fonds : modifiée, supprimée de la liste, remise.
  await page.getByLabel('Titre', { exact: true }).fill('Agneau renommé');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(150);
  verifier((await page.locator('.grille-biblio .vignette', { hasText: 'Agneau renommé' }).count()) === 1, 'image du fonds : titre modifié');
  await page.locator('.fiche').getByRole('button', { name: 'Supprimer' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  await page.reload();
  await page.waitForSelector('body[data-pret="1"]');
  await nav('Images');
  await page.getByLabel('Filtrer : Usage').selectOption('filigrane');
  verifier((await page.locator('.grille-biblio .vignette').count()) === 10, 'image du fonds supprimée de la liste, même après redémarrage');
  await page.getByRole('button', { name: /^Remettre les images/ }).click();
  await page.waitForTimeout(150);
  verifier((await page.locator('.grille-biblio .vignette', { hasText: 'Agneau renommé' }).count()) === 1, 'image du fonds remise');

  // Nouveau livret pour la paroisse : logo et sous-titre appliqués au bloc titre.
  await nav('Livrets');
  await page.getByRole('button', { name: 'Nouveau livret' }).click();
  await page.getByLabel('Titre', { exact: true }).fill('Messe de test');
  await page.getByLabel('Date de la célébration').fill('2026-12-20');
  await page.getByLabel('Paroisse', { exact: true }).selectOption({ label: 'Paroisse Test' });
  await page.getByLabel('Commune', { exact: true }).selectOption('Villetest');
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
  verifier(bloc.titre.includes('ÉVEIL') && bloc.texte.startsWith('R/') && !('auteurs' in bloc) && bloc.origine?.collection === 'chants', 'chant inséré depuis la bibliothèque (refrain, couplets)');
  verifier(!/auteurs|cote/i.test(await page.locator('.bandeau').textContent()), 'aucune alerte d’auteurs ou de cote');
  await capture('06-editeur-chant');

  // Choisir un texte de la bibliothèque.
  await page.getByRole('button', { name: '+ Texte' }).click();
  await page.getByRole('button', { name: 'Choisir un texte dans la bibliothèque' }).click();
  await page.locator('.modale input[type="search"]').fill('evangile');
  await page.locator('.ligne-choix').first().click();
  await page.waitForTimeout(400);
  const blocTexte = await page.evaluate(() => window.__ambon.livret().blocs.at(-1));
  verifier(blocTexte.titre === 'Évangile de test (Lc 0, 1-2)' && !('droits' in blocTexte) && !('source' in blocTexte), `texte inséré (${blocTexte.titre})`);
  // Insérer une note comme complément : bloc de texte ordinaire, mise en forme reprise.
  await page.getByRole('button', { name: '+ Texte' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Choisir une note' }).click();
  await page.locator('.modale input[type="search"]').fill('homelie');
  verifier((await page.locator('.ligne-choix').count()) === 1, 'choix d’une note : trouvée par son étiquette');
  await page.locator('.ligne-choix').first().click();
  await page.waitForTimeout(400);
  const blocNote = await page.evaluate(() => window.__ambon.livret().blocs.at(-1));
  verifier(blocNote.type === 'texte' && blocNote.titre === 'Méditation d’ÉTÉ' && blocNote.texte === extrait.contenu && blocNote.origine?.collection === 'notes', 'note insérée dans le livret');
  verifier((await page.locator('.planche .bloc-texte .corps span', { hasText: 'Passage en gras.' }).evaluateAll((l) => l.some((s) => Number(getComputedStyle(s).fontWeight) >= 600))), 'note : gras visible sur la page');
  await capture('06b-editeur-note');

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

  // Suppression du livret qui vient d'être ouvert : l'onglet Éditeur ne le ramène pas.
  await page.locator('.ligne-livret', { hasText: 'Copie de test' }).getByRole('button', { name: /^Supprimer/ }).click();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(200);
  await page.locator('.entete nav a', { hasText: 'Éditeur' }).click({ force: true });
  await page.waitForTimeout(200);
  verifier((await page.locator('.ligne-livret').count()) === 1 && (await page.evaluate(() => document.body.dataset.ecran)) === 'livrets', 'livret supprimé depuis la liste, sans retour possible par l’éditeur');

  // La paroisse change, puis disparaît : le livret déjà fait ne bouge pas.
  const livret = () => page.evaluate(() => JSON.parse(localStorage.getItem('ambon.bdd.livrets')).find((f) => f.titre === 'Messe de test'));
  const contenu = JSON.stringify((await livret()).livret);
  await nav('Paroisse');
  await page.getByLabel('Nom', { exact: true }).fill('Paroisse Nouvelle');
  await page.getByRole('button', { name: 'Supprimer la commune Villetest' }).click();
  await page.getByRole('button', { name: 'Supprimer le logo' }).click();
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(150);
  verifier((await paroisse())[0].communes.join() === 'Bourg-Essai' && !(await paroisse())[0].logo, 'paroisse modifiée : nom, commune et logo');
  await nav('Livrets');
  verifier((await page.locator('.ligne-livret').first().textContent()).includes('Paroisse Test, Villetest'), 'la liste garde l’ancien nom et la commune du livret');
  await page.getByRole('button', { name: /^Propriétés/ }).click();
  verifier((await page.getByLabel('Paroisse', { exact: true }).evaluate((s) => [...s.options].map((o) => o.textContent).join('|'))) === 'Aucune|Paroisse Test (celle du livret)|Paroisse Nouvelle (paroisse actuelle)', 'propriétés : ancienne paroisse gardée par défaut');
  await page.locator('.modale').getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.waitForTimeout(150);
  verifier(JSON.stringify((await livret()).livret) === contenu, 'livret inchangé après la paroisse et ses propriétés enregistrées');
  // Une copie du livret prend la paroisse actuelle, qui n'a plus de logo.
  await page.getByRole('button', { name: 'Dupliquer' }).click();
  await page.getByRole('button', { name: 'Créer et ouvrir' }).click();
  await page.waitForSelector('body[data-ecran="editeur"]');
  await page.waitForTimeout(300);
  const copieNeuve = await page.evaluate(() => window.__ambon.livret().blocs[0]);
  verifier(copieNeuve.sousTitre.startsWith('Paroisse Nouvelle') && copieNeuve.images.length === 0, `copie d’un livret : paroisse actuelle (${copieNeuve.sousTitre})`);
  await page.getByRole('button', { name: '← Livrets' }).click();
  await page.waitForTimeout(300);
  await page.locator('.ligne-livret', { hasText: '(copie)' }).getByRole('button', { name: /^Supprimer/ }).click();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  // Ancien logo supprimé de la bibliothèque d'images : le livret l'affiche toujours.
  await nav('Images');
  await page.getByLabel('Filtrer : Origine').selectOption('perso');
  await page.locator('.grille-biblio .vignette').first().click();
  await page.locator('.fiche').getByRole('button', { name: 'Supprimer' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  await nav('Paroisse');
  await page.getByRole('button', { name: 'Supprimer la paroisse' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForTimeout(150);
  verifier((await paroisse()).length === 0, 'paroisse supprimée');
  await page.reload();
  await page.waitForSelector('body[data-pret="1"]');
  await page.locator('.ligne-livret').getByRole('button', { name: 'Ouvrir' }).click();
  await page.waitForSelector('body[data-ecran="editeur"]');
  await page.waitForTimeout(400);
  const garde = await page.evaluate(() => ({ sousTitre: window.__ambon.livret().blocs[0].sousTitre, logo: document.querySelector('.apercu img.image-bloc')?.naturalWidth ?? 0 }));
  verifier(garde.sousTitre === 'Paroisse Test, Villetest' && garde.logo > 0, `livret intact sans la paroisse ni l’image d’origine (${JSON.stringify(garde)})`);
  await page.getByRole('button', { name: '← Livrets' }).click();
  await page.waitForTimeout(300);

  // Données d'avant la paroisse unique : deux fiches, commune en un seul champ, livret sans copie figée.
  await page.evaluate(() => {
    const commun = { favori: false, etiquettes: [], cree: '', modifie: '', logo: '' };
    localStorage.setItem('ambon.bdd.paroisses', JSON.stringify([{ ...commun, id: 'a', nom: 'Ancienne A', commune: 'Un, Deux' }, { ...commun, id: 'b', nom: 'Ancienne B', commune: 'Trois' }]));
    const l = JSON.parse(localStorage.getItem('ambon.bdd.livrets'));
    delete l[0].paroisseNom;
    delete l[0].paroisseLogo;
    delete l[0].commune;
    Object.assign(l[0], { paroisse: 'b', modifie: '2020-01-01' });
    localStorage.setItem('ambon.bdd.livrets', JSON.stringify(l));
  });
  await page.reload();
  await page.waitForSelector('body[data-pret="1"]');
  await nav('Paroisse');
  await page.getByRole('button', { name: 'Garder Ancienne A' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Garder', exact: true }).click();
  await page.waitForTimeout(200);
  verifier((await page.getByLabel('Commune 2').inputValue()) === 'Deux' && (await paroisse()).length === 1, 'deux anciennes paroisses : une seule gardée, ses communes séparées');
  const fige = await livret();
  verifier(fige.paroisseNom === 'Ancienne B' && fige.modifie === '2020-01-01', 'ancien livret : nom figé avant la suppression, date de modification gardée');
  await nav('Livrets');

  // Persistance : rechargement de la page.
  await page.reload();
  await page.waitForSelector('body[data-pret="1"]');
  verifier((await page.locator('.ligne-livret').count()) === 1, 'livrets conservés après redémarrage');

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
