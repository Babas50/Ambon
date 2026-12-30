// Test de bout en bout de l'écriture sur la page : frappe, coupures entre pages et colonnes, couplets, titres, accents,
// images, volet, zoom, annulation, et fidélité de la page à l'impression.
// Usage : npm run test:page  (captures dans test-output/page/)

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const racine = path.resolve('dist');
const sortie = path.resolve('test-output', 'page');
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

const erreurs = [];
const navigateur = await chromium.launch();
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  
  page.on('pageerror', (e) => erreurs.push(e.stack ?? e.message));
  page.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  const capture = (nom) => page.screenshot({ path: path.join(sortie, `${nom}.png`) });
  const pause = (ms = 90) => page.waitForTimeout(ms);
  const ouvrir = async (id, valeurs) => {
    await page.goto(url);
    await page.waitForSelector('body[data-pret="1"]');
    if (valeurs) await page.evaluate(([i, v]) => window.__ambon.modifier((l) => Object.assign(l.blocs.find((b) => b.id === i), v)), [id, valeurs]);
    await pause();
  };
  const bloc = (id) => page.evaluate((i) => window.__ambon.livret().blocs.find((b) => b.id === i), id);
  const texte = async (id) => (await bloc(id)).texte;
  /** Point à l'écran juste avant le caractère `decalage` après `t`, dans le premier morceau de page qui contient `t`. */
  const point = (id, t, decalage = 0) =>
    page.evaluate(
      ([i, cherche, d]) => {
        for (const p of document.querySelectorAll(`.planche .bloc[data-bloc-id="${i}"] :is(p, h1, h2, .sous-titre)`)) {
          const k = p.textContent.indexOf(cherche);
          if (k < 0) continue;
          let reste = k + d;
          const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            const n = w.currentNode;
            if (reste <= n.length) {
              const zone = document.querySelector('.apercu');
              const r = document.createRange();
              r.setStart(n, reste);
              const lire = () => r.getClientRects()[0] ?? n.parentElement.getBoundingClientRect();
              zone.scrollTop += lire().top - zone.getBoundingClientRect().top - 200;
              zone.scrollLeft += lire().left - zone.getBoundingClientRect().left - 300;
              const c = lire();
              return { x: c.left, y: c.top + c.height / 2 };
            }
            reste -= n.length;
          }
        }
        throw new Error(`introuvable : ${cherche}`);
      },
      [id, t, decalage],
    );
  const cliquer = async (id, t, decalage = 0) => {
    const p = await point(id, t, decalage);
    await page.mouse.click(p.x, p.y);
    await pause(30);
  };
  /** Ce que le navigateur montre comme sélection. */
  const curseur = () =>
    page.evaluate(() => {
      const s = getSelection();
      if (!s.rangeCount) return null;
      const el = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode.parentElement;
      const p = el.closest('p, h1, h2, .sous-titre');
      if (!p) return null;
      const r = document.createRange();
      r.selectNodeContents(p);
      r.setEnd(s.anchorNode, s.anchorOffset);
      return { avant: r.toString(), choisi: s.toString(), page: p.closest('.page').dataset.cle, focus: document.activeElement.classList.contains('planche') };
    });
  const taper = (t) => page.keyboard.type(t);
  const barre = (nom) => page.locator('.barre-page').getByRole('button', { name: nom, exact: false }).first();
  const imprimee = (id) => page.evaluate((i) => [...document.querySelectorAll(`.planche .bloc[data-bloc-id="${i}"] .corps p`)].map((p) => p.textContent), id);

  // 1. Écrire là où on clique.
  await ouvrir('b_chant');
  await capture('01-ouverture');
  await cliquer('b_chant', 'ligne deux', 6);
  await taper('nouvelle ');
  const t1 = await texte('b_chant');
  verifier(t1.includes('ligne nouvelle deux du couplet'), 'la frappe s’écrit à l’endroit du clic');
  const c1 = await curseur();
  verifier(c1.focus && c1.avant.endsWith('ligne nouvelle '), `le curseur suit la frappe (${c1.avant.slice(-15)})`);
  verifier((await page.locator('.chemin').textContent()).includes('›'), `emplacement affiché : ${await page.locator('.chemin').textContent()}`);
  await capture('02-frappe');
  await page.keyboard.press('Control+z');
  await pause();
  verifier(!(await texte('b_chant')).includes('nouvelle'), 'une seule annulation défait la frappe');
  await taper('X');
  await pause();
  verifier((await texte('b_chant')).includes('X'), 'on peut écrire tout de suite après une annulation');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  await pause();
  verifier((await texte('b_chant')).includes('X'), 'rétablir');

  // 2. La page à l'écran est celle de l'impression, à tous les zooms : mêmes lignes, mêmes hauteurs.
  const fidelite = () =>
    page.evaluate(async () => {
      const lire = (racine, echelle) =>
        [...racine.querySelectorAll('.page')].map((p) => {
          const o = p.getBoundingClientRect();
          return [...p.querySelectorAll('.corps p, h1, h2, .sous-titre')].flatMap((e) => {
            const r = document.createRange();
            r.selectNodeContents(e);
            return [...r.getClientRects()].map((c) => [c.left - o.left, c.top - o.top, c.width].map((v) => Math.round(v / echelle)).join(','));
          });
        });
      const premiere = document.querySelector('.planche .page');
      const ecran = lire(document.querySelector('.planche'), premiere.getBoundingClientRect().width / premiere.offsetWidth);
      await window.__ambon.preparerImpression('pdf-leger');
      const imp = document.querySelector('#impression');
      document.body.classList.remove('mode-impression');
      imp.style.cssText = 'display:block;position:absolute;left:0;top:0;visibility:hidden';
      const papier = lire(imp, 1);
      imp.style.cssText = '';
      imp.replaceChildren();
      let ecart = 0;
      let n = 0;
      ecran.forEach((lignes, i) => {
        if (lignes.length !== papier[i].length) ecart = 999;
        else lignes.forEach((l, k) => {
          n++;
          const [a, b] = [l.split(','), papier[i][k].split(',')];
          a.forEach((v, j) => (ecart = Math.max(ecart, Math.abs(v - b[j]))));
        });
      });
      return { ecart, n };
    });
  await ouvrir('b_chant');
  const f1 = await fidelite();
  verifier(f1.n > 40 && f1.ecart <= 1, `page à l’écran identique à l’impression (${f1.n} lignes, écart ${f1.ecart} px)`);
  await ouvrir('b_chant');
  await cliquer('b_lecture', 'Paragraphe 1');
  await page.locator('.pied-editeur select').selectOption('1.5');
  await pause();
  const f2 = await fidelite();
  verifier(f2.ecart <= 1, `identique aussi à 150 % (écart ${f2.ecart} px)`);

  await ouvrir('b_chant');
  await barre('Afficher les espaces').click();
  await pause();
  const f3 = await fidelite();
  const nMarques = await page.locator('.marques-page > span').count();
  const fins = await page.locator('.marques-page > span', { hasText: '¶' }).count();
  verifier(fins === 17, `une marque de fin par paragraphe, même coupé (${fins})`);
  verifier(f3.ecart <= 1 && nMarques > 300, `identique avec les marques affichées (${nMarques} marques, écart ${f3.ecart} px)`);
  await cliquer('b_chant', 'ligne deux', 0);
  const tm = Date.now();
  await taper('a'.repeat(20));
  verifier((Date.now() - tm) / 20 < 80, `frappe avec les marques : ${Math.round((Date.now() - tm) / 20)} ms par touche`);
  await capture('02-marques');

  // 3. Entrée, ligne vide, nouveau couplet, retour arrière.
  await ouvrir('b_chant');
  await cliquer('b_chant', 'ligne quatre du couplet de test.', 32);
  await page.keyboard.press('Enter');
  await taper('ligne cinq');
  verifier((await texte('b_chant')).includes('ligne quatre du couplet de test.\nligne cinq'), 'Entrée passe à la ligne');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await pause();
  verifier((await page.locator('.planche p.fantome-saisie').count()) === 1, 'deux fois Entrée : une place s’ouvre pour un nouveau couplet');
  await taper('Couplet neuf');
  await pause();
  const t3 = await texte('b_chant');
  verifier(t3.includes('ligne cinq\n\nCouplet neuf\n\n'), 'nouveau couplet écrit à sa place');
  verifier((await imprimee('b_chant')).includes('Couplet neuf'), 'nouveau couplet visible sur la page');
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await pause();
  verifier((await texte('b_chant')).includes('ligne cinq\nCouplet neuf'), 'retour arrière au début : les deux couplets se rejoignent');
  // Un couplet ouvert puis abandonné disparaît.
  await ouvrir('b_chant');
  const avant3 = (await bloc('b_chant')).texte;
  await cliquer('b_chant', 'ligne quatre du couplet de test.', 32);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await cliquer('b_chant', 'ligne trois', 3);
  await pause();
  verifier((await texte('b_chant')) === avant3 && (await page.locator('.planche p.fantome-saisie').count()) === 0, 'un couplet laissé vide disparaît');
  // Entrée au milieu puis départ : la ligne vide sépare deux couplets.
  await cliquer('b_chant', 'ligne deux', 0);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await pause();
  verifier((await texte('b_chant')).includes('du couplet de test\n\nligne deux'), 'une ligne laissée vide sépare deux couplets');
  await page.keyboard.press('Control+z');
  await pause();
  verifier((await texte('b_chant')) === avant3, 'la séparation s’annule');
  // Suppr et effacement par mot.
  await cliquer('b_chant', 'ligne deux', 0);
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+Delete');
  verifier((await texte('b_chant')).includes('\n deux du couplet'), 'Suppr, puis Ctrl+Suppr par mot');

  // 4. Texte coupé entre deux pages : écrire de chaque côté de la coupure, choisir à travers elle.
  // Chaque mot porte un numéro : un passage ne se trouve qu'à un seul endroit.
  let numero = 0;
  const phrases = (n) => Array.from({ length: n }, () => ['Phrase', 'du', 'long', 'paragraphe', 'pour', 'essayer', 'la', 'coupure'].map((m) => `${m}${++numero}`).join(' ') + '.').join(' ');
  await ouvrir('b_lecture', { texte: `${phrases(30)}\n\n${phrases(30)}`, images: [] });
  const coupure = () =>
    page.evaluate(() => {
      const ps = [...document.querySelectorAll('.planche .bloc[data-bloc-id="b_lecture"] .corps p')];
      const k = ps.findIndex((p, i) => i && p.dataset.p === ps[i - 1].dataset.p);
      return k < 0 ? null : { fin: ps[k - 1].textContent.slice(-25), debut: ps[k].textContent.slice(0, 25), decalage: Number(ps[k].dataset.debut), pages: [ps[k - 1], ps[k]].map((p) => p.closest('.page').dataset.cle) };
    });
  const co = await coupure();
  verifier(co && co.pages[0] !== co.pages[1] && co.decalage > 0, `paragraphe coupé entre ${co?.pages.join(' et ')}`);
  await cliquer('b_lecture', co.debut, 3);
  await taper('ZZZ');
  await pause();
  verifier((await texte('b_lecture')).includes(`${co.debut.slice(0, 3)}ZZZ${co.debut.slice(3)}`), 'frappe juste après la coupure, au bon endroit');
  const c4 = await curseur();
  verifier(c4.avant.endsWith('ZZZ') && c4.focus, `curseur gardé après la coupure (${c4.page})`);
  await page.keyboard.press('Control+z');
  await pause();
  await cliquer('b_lecture', co.fin, 25);
  await taper(' YYY');
  await pause();
  verifier((await texte('b_lecture')).includes(`${co.fin} YYY ${co.debut}`), 'frappe juste avant la coupure, au bon endroit');
  await page.keyboard.press('Control+z');
  await pause();
  // Retour arrière au début de la page suivante : l'espace de la coupure est effacée, les mots se touchent.
  await cliquer('b_lecture', co.debut, 0);
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await pause();
  verifier((await texte('b_lecture')).includes(`${co.fin}${co.debut}`), 'retour arrière au début d’une page');
  await page.keyboard.press('Control+z');
  await pause();
  // Sélection à la souris d'une page à l'autre, puis gras.
  await page.locator('.pied-editeur select').selectOption('page');
  await pause();
  // Les deux morceaux peuvent être sur deux rangées de pages : la coupure au milieu de l'écran.
  await page.evaluate((debut) => {
    const p = [...document.querySelectorAll('.planche .bloc[data-bloc-id="b_lecture"] .corps p')].find((x) => x.textContent.startsWith(debut));
    const zone = document.querySelector('.apercu');
    const r = zone.getBoundingClientRect();
    zone.scrollTop += p.getBoundingClientRect().top - r.top - r.height / 2;
  }, co.debut);
  const lieux = await page.evaluate(
    ([fin, debut]) => {
      const ps = [...document.querySelectorAll('.planche .bloc[data-bloc-id="b_lecture"] .corps p')];
      const r = document.createRange();
      const pos = (p, k) => (r.setStart(p.firstChild, k), r.getClientRects()[0]);
      const a = ps.find((p) => p.textContent.endsWith(fin));
      const b = ps.find((p) => p.textContent.startsWith(debut));
      const [x, y] = [pos(a, a.textContent.length - 10), pos(b, 10)];
      return [x, y].map((c) => ({ x: c.left, y: c.top + c.height / 2 }));
    },
    [co.fin, co.debut],
  );
  await page.mouse.move(lieux[0].x, lieux[0].y);
  await page.mouse.down();
  await page.mouse.move(lieux[1].x, lieux[1].y, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.press('Control+g');
  await pause();
  const gras = (await bloc('b_lecture')).riche.flatMap((p) => p.segments).filter((s) => s.gras).map((s) => s.texte).join('|');
  verifier(gras === `${co.fin.slice(-10)} ${co.debut.slice(0, 10)}`, `sélection à travers deux pages mise en gras (« ${gras} »)`);
  await capture('04-coupure');
  await taper('remplacé');
  await pause();
  verifier((await texte('b_lecture')).includes(`${co.fin.slice(0, -10)}remplacé${co.debut.slice(10)}`), 'taper remplace la sélection des deux pages');

  // 5. Deux colonnes : écrire au début de la seconde.
  await ouvrir('b_evangile', { texte: `${phrases(6)}\n\n${phrases(6)}\n\n${phrases(6)}` });
  const colB = await page.evaluate(() => document.querySelector('.planche .bloc[data-bloc-id="b_evangile"] .colonne-b p').textContent.slice(0, 30));
  await cliquer('b_evangile', colB, 4);
  await taper('COL');
  await pause();
  verifier((await texte('b_evangile')).includes(`${colB.slice(0, 4)}COL${colB.slice(4)}`), 'frappe au début de la seconde colonne');
  const aDroite = await page.evaluate(() => {
    const p = document.querySelector('.planche .bloc[data-bloc-id="b_evangile"]').closest('.page').getBoundingClientRect();
    return document.querySelector('.calque .outils-para').getBoundingClientRect().left > p.left + p.width / 2;
  });
  verifier(aDroite, 'boutons du passage dans la marge de droite pour la seconde colonne');
  await capture('05-colonnes');

  // 6. Boutons de la marge : descendre, supprimer, remettre.
  await ouvrir('b_chant');
  await cliquer('b_chant', '1. Ligne un', 4);
  await capture('06-marge');
  await page.locator('.calque .outils-para').getByRole('button', { name: 'Descendre' }).click();
  await pause();
  const p6 = await imprimee('b_chant');
  verifier(p6.findIndex((p) => p.startsWith('2.')) < p6.findIndex((p) => p.startsWith('1.')), 'couplet descendu');
  await page.locator('.calque .outils-para').getByRole('button', { name: 'Supprimer' }).click();
  await pause();
  verifier(!(await imprimee('b_chant')).some((p) => p.startsWith('1.')), 'couplet retiré de la page');
  await page.locator('.pied-editeur').getByRole('button', { name: /Remettre/ }).click();
  await pause();
  verifier((await imprimee('b_chant')).some((p) => p.startsWith('1.')), '« Remettre » le ramène');

  // 7. Titres : bloc, livret, sous-titre.
  const titre0 = (await bloc('b_chant')).titre;
  await ouvrir('b_chant');
  await cliquer('b_chant', titre0, 0);
  await page.keyboard.press('End');
  await taper(' : essai');
  verifier((await bloc('b_chant')).titre === `${titre0} : essai`, 'titre du bloc modifié sur la page');
  verifier((await page.locator('.liste-blocs li[aria-selected="true"]').textContent()).includes(': essai'), 'le plan suit le titre');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await pause();
  verifier((await bloc('b_chant')).titre === '' && (await curseur())?.focus, 'titre effacé, curseur gardé');
  await taper('Entrée');
  await page.keyboard.press('Enter');
  await taper('AA');
  await pause();
  const b7 = await bloc('b_chant');
  verifier(b7.titre === 'Entrée' && b7.texte.startsWith('AA'), 'titre réécrit, puis Entrée mène au texte');
  await cliquer('b_titre', 'Messe', 5);
  await taper(' solennelle');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+a');
  await taper('Paroisse Saint-Test');
  await pause();
  const bt = await bloc('b_titre');
  verifier(bt.titre.startsWith('Messe solennelle') && bt.sousTitre === 'Paroisse Saint-Test', `titre et sous-titre du livret (${bt.titre} / ${bt.sousTitre})`);

  // 8. Accent composé (touche morte ^ puis e), dans un texte et sur une sélection.
  await ouvrir('b_chant');
  const cdp = await page.context().newCDPSession(page);
  const accent = async (lettre) => {
    await cdp.send('Input.imeSetComposition', { text: '^', selectionStart: 1, selectionEnd: 1 });
    await pause(120);
    await cdp.send('Input.insertText', { text: lettre });
    await pause();
  };
  await cliquer('b_chant', 'ligne deux', 6);
  await accent('ê');
  verifier((await texte('b_chant')).includes('ligne êdeux'), 'accent composé écrit une seule fois');
  verifier((await imprimee('b_chant')).some((p) => p.includes('ligne êdeux')) && !(await imprimee('b_chant')).some((p) => p.includes('^')), 'page refaite après l’accent');
  await taper('t');
  verifier((await texte('b_chant')).includes('ligne êtdeux'), 'la frappe continue après l’accent');
  await page.keyboard.down('Shift');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  await accent('î');
  verifier((await texte('b_chant')).includes('ligne êtî du'), 'accent composé à la place d’une sélection');

  // 9. Style en attente, collage, copie.
  await ouvrir('b_chant');
  await cliquer('b_chant', 'ligne deux', 6);
  await barre('Texte rouge').click();
  await taper('rouge ');
  await pause();
  verifier((await bloc('b_chant')).riche.flatMap((p) => p.segments).some((s) => s.rouge && s.texte === 'rouge '), 'couleur choisie avant de taper');
  const coller = (t) =>
    page.evaluate((x) => {
      const d = new DataTransfer();
      d.setData('text/plain', x);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
    }, t);
  await cliquer('b_lecture', 'Paragraphe 2', 0);
  await coller('Collé un.\n\nCollé deux.');
  await pause();
  verifier((await texte('b_lecture')).includes('\n\nCollé un.\n\nCollé deux.\n\nParagraphe 2'), 'collage de deux paragraphes');
  await cliquer('b_lecture', 'Collé deux', 2);
  await page.keyboard.press('Control+a');
  const copie = await page.evaluate(() => {
    const d = new DataTransfer();
    document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }));
    return d.getData('text/plain');
  });
  verifier(copie === (await texte('b_lecture')), 'Ctrl+A et copie : tout le texte du bloc, et lui seul');

  // 10. Bloc : colonnes, page suivante, ordre ; frappe rapide.
  await ouvrir('b_lecture');
  await cliquer('b_lecture', 'Paragraphe 1', 3);
  await barre('Texte sur 2 colonnes').click();
  await pause();
  verifier((await bloc('b_lecture')).colonnes === 2 && (await barre('Texte sur 2 colonnes').getAttribute('aria-pressed')) === 'true', 'passage à deux colonnes');
  await taper('Q');
  verifier((await texte('b_lecture')).startsWith('ParQagraphe 1'), 'le curseur reste au même endroit après un réglage');
  await barre('Ce bloc commence toujours').click();
  await pause();
  verifier((await curseur()).page === 'p2', 'page suivante : le bloc et le curseur changent de page');
  const t0 = Date.now();
  await taper('a'.repeat(60));
  const parTouche = (Date.now() - t0) / 60;
  verifier(parTouche < 60, `frappe suivie : ${Math.round(parTouche)} ms par touche`);

  // 11. Images : sélection, largeur, poignée, clavier.
  await ouvrir('b_lecture');
  const h10 = await page.locator('.barre-page').evaluate((e) => e.offsetHeight);
  await page.locator('.planche .bloc[data-bloc-id="b_lecture"] img.image-bloc').first().click();
  await pause();
  await capture('11-image');
  verifier(await page.locator('.barre-page.sur-image').isVisible(), 'image choisie : la barre montre ses réglages');
  const hauteur = () => page.locator('.barre-page').evaluate((e) => e.offsetHeight);
  const h11 = await hauteur();
  await cliquer('b_evangile', 'Paragraphe 1', 2);
  const h12 = await hauteur();
  await cliquer('b_titre', 'Messe', 2);
  verifier(h10 === h11 && h11 === h12 && h12 === (await hauteur()), `la barre garde sa hauteur d’une sélection à l’autre (${h10}, ${h11}, ${h12} px)`);
  await page.locator('.planche .bloc[data-bloc-id="b_lecture"] img.image-bloc').first().click();
  await pause();
  const l0 = (await bloc('b_lecture')).images[0];
  await page.evaluate(() => (document.querySelector('.apercu').scrollTop = 200));
  const po = await page.locator('.poignee-image').boundingBox();
  const sens = l0.position.includes('droite') ? -1 : 1;
  await page.mouse.move(po.x + 7, po.y + 7);
  await page.mouse.down();
  await page.mouse.move(po.x + 7 + 40 * sens, po.y + 20, { steps: 6 });
  await page.mouse.up();
  await pause();
  const l1 = (await bloc('b_lecture')).images[0];
  verifier(l1.largeur > l0.largeur, `poignée : largeur de ${l0.largeur} à ${l1.largeur} %`);
  await page.keyboard.press('Control+z');
  await pause();
  verifier((await bloc('b_lecture')).images[0].largeur === l0.largeur, 'largeur annulée en une fois');
  await page.keyboard.press('Delete');
  await pause();
  verifier((await bloc('b_lecture')).images.length === 0, 'Suppr retire l’image choisie');
  await cliquer('b_evangile', 'Paragraphe 1', 2);
  await page.locator('.image-du-bloc').first().click();
  await pause();
  verifier(await page.locator('.barre-page.sur-image').isVisible(), 'filigrane atteint depuis la barre');
  // Glisser depuis le volet.
  await page.locator('.rail [data-volet="images"]').click();
  await page.locator('.planche .bloc[data-bloc-id="b_lecture"]').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const v = await page.locator('.vignette').first().boundingBox();
  const cible = await page.locator('.planche .bloc[data-bloc-id="b_lecture"]').first().boundingBox();
  await page.mouse.move(v.x + 20, v.y + 20);
  await page.mouse.down();
  await page.mouse.move(cible.x + cible.width / 2, cible.y + cible.height / 2, { steps: 8 });
  await page.mouse.move(cible.x + cible.width - 20, cible.y + cible.height / 2, { steps: 4 });
  await capture('11-glisser');
  await page.mouse.up();
  await pause();
  verifier((await bloc('b_lecture')).images[0]?.position === 'milieu-droite', 'image glissée du volet, position aimantée');

  // 12. Volet : insérer un chant après le bloc, puis remplir un bloc vide.
  await page.evaluate(() => {
    const t = new Date().toISOString();
    localStorage.setItem('ambon.bdd.chants', JSON.stringify([{ id: 'c1', titre: 'Chant du volet', refrain: 'Refrain du volet', couplets: ['Couplet du volet'], moments: [], temps: [], etiquettes: [], utilisations: [], favori: false, cree: t, modifie: t }]));
  });
  await ouvrir('b_lecture');
  await cliquer('b_lecture', 'Paragraphe 1', 2);
  await page.locator('.ajouter-ici').click();
  await page.locator('.volet .ligne-choix').first().waitFor();
  verifier(await page.locator('.trait-insertion').isVisible(), 'trait doré à l’endroit de l’insertion');
  await capture('12-volet');
  await page.locator('.volet .ligne-choix').first().click();
  await pause();
  const ordre = await page.evaluate(() => window.__ambon.livret().blocs.map((b) => b.titre));
  const iL = await page.evaluate(() => window.__ambon.livret().blocs.findIndex((b) => b.id === 'b_lecture'));
  verifier(ordre[iL + 1] === 'Chant du volet', `chant inséré après le bloc (${ordre[iL + 1]})`);
  await page.locator('.rail [data-volet="plan"]').click();
  await page.locator('.ajout-blocs').getByRole('button', { name: '+ Chant' }).click();
  await pause();
  await capture('12-bloc-vide');
  verifier((await page.locator('.fantome-saisie[data-invite]').count()) === 1 && (await curseur())?.focus, 'bloc vide : invite, curseur prêt');
  const nb = await page.evaluate(() => window.__ambon.livret().blocs.length);
  await page.locator('.rail [data-volet="chants"]').click();
  await page.locator('.volet .ligne-choix').first().click();
  await pause();
  verifier((await page.evaluate(() => window.__ambon.livret().blocs.length)) === nb, 'un bloc vide est rempli au lieu d’en ajouter un');
  await page.locator('.rail [data-volet="plan"]').click();
  await page.locator('.ajout-blocs').getByRole('button', { name: '+ Texte' }).click();
  await taper('Premiers mots');
  await pause();
  verifier((await page.evaluate(() => window.__ambon.livret().blocs.some((b) => b.texte === 'Premiers mots'))), 'écrire dans un bloc neuf');

  // 13. Débordement, puis aperçu et retour.
  await ouvrir('b_evangile', { texte: Array.from({ length: 34 }, () => phrases(6)).join('\n\n') });
  verifier((await page.locator('.etat-pages .alerte').textContent()).includes('Dépasse de'), `débordement : ${await page.locator('.etat-pages .alerte').textContent()}`);
  verifier((await page.locator('.planche .page-en-trop').count()) > 0, 'page en trop affichée');
  await page.locator('.jauges button').last().click();
  await pause(600);
  await capture('13-debordement');
  await page.getByRole('button', { name: 'Aperçu avant impression' }).click();
  await pause(200);
  verifier(!(await page.locator('.barre-page').isVisible()) && (await page.locator('.ap-vue').isVisible()), 'aperçu avant impression');
  await page.locator('.ap-vue .bloc[data-bloc-id="b_psaume"]').first().click();
  await pause();
  verifier((await page.locator('.planche').isVisible()) && (await curseur())?.focus && (await page.locator('.chemin').textContent()).startsWith('Psaume'), 'clic dans l’aperçu : retour à l’édition, dans ce bloc');
  await page.locator('.etat-pages').getByRole('button', { name: 'Mise en page automatique' }).click();
  await page.locator('.modale').getByRole('button', { name: 'Ajouter une feuille' }).click();
  await pause(300);
  verifier((await page.evaluate(() => window.__ambon.livret().pages)) === 8, 'feuille ajoutée après confirmation');

  // 13 bis. Réglages rares, dans la barre : rétablir l'original, titre à ajouter, logo.
  await ouvrir('b_chant');
  const origine = await texte('b_chant');
  await cliquer('b_chant', 'ligne deux', 0);
  await taper('modifié ');
  await page.getByRole('button', { name: 'Rétablir l’original' }).click();
  await pause();
  verifier((await texte('b_chant')) === origine, 'Rétablir l’original');
  await page.evaluate(() => window.__ambon.modifier((l) => (l.blocs.find((b) => b.id === 'b_chant').titre = '')));
  await pause();
  await page.getByRole('button', { name: 'Titre du bloc' }).click();
  await taper('Titre neuf');
  await pause();
  verifier((await bloc('b_chant')).titre === 'Titre neuf', 'titre ajouté à un bloc qui n’en avait pas');
  await cliquer('b_titre', 'Messe', 2);
  const fichier = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /logo de la paroisse/ }).click();
  await (await fichier).setFiles(path.resolve('scripts/fixtures/logo-test.png'));
  await page.locator('.modale button.principal').click();
  await pause(300);
  verifier((await bloc('b_titre')).images[0].imageId.startsWith('perso_'), 'logo de la paroisse placé depuis la barre');

  // 13 quater. Image seule entre deux blocs : glisser, placements, barre sans débordement, retrait.
  await page.setViewportSize({ width: 1440, height: 900 });
  await ouvrir();
  const liste = () => page.evaluate(() => window.__ambon.livret().blocs.map((b) => ({ id: b.id, type: b.type, images: b.images })));
  await page.locator('.rail button[data-volet="images"]').click();
  await pause(200);
  const avant = await liste();
  const rang = avant.findIndex((b) => b.id === 'b_chant');
  const glisser = async (depuis, versBloc) => {
    await page.locator(`.planche .bloc[data-bloc-id="${versBloc}"]`).last().evaluate((el) => (document.querySelector('.apercu').scrollTop += el.getBoundingClientRect().bottom - 450));
    await pause();
    const a = await depuis.boundingBox();
    const z = await page.locator(`.planche .bloc[data-bloc-id="${versBloc}"]`).last().boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(z.x + z.width / 2, z.y + z.height + 4, { steps: 8 });
    const traits = await page.locator('.trait-depot').count();
    await page.mouse.up();
    await pause(300);
    return traits;
  };
  const traits = await glisser(page.locator('.vignette:visible').first(), 'b_chant');
  let blocs = await liste();
  const seul = blocs[rang + 1];
  verifier(traits === 1 && seul.type === 'image' && seul.images.length === 1 && seul.images[0].largeur === 30, 'image glissée entre deux blocs : trait doré, puis bloc image à 30 %');
  const barreImage = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('.rangee')].map((x) => x.scrollWidth - x.clientWidth)));
  const choisirSeul = () => page.locator(`.planche .bloc[data-bloc-id="${seul.id}"] .image-bloc`).click();
  await choisirSeul();
  await page.getByRole('button', { name: 'Largeur : plus' }).click();
  await pause(200);
  verifier((await liste())[rang + 1].images[0].largeur === 35, 'largeur réglée par pas de 5');
  const placement = page.locator('.barre-page select[aria-label="Placement"]');
  for (const [valeur, controle] of [['pleine', (i) => i.largeur === 100 && !i.frise], ['frise', (i) => i.frise === 8]]) {
    await placement.selectOption(valeur);
    await pause(300);
    verifier(controle((await liste())[rang + 1].images[0]), `placement « ${valeur} »`);
  }
  const bande = await page.evaluate((id) => {
    const b = document.querySelector(`.planche .bloc[data-bloc-id="${id}"] .frise`);
    const imgs = [...b.querySelectorAll('img')];
    return { n: imgs.length, deforme: imgs.some((i) => Math.abs(parseFloat(i.style.width) / parseFloat(i.style.height) / (i.naturalWidth / i.naturalHeight) - 1) > 0.02), large: imgs.reduce((t, i) => t + i.offsetWidth, 0) <= b.offsetWidth };
  }, seul.id);
  verifier(bande.n >= 2 && !bande.deforme && bande.large, `motif répété ${bande.n} fois, sans déformation ni débordement`);
  await capture('image-entre-blocs');
  for (const largeur of [1100, 1366, 1920]) {
    await page.setViewportSize({ width: largeur, height: 760 });
    await pause(200);
    for (const valeur of ['frise', 'centre']) {
      await placement.selectOption(valeur);
      await pause(200);
      verifier((await barreImage()) === 0, `barre d’une image seule (${valeur}) sans débordement à ${largeur} px`);
    }
  }
  await page.setViewportSize({ width: 1100, height: 760 });
  const logo = page.locator('.planche .bloc[data-bloc-id="b_titre"] img.image-bloc').first();
  if (await logo.count()) {
    await logo.click();
    await pause(200);
    verifier((await barreImage()) === 0, 'barre d’une image dans un bloc sans débordement à 1100 px');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await pause(200);
  // Au-dessus du chant : il est alors à la jointure du bloc précédent.
  const dessus = blocs[rang - 1].id;
  await glisser(page.locator(`.planche .bloc[data-bloc-id="${seul.id}"] .image-bloc`), dessus);
  blocs = await liste();
  verifier(blocs.findIndex((b) => b.id === seul.id) === rang && blocs.length === avant.length + 1, `bloc image déplacé en le glissant (rang ${blocs.findIndex((b) => b.id === seul.id)}, attendu ${rang})`);
  await choisirSeul();
  await page.getByRole('button', { name: 'Retirer l’image' }).click();
  await pause(300);
  verifier((await liste()).length === avant.length, 'retirer l’image supprime le bloc image');
  await page.locator('.rail button[data-volet="plan"]').click();

  // 13 ter. Barre : mêmes boutons à la même place, quel que soit le bloc et la largeur de la fenêtre.
  // Pages : aucun défilement horizontal, à aucun zoom.
  const taille = page.viewportSize();
  for (const largeur of [1180, 1366, 1536, 1920]) {
    await page.setViewportSize({ width: largeur, height: 760 });
    const places = new Set();
    let deborde = 0;
    for (const { id } of await page.evaluate(() => window.__ambon.livret().blocs.map((b) => ({ id: b.id })))) {
      await page.locator(`.liste-blocs li[data-bloc-id="${id}"] .nom`).click();
      await pause();
      const r = await page.evaluate(() => ({
        places: [...document.querySelectorAll('.barre-page button:not(.image-du-bloc)')].filter((b) => b.offsetWidth).map((b) => [b.offsetWidth, ...['left', 'top'].map((c) => Math.round(b.getBoundingClientRect()[c]))].join('/')).join(),
        deborde: Math.max(...[...document.querySelectorAll('.rangee')].map((x) => x.scrollWidth - x.clientWidth)),
      }));
      places.add(r.places);
      deborde = Math.max(deborde, r.deborde);
    }
    verifier(places.size === 1 && deborde === 0, `barre identique pour tous les blocs à ${largeur} px (${places.size} disposition, ${deborde} px en trop)`);
    const larges = [];
    for (const z of ['page', 'largeur', '0.75', '1', '1.25', '1.5', '2']) {
      await page.locator('.pied-editeur select').selectOption(z);
      await pause();
      if (await page.evaluate(() => { const a = document.querySelector('.apercu').getBoundingClientRect(); return [...document.querySelectorAll('.echelle')].some((e) => e.getBoundingClientRect().left < a.left || e.getBoundingClientRect().right > a.right); })) larges.push(z);
    }
    verifier(!larges.length, `pages dans la largeur visible à tous les zooms, à ${largeur} px${larges.length ? ` : ${larges}` : ''}`);
  }
  await page.setViewportSize(taille);
  await page.locator('.pied-editeur select').selectOption('1');
  await pause();
  await page.locator('.jauges button').nth(2).click();
  await pause(800);
  verifier(await page.evaluate(() => { const a = document.querySelector('.apercu').getBoundingClientRect(); const p = document.querySelectorAll('.echelle')[2].getBoundingClientRect(); return p.top < a.bottom - 100 && p.bottom > a.top; }), 'un clic sur la jauge mène à la page 3');

  // 14. L'ancien éditeur reste accessible, et on en revient, sans rien perdre.
  await ouvrir('b_chant');
  await cliquer('b_chant', 'ligne deux', 0);
  await taper('gardé ');
  await page.getByRole('button', { name: 'Ancien éditeur' }).click();
  await pause();
  verifier((await page.locator('.panneau.gauche').isVisible()) && (await texte('b_chant')).includes('gardé ligne deux'), 'ancien éditeur, même livret');
  await page.locator('.planche .bloc[data-bloc-id="b_chant"]').first().click();
  verifier(await page.locator('.panneau.droite .saisie').isVisible(), 'ancien panneau de texte');
  await page.getByRole('button', { name: /nouvel éditeur/ }).click();
  await pause();
  await page.locator('#btn-annuler').click();
  await pause();
  verifier(!(await texte('b_chant')).includes('gardé'), 'historique gardé d’un éditeur à l’autre');

  // 15. Titre du livret : deux lignes, courbure, relief et dégradé.
  await ouvrir('b_titre', { titre: 'Messe du [date]', images: [] });
  const titrePlat = () => page.locator('.planche .titre-livret').isVisible();
  await cliquer('b_titre', 'Messe', 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Control+A');
  await taper('Dimanche');
  await page.keyboard.press('Shift+Enter');
  await taper('de la Pentecôte');
  verifier((await bloc('b_titre')).titre === 'Dimanche\nde la Pentecôte', 'Maj+Entrée ouvre une deuxième ligne dans le titre');
  verifier((await page.locator('.planche .titre-orne').count()) === 0, 'sans effet, le titre reste du texte');
  const courbure = page.getByLabel('Courbure du titre, en degrés');
  await courbure.fill('90');
  await courbure.press('Enter');
  await page.getByRole('button', { name: 'Relief' }).click();
  await page.getByLabel('Dégradé du titre').selectOption('bordeaux');
  await pause();
  const effets = (await bloc('b_titre')).effets;
  verifier(effets.courbure === 90 && effets.relief && effets.degrade === 'bordeaux', 'courbure, relief et dégradé enregistrés');
  verifier((await page.locator('.planche .titre-orne svg').isVisible()) && !(await titrePlat()), 'le titre est dessiné avec ses effets');
  await capture('15-titre-effets');
  await page.locator('.planche .titre-orne svg').click();
  await pause();
  verifier((await titrePlat()) && !(await page.locator('.planche .titre-orne').isVisible()), 'un clic sur le titre le remet à plat pour l’écrire');
  await taper(' !');
  verifier((await bloc('b_titre')).titre.endsWith('Pentecôte !') && (await titrePlat()), 'la frappe s’ajoute au titre, resté à plat');
  await cliquer('b_chant', 'ligne deux', 0);
  await pause();
  verifier(!(await titrePlat()), 'le curseur parti, le dessin revient');
  await courbure.isDisabled().then((d) => verifier(d, 'effets éteints hors du titre'));
  await ouvrir('b_titre', { titre: 'Un titre beaucoup trop long pour tenir sur une seule ligne de la page', effets: { relief: true } });
  verifier((await page.locator('.planche .titre-orne').count()) === 0 && (await titrePlat()), 'titre trop long : laissé sans effet');
  verifier(await page.getByText('Titre trop long pour les effets').isVisible(), 'titre trop long : signalé au pied de l’écran');

  // 16. Réflexes de traitement de texte : menu du clic droit, Ctrl+S et Ctrl+P.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await ouvrir('b_chant');
  const menu = page.locator('.menu-contextuel');
  const choisir = (nom) => menu.getByRole('menuitem', { name: nom }).click();
  await cliquer('b_chant', 'ligne deux', 0);
  await page.mouse.click(...Object.values(await point('b_chant', 'ligne deux', 0)), { button: 'right' });
  verifier((await menu.isVisible()) && (await menu.getByRole('menuitem', { name: 'Copier' }).isDisabled()), 'clic droit : menu, sans rien à copier');
  await page.keyboard.press('Escape');
  verifier((await menu.count()) === 0, 'Échap ferme le menu');
  for (let i = 0; i < 'ligne '.length; i++) await page.keyboard.press('Shift+ArrowRight');
  const clicDroit = async () => page.mouse.click(...Object.values(await point('b_chant', 'ligne deux', 2)), { button: 'right' });
  const complet = await texte('b_chant');
  await clicDroit();
  await choisir('Couper');
  await pause();
  verifier((await texte('b_chant')) === complet.replace('ligne deux', 'deux'), 'menu : couper');
  await page.mouse.click(...Object.values(await point('b_chant', 'deux du couplet', 0)), { button: 'right' });
  await choisir('Coller');
  await pause(200);
  verifier((await texte('b_chant')) === complet, 'menu : coller');
  await page.keyboard.press('Control+S');
  await pause();
  verifier(await page.getByText('Livret enregistré').isVisible(), 'Ctrl+S confirme l’enregistrement');
  await page.keyboard.press('Control+P');
  await pause(400);
  verifier((await page.locator('#btn-apercu').getAttribute('aria-pressed')) === 'true', 'Ctrl+P ouvre l’aperçu avant impression');

  verifier(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? ' : ' + [...new Set(erreurs)].join(' | ') : ''}`);
} catch (e) {
  verifier(false, `essai interrompu : ${e.stack} ${erreurs.join(' | ')}`);
} finally {
  await navigateur.close();
  serveur.close();
}
if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
