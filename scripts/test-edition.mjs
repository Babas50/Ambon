// Test de bout en bout de la mise en forme des textes : barre, cartes, coupures, annulation, rendu et export.
// Usage : npm run test:edition  (captures dans test-output/edition/)

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const racine = path.resolve('dist');
const sortie = path.resolve('test-output', 'edition');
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
const url = `http://127.0.0.1:${serveur.address().port}/index.html?demo=1`;

const echecs = [];
const verifier = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
};

const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: 1500, height: 1000 } });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  const capture = (nom) => page.screenshot({ path: path.join(sortie, `${nom}.png`) });
  const ouvrir = async (id, valeurs) => {
    await page.goto(url);
    await page.waitForSelector('body[data-pret="1"]');
    if (valeurs) await page.evaluate(([i, v]) => window.__ambon.modifier((l) => Object.assign(l.blocs.find((b) => b.id === i), v)), [id, valeurs]);
    await page.waitForTimeout(150);
    await page.locator(`.planche .bloc[data-bloc-id="${id}"]`).first().click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(150);
  };
  const bloc = (id) => page.evaluate((i) => window.__ambon.livret().blocs.find((b) => b.id === i), id);
  const carte = (i) => page.locator('.carte-texte').nth(i);
  const saisie = (i) => page.locator(`.saisie[data-para="${i}"]`);
  const bouton = (nom) => page.locator('.barre-forme').getByRole('button', { name: nom, exact: false });
  /** Sélectionne une partie de texte d'une carte (ou pose le curseur après elle). */
  const selectionner = (i, texte, curseur = false) =>
    page.evaluate(
      ([n, t, c]) => {
        const z = document.querySelector(`.saisie[data-para="${n}"]`);
        z.focus();
        const debut = z.textContent.indexOf(t);
        const borne = (pos) => {
          const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            if (pos <= w.currentNode.length) return [w.currentNode, pos];
            pos -= w.currentNode.length;
          }
          throw new Error('hors du texte');
        };
        getSelection().setBaseAndExtent(...borne(c ? debut + t.length : debut), ...borne(debut + t.length));
        return new Promise((ok) => setTimeout(ok, 30));
      },
      [i, texte, curseur],
    );
  const attendre = () => page.waitForTimeout(150);

  const chant = { texte: 'R/ Refrain de test\nligne deux\n\n1. Couplet un\nligne deux\n\n2. Couplet deux\nligne deux\n\n3. Couplet trois\nligne deux', images: [], colonnes: 2 };
  await ouvrir('b_chant', chant);
  const noms = () => page.locator('.carte-texte header b').allTextContents();
  verifier((await noms()).join() === 'Refrain,Couplet 1,Couplet 2,Couplet 3', `une carte par strophe (${await noms()})`);

  // Styles sur une sélection : modèle, page et boutons.
  await selectionner(0, 'Refrain de test');
  await bouton('Gras').click();
  await page.keyboard.press('Control+i');
  await bouton('Souligné').click();
  await bouton('Texte rouge').click();
  await bouton('Plus grand').click();
  await attendre();
  let b = await bloc('b_chant');
  const seg = b.riche[0].segments.find((s) => s.texte === 'Refrain de test');
  verifier(seg?.gras && seg.italique && seg.souligne && seg.rouge && seg.taille === 110, `gras, italique, souligné, rouge, 110 % sur la sélection (${JSON.stringify(seg)})`);
  const rendu = await page.evaluate(() => {
    const s = document.querySelector('.planche .bloc[data-bloc-id="b_chant"] .corps p span');
    const c = getComputedStyle(s);
    return [s.textContent, c.fontWeight, c.fontStyle, c.textDecorationLine, c.color].join('|');
  });
  verifier(rendu === 'Refrain de test|700|italic|underline|rgb(163, 32, 26)', `même mise en forme dans la page (${rendu})`);
  verifier((await bouton('Gras').getAttribute('aria-pressed')) === 'true', 'le bouton Gras reflète la sélection');
  await capture('01-styles');

  // Annuler et rétablir au clavier, depuis une carte.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z').then(attendre);
  verifier(!(await bloc('b_chant')).riche?.[0].segments.some((s) => s.gras), 'Ctrl+Z défait la mise en forme');
  await page.keyboard.press('Control+y');
  await attendre();
  verifier((await bloc('b_chant')).riche[0].segments.some((s) => s.gras), 'Ctrl+Y la refait (le curseur est resté dans la carte)');

  // Frappe : style en attente, accents, retour à la ligne en fin de texte, espaces.
  await selectionner(1, 'Couplet un', true);
  await page.keyboard.type(' été ');
  await page.keyboard.press('Control+g');
  await page.keyboard.type('fort');
  await page.keyboard.press('Control+g');
  await page.keyboard.type(' fin');
  await attendre();
  b = await bloc('b_chant');
  verifier(
    JSON.stringify(b.riche[1].segments) === JSON.stringify([{ texte: '1. Couplet un été ' }, { texte: 'fort', gras: true }, { texte: ' fin\nligne deux' }]),
    `frappe avec gras activé puis désactivé (${JSON.stringify(b.riche[1].segments)})`,
  );
  await saisie(1).press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('ligne trois');
  await attendre();
  verifier((await bloc('b_chant')).riche[1].segments.at(-1).texte.endsWith('ligne deux\nligne trois'), 'Entrée en fin de couplet : une ligne de plus, sans nouvelle carte');

  // Suppression d'un couplet, Remettre, déplacement.
  await carte(2).getByRole('button', { name: /^Supprimer/ }).click();
  await attendre();
  const dansPage = () => page.locator('.planche .bloc[data-bloc-id="b_chant"]').first().textContent();
  verifier(!(await dansPage()).includes('Couplet deux') && (await noms())[2] === 'Couplet 2, retiré de ce livret', 'couplet retiré de la page, carte conservée');
  await capture('02-couplet-retire');
  await page.getByRole('button', { name: 'Remettre' }).click();
  await attendre();
  verifier((await dansPage()).includes('Couplet deux'), 'Remettre : le couplet revient');
  await carte(3).getByRole('button', { name: /^Monter/ }).click();
  await attendre();
  verifier((await noms()).join() === 'Refrain,Couplet 1,Couplet 3,Couplet 2', 'couplet déplacé');

  // Rétablir l'original.
  await page.getByRole('button', { name: /Revenir au texte/ }).click();
  await attendre();
  b = await bloc('b_chant');
  verifier(b.texte === chant.texte && !b.riche && (await page.getByRole('button', { name: /Revenir au texte/ }).isDisabled()), 'Rétablir l’original');

  // Ctrl+Entrée, sur un chant sans lignes vides ; retour arrière pour recoller.
  await ouvrir('b_chant', { ...chant, texte: '1. Couplet un\nligne deux\n2. Couplet deux\nligne deux' });
  verifier((await noms()).length === 1, 'chant sans ligne vide : une seule carte');
  await selectionner(0, '1. Couplet un\nligne deux', true);
  await page.keyboard.press('Control+Enter');
  await attendre();
  verifier((await noms()).join() === 'Couplet 1,Couplet 2' && (await bloc('b_chant')).texte === '1. Couplet un\nligne deux\n\n2. Couplet deux\nligne deux', 'Ctrl+Entrée : deux couplets');
  await page.keyboard.press('Backspace');
  await attendre();
  verifier((await bloc('b_chant')).texte === '1. Couplet un\nligne deux\n2. Couplet deux\nligne deux', 'retour arrière en début de carte : couplets réunis');

  // Collage d'un chant entier : une carte par strophe.
  await ouvrir('b_chant', { ...chant, texte: '' });
  await saisie(0).click();
  await page.evaluate(() => {
    const d = new DataTransfer();
    d.setData('text/plain', 'R/ Refrain collé\r\n\r\n1. Couplet collé\r\nligne deux\r\n\r\n2. Autre couplet');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  await attendre();
  verifier((await noms()).join() === 'Refrain,Couplet 1,Couplet 2', `collage d’un chant entier (${await noms()})`);

  // Deux colonnes : jamais de couplet coupé.
  await ouvrir('b_chant', { texte: ['R/ Refrain de test, ligne un\nligne deux du refrain'].concat([1, 2, 4].map((n) => `${n}. Ligne un du couplet de test\nligne deux du couplet de test\nligne trois du couplet de test\nligne quatre.`)).join('\n\n') });
  const colonnes = await page.evaluate(() => Array.from(document.querySelectorAll('.planche .bloc[data-bloc-id="b_chant"] .colonne')).map((c) => Array.from(c.querySelectorAll('p')).map((p) => p.textContent.split('\n').length)));
  verifier(colonnes.flat().join() === '2,4,4,4' && colonnes.every((c) => c.length), `couplets entiers sur deux colonnes (${JSON.stringify(colonnes)})`);
  await capture('03-deux-colonnes');

  // Lecture : espaces insécables, réglages de paragraphe, marques d'édition.
  await ouvrir('b_lecture', { texte: 'Il dit\u00a0: un deux trois quatre cinq.\n\nSecond paragraphe  de test.', images: [] });
  const paraPage = (i) => page.locator('.planche .bloc[data-bloc-id="b_lecture"] .corps p').nth(i);
  verifier((await paraPage(0).textContent()) === 'Il dit\u00a0: un deux trois quatre cinq.', 'espace insécable conservé dans la page');
  verifier((await paraPage(1).textContent()) === 'Second paragraphe de test.', 'espaces répétées d’un texte importé réduites');
  await selectionner(1, 'Second', true);
  await page.keyboard.press('Control+Shift+Space');
  await bouton('Saut de ligne').click();
  await attendre();
  verifier((await paraPage(1).textContent()).startsWith('Second\u00a0\n paragraphe'), 'insécable au clavier, saut de ligne');
  const libelles = (await page.locator('.barre-forme button').allTextContents()).join('|');
  verifier(!/Ligne vide|Insécable|Espace large|Tout le bloc|Supprimer|Couper/.test(libelles) && (await page.locator('.barre-forme select').count()) === 1, `barre allégée (${libelles})`);
  verifier((await page.locator('.barre-outils button.avec-icone svg').count()) === 2, 'icônes sur Annuler et Rétablir');
  const hauteur = () => paraPage(0).evaluate((p) => p.offsetHeight);
  const avant = await hauteur();
  await selectionner(0, 'Il dit');
  await page.locator('.barre-forme select').selectOption('2');
  await bouton('Centrer').click();
  await bouton('Augmenter le retrait').click();
  await attendre();
  b = await bloc('b_lecture');
  verifier(Math.abs((await hauteur()) / avant - 2) < 0.1 && b.riche[0].alignement === 'centre' && b.riche[0].retrait === 1, 'interligne double, centré, retrait');
  // Espace réglé dans une version précédente : toujours imprimé, et retirable.
  verifier(!(await bouton('Ce passage garde un espace').isVisible()), 'pas de bouton « Retirer l’espace ajouté » sans espace réglé');
  await page.evaluate(() => window.__ambon.modifier((l) => Object.assign(l.blocs.find((x) => x.id === 'b_lecture').riche[0], { avant: 18, apres: 12 })));
  await attendre();
  const espace = () => paraPage(0).evaluate((p) => parseFloat(getComputedStyle(p).paddingTop));
  const garde = await espace();
  await bouton('Ce passage garde un espace').click();
  await attendre();
  b = await bloc('b_lecture');
  verifier(Math.abs(garde - 24) < 0.5 && (await espace()) === 0 && b.riche[0].avant === undefined && b.riche[0].apres === undefined, `ancien espace gardé à l’impression puis retiré (${garde} px)`);
  await page.locator('.barre-forme select').selectOption('libre');
  await page.locator('.modale input').fill('1,3');
  await page.locator('.modale button.principal').click();
  await attendre();
  verifier((await bloc('b_lecture')).riche[0].interligne === 1.3, 'interligne : valeur libre');
  await bouton('Afficher les espaces').click();
  await selectionner(0, 'quatre', true);
  await page.keyboard.type(' mot ajouté');
  await attendre();
  await capture('04-marques');
  b = await bloc('b_lecture');
  verifier(b.texte.includes('quatre mot ajouté cinq.') && !(await paraPage(0).innerHTML()).includes('marque'), 'marques affichées : frappe normale, rien dans la page');
  await bouton('Afficher les espaces').click();
  // Coupure entre deux pages : rien ne se perd, la mise en forme suit.
  const long = Array.from({ length: 260 }, (_, i) => `mot${i}`).join(' ');
  await ouvrir('b_lecture', { texte: `${long}\n\n${long}`, images: [] });
  for (const i of [0, 1]) {
    await saisie(i).click();
    await page.keyboard.press('Control+a');
    await bouton('Gras').click();
    await bouton('Plus petit').click();
  }
  await attendre();
  const morceaux = await page.evaluate(() => Array.from(document.querySelectorAll('.planche .bloc[data-bloc-id="b_lecture"]')).map((x) => Array.from(x.querySelectorAll('.corps p')).map((p) => [p.textContent, p.children.length === 1 && p.textContent === p.firstElementChild.textContent])));
  verifier(
    morceaux.length > 1 && morceaux.flat().map(([t]) => t).join(' ') === `${long} ${long}` && morceaux.flat().every(([, g]) => g),
    `texte mis en forme coupé sur ${morceaux.length} pages sans perte`,
  );
  verifier((await page.locator('.bandeau').textContent()).includes('Texte réduit sous 10 pt'), 'alerte de lisibilité pour un texte réduit à la main');

  // Commencer sur la page suivante.
  await ouvrir('b_psaume');
  const pageDe = (id) => page.evaluate((i) => window.__ambon.pagination().pages.findIndex((p) => p.fragments.some((f) => f.bloc.id === i)), id);
  const dessus = () => page.evaluate(() => window.__ambon.pagination().pages.find((p) => p.fragments.some((f) => f.bloc.id === 'b_psaume')).fragments[0].bloc.id);
  await page.evaluate(() => window.__ambon.modifier((l) => (l.blocs = l.blocs.filter((x) => ['b_titre', 'b_psaume'].includes(x.id)))));
  await attendre();
  const boutonPage = page.getByRole('button', { name: 'Commencer sur la page suivante' });
  verifier((await pageDe('b_psaume')) === 0, 'psaume sous le titre, page 1');
  await boutonPage.click();
  await attendre();
  verifier((await pageDe('b_psaume')) === 1 && (await dessus()) === 'b_psaume' && (await boutonPage.getAttribute('aria-pressed')) === 'true', 'page suivante : le psaume ouvre la page 2');
  verifier((await page.locator('.bandeau').textContent()).includes('Aucun débordement') && !(await page.getByRole('button', { name: 'Chercher de la place' }).count()), 'le blanc voulu n’est pas signalé');
  const exportees = await page.evaluate(async () => {
    await window.__ambon.preparerImpression('pdf-leger');
    const n = [...document.querySelectorAll('#impression .page')].findIndex((p) => p.querySelector('[data-bloc-id="b_psaume"]'));
    document.body.classList.remove('mode-impression');
    return n;
  });
  verifier(exportees === 1, 'export : même page');
  await capture('06-page-suivante');
  await page.locator('#btn-annuler').click();
  await attendre();
  verifier((await pageDe('b_psaume')) === 0, 'Annuler : retour en page 1');
  await boutonPage.click();
  await attendre();
  await boutonPage.click();
  await attendre();
  verifier((await pageDe('b_psaume')) === 0 && (await bloc('b_psaume')).pageSuivante === undefined, 'second clic : le bloc suit de nouveau le précédent');

  // Fenêtre flottante.
  await ouvrir('b_lecture', { texte: 'Premier mot ici.\n\nSecond paragraphe.', images: [] });
  const fenetre = page.locator('.fenetre-texte');
  await page.getByRole('button', { name: 'Agrandir le texte' }).click();
  verifier((await fenetre.locator('.saisie').count()) === 2 && (await page.locator('.panneau .saisie, .panneau .barre-forme').count()) === 0, 'fenêtre flottante : barre et cartes déplacées, pas dupliquées');
  await selectionner(0, 'Premier', true);
  await page.keyboard.type(' beau');
  await selectionner(0, 'beau');
  await bouton('Gras').click();
  await attendre();
  verifier((await paraPage(0).textContent()) === 'Premier beau mot ici.' && (await bloc('b_lecture')).riche[0].segments.some((s) => s.gras && s.texte === 'beau'), 'frappe et gras dans la fenêtre : la page suit');
  await page.keyboard.press('Control+z');
  await attendre();
  verifier((await fenetre.locator('.saisie').count()) === 2 && !(await bloc('b_lecture')).riche?.[0].segments.some((s) => s.gras), 'Ctrl+Z dans la fenêtre, qui reste ouverte');
  await capture('07-fenetre');
  const avantGlisse = await fenetre.boundingBox();
  await page.mouse.move(avantGlisse.x + 60, avantGlisse.y + 15);
  await page.mouse.down();
  await page.mouse.move(avantGlisse.x + 180, avantGlisse.y + 75, { steps: 4 });
  await page.mouse.up();
  const apresGlisse = await fenetre.boundingBox();
  verifier(Math.abs(apresGlisse.x - avantGlisse.x - 120) < 2 && Math.abs(apresGlisse.y - avantGlisse.y - 60) < 2, 'fenêtre déplacée par son titre');
  await page.mouse.move(apresGlisse.x + apresGlisse.width - 4, apresGlisse.y + apresGlisse.height - 4);
  await page.mouse.down();
  await page.mouse.move(apresGlisse.x + apresGlisse.width - 104, apresGlisse.y + apresGlisse.height - 84, { steps: 4 });
  await page.mouse.up();
  const reduite = await fenetre.boundingBox();
  verifier(Math.abs(apresGlisse.width - reduite.width - 100) < 3 && Math.abs(apresGlisse.height - reduite.height - 80) < 3, 'fenêtre redimensionnée par son coin');
  await page.locator('.liste-blocs .nom', { hasText: 'Psaume' }).click();
  await attendre();
  verifier((await fenetre.locator('> header').textContent()).includes('Psaume (test)'), 'la fenêtre suit le bloc choisi');
  await page.locator('.liste-blocs .nom').first().click();
  await attendre();
  verifier(!(await fenetre.isVisible()), 'bloc titre : fenêtre masquée');
  await page.locator('.liste-blocs .nom', { hasText: 'Première lecture' }).click();
  await attendre();
  await saisie(0).click();
  await page.keyboard.press('Escape');
  await attendre();
  verifier(!(await fenetre.isVisible()) && (await page.locator('.panneau .saisie').count()) === 2, 'Échap : le texte revient dans le panneau');

  await ouvrir('b_lecture', { texte: 'Il dit\u00a0: un deux.', images: [] });
  await selectionner(0, 'un');
  await bouton('Gras').click();
  await attendre();
  await page.setViewportSize({ width: 1280, height: 720 });
  await attendre();
  await capture('05-petit-ecran');
  // Aperçu et export : même contenu mis en forme ; enregistrement et relecture.
  const htmlPage = await paraPage(0).evaluate((p) => p.outerHTML);
  const htmlExport = await page.evaluate(async () => {
    await window.__ambon.preparerImpression('pdf-leger');
    return document.querySelector('#impression .bloc[data-bloc-id="b_lecture"] .corps p').outerHTML;
  });
  verifier(htmlPage === htmlExport, 'export identique à la page de l’éditeur');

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
