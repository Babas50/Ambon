// Test de bout en bout de la mise en forme des textes : barre, texte d'un seul tenant, coupures, annulation, rendu et export.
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
  // Panneau de droite et fenêtre flottante : l'ancien éditeur, gardé en secours. L'écriture sur la page : test-page.mjs.
  await page.addInitScript(() => localStorage.setItem('ambon.editeur', 'ancien'));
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
  const saisie = (i) => page.locator(`.para[data-para="${i}"]`);
  /** ↑ ↓ ✕ de la marge, pour le couplet du curseur. */
  const outil = async (i, nom) => {
    await saisie(i).click();
    await page.locator('.outils-para').getByRole('button', { name: nom }).click();
  };
  const bouton = (nom) => page.locator('.barre-forme').getByRole('button', { name: nom, exact: false });
  /** Sélectionne une partie de texte d'un couplet (ou pose le curseur après elle). */
  const selectionner = (i, texte, curseur = false) =>
    page.evaluate(
      ([n, t, c]) => {
        const z = document.querySelector(`.para[data-para="${n}"]`);
        z.closest('.saisie').focus();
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
  const noms = () => page.locator('.para').evaluateAll((els) => els.map((e) => e.dataset.nom));
  verifier((await page.locator('.saisie').count()) === 1 && (await noms()).join() === 'Refrain,Couplet 1,Couplet 2,Couplet 3', `une seule zone de saisie, un nom par strophe dans la marge (${await noms()})`);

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

  // Annuler et rétablir au clavier, depuis le texte.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Control+z').then(attendre);
  verifier(!(await bloc('b_chant')).riche?.[0].segments.some((s) => s.gras), 'Ctrl+Z défait la mise en forme');
  await page.keyboard.press('Control+y');
  await attendre();
  verifier((await bloc('b_chant')).riche[0].segments.some((s) => s.gras), 'Ctrl+Y la refait (le curseur est resté dans le texte)');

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
  await selectionner(1, 'ligne deux', true);
  await page.keyboard.press('Enter');
  await page.keyboard.type('ligne trois');
  await attendre();
  verifier((await bloc('b_chant')).riche[1].segments.at(-1).texte.endsWith('ligne deux\nligne trois'), 'Entrée en fin de couplet : une ligne de plus, sans nouveau couplet');

  // Suppression d'un couplet, Remettre, déplacement.
  await outil(2, /^Supprimer/);
  await attendre();
  const dansPage = () => page.locator('.planche .bloc[data-bloc-id="b_chant"]').first().textContent();
  verifier(!(await dansPage()).includes('Couplet deux') && (await noms()).join() === 'Refrain,Couplet 1,Couplet 3' && (await page.locator('.pied-texte').textContent()).includes('Couplet 2 retiré'), 'couplet retiré de la page et du texte, signalé en bas');
  await capture('02-couplet-retire');
  await page.getByRole('button', { name: /^Remettre/ }).click();
  await attendre();
  verifier((await dansPage()).includes('Couplet deux'), 'Remettre : le couplet revient');
  await outil(3, /^Monter/);
  await attendre();
  verifier((await noms()).join() === 'Refrain,Couplet 1,Couplet 3,Couplet 2', 'couplet déplacé');

  // Rétablir l'original.
  await page.getByRole('button', { name: /Revenir au texte/ }).click();
  await attendre();
  b = await bloc('b_chant');
  verifier(b.texte === chant.texte && !b.riche && (await page.getByRole('button', { name: /Revenir au texte/ }).isDisabled()), 'Rétablir l’original');

  // Une ligne vide commence un nouveau couplet.
  await ouvrir('b_chant', { ...chant, texte: '1. Un\nfin un\n\n2. Deux\nfin deux' });
  const texteBloc = async () => (await bloc('b_chant')).texte;
  await selectionner(0, 'fin un', true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nouveau');
  await attendre();
  verifier((await texteBloc()) === '1. Un\nfin un\n\nNouveau\n\n2. Deux\nfin deux' && (await noms()).join() === 'Couplet 1,Strophe 2,Couplet 2', `ligne vide : nouveau couplet (${JSON.stringify(await texteBloc())})`);
  await selectionner(2, '2. Deux', true);
  await page.keyboard.press('Enter');
  await page.keyboard.type('ligne insérée');
  await attendre();
  verifier((await texteBloc()).endsWith('2. Deux\nligne insérée\nfin deux'), 'Entrée au milieu puis frappe : une ligne de plus, sans couper le couplet');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await attendre();
  verifier((await texteBloc()).endsWith('ligne insérée\n\nfin deux') && (await noms()).length === 4, 'ligne laissée vide : le couplet est séparé en deux');

  // Sélection sur plusieurs couplets : mise en forme, copie, effacement et remplacement.
  const deA = (a, posA, b, posB) =>
    page.evaluate(
      ([i, pi, j, pj]) => {
        const borne = (n, pos) => {
          const w = document.createTreeWalker(document.querySelector(`.para[data-para="${n}"]`), NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            if (pos <= w.currentNode.length) return [w.currentNode, pos];
            pos -= w.currentNode.length;
          }
        };
        document.querySelector('.saisie').focus();
        getSelection().setBaseAndExtent(...borne(i, pi), ...borne(j, pj));
        return new Promise((ok) => setTimeout(ok, 30));
      },
      [a, posA, b, posB],
    );
  const trois = '1. abc\ndef\n\n2. ghi\njkl\n\n3. mno\npqr';
  await ouvrir('b_chant', { ...chant, texte: trois });
  await deA(0, 3, 2, 6);
  await bouton('Gras').click();
  await bouton('Centrer').click();
  await attendre();
  b = await bloc('b_chant');
  verifier(
    b.riche.map((p) => p.segments.filter((s) => s.gras).map((s) => s.texte).join('')).join('|') === 'abc\ndef|2. ghi\njkl|3. mno' && b.riche.every((p) => p.alignement === 'centre'),
    'gras et centré sur trois couplets à la fois',
  );
  await capture('08-plusieurs-couplets');
  const copie = await page.evaluate(() => {
    const d = new DataTransfer();
    document.querySelector('.saisie').dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }));
    return d.getData('text/plain');
  });
  verifier(copie === 'abc\ndef\n\n2. ghi\njkl\n\n3. mno', `copie avec les lignes vides (${JSON.stringify(copie)})`);
  await page.keyboard.press('Delete');
  await attendre();
  verifier((await texteBloc()) === '1. \npqr', `effacement sur trois couplets (${JSON.stringify(await texteBloc())})`);
  await page.locator('#btn-annuler').click();
  await attendre();
  verifier((await texteBloc()) === trois, 'Annuler ramène les trois couplets');
  await deA(0, 3, 1, 3);
  await page.keyboard.type('été ');
  await attendre();
  verifier((await texteBloc()) === '1. été ghi\njkl\n\n3. mno\npqr', `frappe à la place de deux couplets (${JSON.stringify(await texteBloc())})`);
  // Accent composé (^ puis e) sur une sélection de deux couplets : le navigateur change la structure, Ambon la refait.
  await deA(0, 3, 1, 3);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '^', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.insertText', { text: 'ê' });
  await attendre();
  verifier((await texteBloc()) === '1. êmno\npqr' && (await noms()).length === 1, `accent composé à la place de deux couplets (${JSON.stringify(await texteBloc())})`);
  await page.keyboard.type('!');
  await attendre();
  verifier((await texteBloc()) === '1. ê!mno\npqr', `la frappe continue au bon endroit (${JSON.stringify(await texteBloc())})`);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Rien');
  await attendre();
  verifier((await texteBloc()) === 'Rien', 'tout sélectionner, effacer, réécrire');
  // Suppr à la fin d'un couplet, mot effacé en entier.
  await ouvrir('b_chant', { ...chant, texte: 'un\n\ndeux' });
  await selectionner(0, 'un', true);
  await page.keyboard.press('Delete');
  await attendre();
  verifier((await texteBloc()) === 'un\ndeux', 'Suppr en fin de couplet : couplets réunis');
  await page.keyboard.press('Control+Backspace');
  await page.keyboard.type('x');
  await attendre();
  verifier((await texteBloc()) === 'x\ndeux', `mot effacé au clavier (${JSON.stringify(await texteBloc())})`);

  // Ctrl+Entrée, sur un chant sans lignes vides ; retour arrière pour recoller.
  await ouvrir('b_chant', { ...chant, texte: '1. Couplet un\nligne deux\n2. Couplet deux\nligne deux' });
  verifier((await noms()).length === 1, 'chant sans ligne vide : un seul couplet');
  await selectionner(0, '1. Couplet un\nligne deux', true);
  await page.keyboard.press('Control+Enter');
  await attendre();
  verifier((await noms()).join() === 'Couplet 1,Couplet 2' && (await bloc('b_chant')).texte === '1. Couplet un\nligne deux\n\n2. Couplet deux\nligne deux', 'Ctrl+Entrée : deux couplets');
  await page.keyboard.press('Backspace');
  await attendre();
  verifier((await bloc('b_chant')).texte === '1. Couplet un\nligne deux\n2. Couplet deux\nligne deux', 'retour arrière en début de couplet : couplets réunis');

  // Collage d'un chant entier : un couplet par strophe.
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
    await deA(i, 0, i, long.length);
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

  // L'aperçu suit le passage en cours d'édition.
  const suite = Array.from({ length: 12 }, (_, i) => `Repère${i} ${Array.from({ length: 45 }, (_, j) => `mot${j}`).join(' ')}`).join('\n\n');
  await ouvrir('b_lecture', { texte: suite, images: [] });
  const haut = () => page.locator('.apercu').evaluate((e) => e.scrollTop);
  const visible = (t) =>
    page.evaluate((x) => {
      const r = [...document.querySelectorAll('.planche .bloc[data-bloc-id="b_lecture"] p')].find((p) => p.textContent.startsWith(x)).getBoundingClientRect();
      const v = document.querySelector('.apercu').getBoundingClientRect();
      return r.top >= v.top && r.top < v.bottom;
    }, t);
  verifier(!(await visible('Repère11')), 'suivi : le dernier paragraphe est hors de la vue au départ');
  await selectionner(11, 'mot3', true);
  await attendre();
  verifier(await visible('Repère11'), 'suivi : la vue va au paragraphe du curseur');
  await page.locator('.apercu').hover({ position: { x: 100, y: 100 } });
  await page.mouse.wheel(0, -5000);
  await attendre();
  const alaMain = await haut();
  await page.keyboard.type(' lettres');
  await attendre();
  verifier((await haut()) === alaMain && !(await visible('Repère11')), 'suivi : la frappe ne ramène pas la vue après un défilement à la main');
  await selectionner(10, 'mot3', true);
  await attendre();
  verifier(await visible('Repère10'), 'suivi : reprise au changement de paragraphe');
  const fixe = await haut();
  await page.keyboard.type(' encore');
  await attendre();
  verifier((await haut()) === fixe, 'suivi : la vue reste fixe pendant la frappe');
  await page.locator('.liste-blocs li').first().locator('.nom').click();
  await attendre();
  verifier((await haut()) < 100, 'suivi : bloc choisi dans la liste, la vue y va');

  // Fenêtre flottante.
  await ouvrir('b_lecture', { texte: 'Premier mot ici.\n\nSecond paragraphe.', images: [] });
  const fenetre = page.locator('.fenetre-texte');
  verifier((await page.getByRole('button', { name: 'Agrandir le texte' }).count()) === 1 && (await page.locator('.cadre-texte > .agrandir').count()) === 1, 'une seule commande pour agrandir : l’icône, dans le coin du texte');
  await capture('09-panneau');
  await page.getByRole('button', { name: 'Agrandir le texte' }).click();
  verifier((await fenetre.locator('.saisie').count()) === 1 && (await fenetre.locator('.para').count()) === 2 && (await page.locator('.panneau .saisie, .panneau .barre-forme').count()) === 0, 'fenêtre flottante : barre et texte déplacés, pas dupliqués');
  await selectionner(0, 'Premier', true);
  await page.keyboard.type(' beau');
  await selectionner(0, 'beau');
  await bouton('Gras').click();
  await attendre();
  verifier((await paraPage(0).textContent()) === 'Premier beau mot ici.' && (await bloc('b_lecture')).riche[0].segments.some((s) => s.gras && s.texte === 'beau'), 'frappe et gras dans la fenêtre : la page suit');
  await page.keyboard.press('Control+z');
  await attendre();
  verifier((await fenetre.locator('.para').count()) === 2 && !(await bloc('b_lecture')).riche?.[0].segments.some((s) => s.gras), 'Ctrl+Z dans la fenêtre, qui reste ouverte');
  await capture('07-fenetre');
  // Zoom d'affichage : l'écran change, pas le livret.
  const police = () => fenetre.locator('.saisie').evaluate((e) => getComputedStyle(e).fontSize);
  const livretAvant = await page.evaluate(() => JSON.stringify(window.__ambon.livret()));
  const pageAvant = await paraPage(0).evaluate((e) => getComputedStyle(e).fontSize);
  const mention = () => fenetre.locator('.mention-zoom').textContent();
  verifier((await police()) === '24px' && (await mention()) === 'Texte agrandi à l’écran, taille imprimée inchangée.', 'fenêtre : agrandie à 150 %, et c’est dit');
  const tailles = [];
  for (const z of ['100 %', '125 %']) {
    await fenetre.getByRole('button', { name: z, exact: true }).click();
    tailles.push(await police());
  }
  verifier(tailles.join() === '16px,20px' && (await page.evaluate(() => localStorage.getItem('ambon.fenetre.zoom'))) === '125', `zoom 100 et 125 %, gardé pour la suite (${tailles})`);
  verifier((await page.evaluate(() => JSON.stringify(window.__ambon.livret()))) === livretAvant && (await paraPage(0).evaluate((e) => getComputedStyle(e).fontSize)) === pageAvant, 'zoom : livret et page inchangés');
  await fenetre.getByRole('button', { name: '150 %', exact: true }).click();
  const avantGlisse = await fenetre.boundingBox();
  await page.mouse.move(avantGlisse.x + 60, avantGlisse.y + 15);
  await page.mouse.down();
  await page.mouse.move(avantGlisse.x - 60, avantGlisse.y - 45, { steps: 4 });
  await page.mouse.up();
  const apresGlisse = await fenetre.boundingBox();
  verifier(Math.abs(apresGlisse.x - avantGlisse.x + 120) < 2 && Math.abs(apresGlisse.y - avantGlisse.y + 60) < 2, 'fenêtre déplacée par son titre');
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
  verifier(!(await fenetre.isVisible()) && (await page.locator('.panneau .para').count()) === 2, 'Échap : le texte revient dans le panneau');
  await page.locator('.planche .bloc[data-bloc-id="b_psaume"]').first().dblclick({ position: { x: 40, y: 30 } });
  await attendre();
  verifier((await fenetre.isVisible()) && (await fenetre.locator('> header').textContent()).includes('Psaume (test)') && (await page.evaluate(() => document.activeElement.className)) === 'saisie', 'double-clic sur la page : la fenêtre s’ouvre, prête à écrire');
  await page.getByRole('button', { name: 'Réduire' }).click();
  await attendre();
  verifier(!(await fenetre.isVisible()), 'Réduire : le texte revient dans le panneau');
  await page.locator('.planche .bloc[data-bloc-id="b_titre"]').first().dblclick({ position: { x: 200, y: 20 } });
  await attendre();
  verifier(!(await fenetre.isVisible()), 'double-clic sur le titre du livret : pas de fenêtre');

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
