// Test de bout en bout du prototype, dans Chromium (même moteur qu'Electron) :
// rendu des blocs, glisser-déposer aimanté, débordement et mise en page automatique, exports PDF et PNG.
// Usage : npm run test:proto  (résultats dans test-output/)

import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const racine = path.resolve('dist');
const sortie = path.resolve('test-output');
await mkdir(sortie, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const serveur = createServer(async (req, res) => {
  const chemin = path.join(racine, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!chemin.startsWith(racine)) return res.writeHead(403).end();
  try {
    const data = await readFile(chemin);
    res.writeHead(200, { 'content-type': types[path.extname(chemin)] ?? 'application/octet-stream' }).end(data);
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
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(sortie, '01-editeur.png') });

  // 1. Rendu : deux colonnes équilibrées, image au centre, filigrane.
  const info = await page.evaluate(() => {
    const cols = Array.from(document.querySelectorAll('.planche .bloc[data-bloc-id="b_evangile"] .colonnes-2'))[0];
    const a = cols?.querySelector('.colonne-a');
    const b = cols?.querySelector('.colonne-b');
    return {
      ha: a?.offsetHeight,
      hb: b?.offsetHeight,
      centre: !!document.querySelector('.planche .bloc[data-bloc-id="b_chant"] .image-centre'),
      filigrane: !!document.querySelector('.planche .bloc[data-bloc-id="b_evangile"] .filigrane img'),
      pages: window.__ambon.pagination().pages.length,
      tient: window.__ambon.pagination().tient,
    };
  });
  verifier(info.ha >= info.hb && info.ha - info.hb < 40, `colonnes équilibrées (A ${info.ha}px, B ${info.hb}px)`);
  verifier(info.centre, 'image au centre entre les colonnes');
  verifier(info.filigrane, 'filigrane présent');
  verifier(info.tient, `le livret de démonstration tient en 4 pages (${info.pages} pages calculées)`);

  // 2. Glisser-déposer : image de la bibliothèque vers la zone « Droite » du bloc psaume.
  const vignette = page.locator('.vignette[data-image-id="grappe-raisin"]');
  const bloc = page.locator('.planche .bloc[data-bloc-id="b_psaume"]');
  const vb = await vignette.boundingBox();
  const bb = await bloc.boundingBox();
  await page.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 8 });
  const h = Math.max(bb.height, 110);
  await page.mouse.move(bb.x + bb.width * 0.9, bb.y + bb.height / 2 - h / 2 + h * 0.45, { steps: 8 });
  await page.screenshot({ path: path.join(sortie, '02-glisser-zones.png') });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const pos = await page.evaluate(() => window.__ambon.livret().blocs.find((b) => b.id === 'b_psaume').images.map((i) => i.position));
  verifier(pos.includes('milieu-droite'), `image aimantée au milieu à droite du psaume (${pos.join(', ')})`);

  // 3. Déplacement d'une image déjà placée vers le haut d'un autre bloc.
  const img = page.locator('.planche .bloc[data-bloc-id="b_lecture"] img.image-bloc');
  const ib = await img.boundingBox();
  const cible = await page.locator('.planche .bloc[data-bloc-id="b_titre"]').boundingBox();
  await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
  await page.mouse.down();
  await page.mouse.move(cible.x + cible.width / 2, cible.y + cible.height / 2, { steps: 8 });
  const hc = Math.max(cible.height, 110);
  await page.mouse.move(cible.x + cible.width * 0.9, cible.y + cible.height / 2 - hc / 2 + hc * 0.5, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const deplace = await page.evaluate(() => {
    const l = window.__ambon.livret();
    return { titre: l.blocs[0].images.length, lecture: l.blocs.find((b) => b.id === 'b_lecture').images.length };
  });
  verifier(deplace.titre === 2 && deplace.lecture === 0, 'image déplacée d’un bloc à un autre');
  await page.screenshot({ path: path.join(sortie, '03-apres-glisser.png') });

  // 3 bis. Positions au milieu et en bas, sur une et deux colonnes : place exacte, rien de caché, rien de perdu.
  await page.evaluate(() =>
    window.__ambon.modifier((l) => {
      l.blocs.find((x) => x.id === 'b_titre').images = [];
      l.pages = 8;
    }),
  );
  for (const [id, positions] of [
    ['b_lecture', ['gauche', 'droite', 'milieu-gauche', 'milieu-droite', 'centre-milieu', 'bas-gauche', 'bas-droite']],
    ['b_evangile', ['gauche', 'centre', 'droite', 'milieu-gauche', 'centre-milieu', 'milieu-droite', 'bas-gauche', 'centre-bas', 'bas-droite']],
    ['b_chant', ['milieu-gauche', 'centre-milieu', 'bas-droite', 'centre-bas']],
    ['b_titre', ['milieu-gauche', 'bas-droite']],
  ]) {
    const mauvais = [];
    const texteAvant = await page.evaluate((i) => Array.from(document.querySelectorAll(`.planche .bloc[data-bloc-id="${i}"] .corps p`)).map((p) => p.textContent).join(' ').replace(/\s+/g, ' '), id);
    for (const position of positions) {
      await page.evaluate(([i, p]) => window.__ambon.modifier((l) => (l.blocs.find((x) => x.id === i).images = [{ id: 'essai', imageId: 'agneau', position: p, largeur: 25, opacite: 1 }])), [id, position]);
      await page.waitForTimeout(150);
      const r = await page.evaluate((i) => {
        const morceaux = Array.from(document.querySelectorAll(`.planche .bloc[data-bloc-id="${i}"]`));
        const bloc = morceaux.find((m) => m.querySelector('img.image-bloc'));
        if (!bloc) return null;
        const corps = bloc.querySelector('.corps').getBoundingClientRect();
        const img = bloc.querySelector('img.image-bloc').getBoundingClientRect();
        const lignes = Array.from(bloc.querySelectorAll('.corps p, .corps h1, .corps .sous-titre')).flatMap((p) => {
          const x = document.createRange();
          x.selectNodeContents(p);
          return Array.from(x.getClientRects());
        });
        return {
          x: (img.left + img.width / 2 - corps.left) / corps.width,
          haut: img.top - corps.top,
          bas: corps.bottom - img.bottom,
          couvert: lignes.some((l) => l.right > img.left + 1 && l.left < img.right - 1 && l.bottom > img.top + 2 && l.top < img.bottom - 2),
          vide: corps.bottom - Math.max(...lignes.map((l) => l.bottom)),
          texte: morceaux.flatMap((m) => Array.from(m.querySelectorAll('.corps p'))).map((p) => p.textContent).join(' ').replace(/\s+/g, ' '),
        };
      }, id);
      const cote = position.includes('gauche') ? r?.x < 0.35 : position.includes('droite') ? r?.x > 0.65 : Math.abs(r?.x - 0.5) < 0.03;
      const hauteur = position.startsWith('milieu') || position === 'centre-milieu' ? Math.abs(r?.haut - r?.bas) < 14 : position.includes('bas') ? r?.bas < 10 : r?.haut < 10;
      if (!r || !cote || !hauteur || r.couvert || (id !== 'b_titre' && r.vide > 40) || r.texte !== texteAvant) mauvais.push(`${position} ${JSON.stringify({ ...r, texte: r?.texte === texteAvant })}`);
      await page.locator(`.planche .bloc[data-bloc-id="${id}"]`).first().screenshot({ path: path.join(sortie, `position-${id}-${position}.png`) });
    }
    verifier(!mauvais.length, `positions sur ${id} (${positions.length})${mauvais.length ? ` : ${mauvais.join(' ; ')}` : ''}`);
  }
  // Les neuf positions à la fois, et la liste du panneau.
  await page.evaluate((ps) => window.__ambon.modifier((l) => (l.blocs.find((x) => x.id === 'b_evangile').images = ps.map((p, i) => ({ id: `n${i}`, imageId: 'agneau', position: p, largeur: p.includes('centre') ? 12 : 22, opacite: 1 })))), ['gauche', 'centre', 'droite', 'milieu-gauche', 'centre-milieu', 'milieu-droite', 'bas-gauche', 'centre-bas', 'bas-droite']);
  await page.waitForTimeout(200);
  await page.locator('.planche .bloc[data-bloc-id="b_evangile"]').first().screenshot({ path: path.join(sortie, 'position-neuf.png') });
  await page.locator('.planche .bloc[data-bloc-id="b_evangile"] h2').first().click();
  await page.waitForTimeout(150);
  const options = await page.locator('.carte-image select').first().locator('option').allTextContents();
  verifier(options.length === 12, `liste des placements : ${options.join(', ')}`);
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');

  // 4. Débordement puis mise en page automatique.
  await page.evaluate(() =>
    window.__ambon.modifier((l) => {
      const b = l.blocs.find((x) => x.id === 'b_evangile');
      b.texte = Array(8).fill(b.texte).join('\n\n');
    }),
  );
  await page.waitForTimeout(300);
  const avant = await page.evaluate(() => window.__ambon.pagination());
  verifier(!avant.tient, `débordement détecté (${avant.pagesEnTrop} page(s) en trop)`);
  await page.screenshot({ path: path.join(sortie, '04-debordement.png') });
  const t0 = Date.now();
  await page.evaluate(() => window.__ambon.miseEnPageAuto());
  await page.waitForTimeout(300);
  const apres = await page.evaluate(() => ({ p: window.__ambon.pagination(), r: window.__ambon.livret().reglages, modale: !!document.querySelector('.modale') }));
  console.log(`     mise en page automatique en ${Date.now() - t0} ms, réglages ${JSON.stringify(apres.r)}`);
  verifier(apres.p.tient || apres.modale, apres.p.tient ? 'le contenu tient après mise en page automatique' : 'alerte d’ajout de feuille proposée');
  await page.screenshot({ path: path.join(sortie, '05-apres-auto.png') });

  // 4 bis. Trop de contenu même au minimum : la feuille supplémentaire est proposée, puis confirmée.
  await page.evaluate(() =>
    window.__ambon.modifier((l) => {
      const b = l.blocs.find((x) => x.id === 'b_lecture');
      b.texte = Array(10).fill(b.texte).join('\n\n');
    }),
  );
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__ambon.miseEnPageAuto());
  await page.waitForTimeout(300);
  const modale = await page.evaluate(() => document.querySelector('.modale')?.textContent ?? '');
  verifier(modale.includes('ajouter une feuille A4') && !modale.includes('encart'), 'alerte d’ajout de feuille proposée quand la réduction ne suffit pas');
  await page.screenshot({ path: path.join(sortie, '05b-alerte-feuille.png') });
  if (modale) {
    await page.locator('.modale button.principal').click();
    await page.waitForTimeout(400);
    const p8 = await page.evaluate(() => ({ pages: window.__ambon.livret().pages, tient: window.__ambon.pagination().tient }));
    verifier(p8.pages === 8 && p8.tient, `feuille ajoutée : ${p8.pages} pages, contenu ${p8.tient ? 'tenu' : 'toujours en trop'}`);
    await page.screenshot({ path: path.join(sortie, '06-huit-pages.png') });
  }

  // 4 ter. Logo de la paroisse : import d'un fichier, placement en haut à gauche du titre.
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.locator('.planche .bloc[data-bloc-id="b_titre"]').click();
  const choix = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /logo de la paroisse/ }).click();
  await (await choix).setFiles(path.resolve('scripts/fixtures/logo-test.png'));
  await page.locator('.modale button.principal').click();
  await page.waitForTimeout(300);
  const logo = await page.evaluate(() => {
    const t = window.__ambon.livret().blocs[0];
    const el = document.querySelector('.planche .bloc[data-bloc-id="b_titre"] img.flottant-gauche');
    const r = el?.getBoundingClientRect();
    const titre = document.querySelector('.planche .titre-livret')?.getBoundingClientRect();
    const bloc = document.querySelector('.planche .bloc[data-bloc-id="b_titre"]')?.getBoundingClientRect();
    const logoId = t.images[0]?.imageId ?? '';
    return { position: t.images[0]?.position, perso: logoId.startsWith('perso_'), aGauche: !!r && !!titre && !!bloc && r.left - bloc.left < 3 && Math.abs(r.top - titre.top) < 40 };
  });
  verifier(logo.position === 'gauche' && logo.perso && logo.aGauche, `logo de la paroisse en haut à gauche du titre (${JSON.stringify(logo)})`);
  await page.screenshot({ path: path.join(sortie, '07-logo-paroisse.png') });

  // 4 quater. Aperçu avant impression : trois vues, repères à l'écran, lecture seule.
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.getByRole('button', { name: 'Aperçu avant impression' }).click();
  await page.waitForTimeout(300);
  const vueLivret = await page.evaluate(() => ({
    planches: Array.from(document.querySelectorAll('.ap-vue-livret .ap-planche figcaption')).map((f) => f.textContent),
    plis: document.querySelectorAll('.ap-vue-livret .ap-pli').length,
    poignees: document.querySelectorAll('.ap-vue .selectionne').length,
    planche: getComputedStyle(document.querySelector('.planche')).display,
  }));
  verifier(
    vueLivret.planches.length === 3 && vueLivret.plis === 1 && vueLivret.planche === 'none',
    `vue livret plié : ${vueLivret.planches.join(' | ')}`,
  );
  verifier(vueLivret.poignees === 0, 'aperçu sans marques d’édition');
  await page.screenshot({ path: path.join(sortie, '08-apercu-livret.png') });
  await page.getByRole('tab', { name: 'Feuilles à imprimer' }).click();
  await page.waitForTimeout(200);
  const feuilles = await page.evaluate(() => Array.from(document.querySelectorAll('.ap-vue-feuilles figcaption')).map((f) => f.textContent));
  verifier(
    feuilles.length === 2 && feuilles[0] === 'Feuille 1, recto : pages 4 et 1' && feuilles[1] === 'Feuille 1, verso : pages 2 et 3',
    `vue feuilles à imprimer : ${feuilles.join(' | ')}`,
  );
  await page.screenshot({ path: path.join(sortie, '09-apercu-feuilles.png') });
  await page.getByRole('tab', { name: 'Mail' }).click();
  await page.waitForTimeout(200);
  const mail = await page.evaluate(() => document.querySelectorAll('.ap-vue-mail .ap-page').length);
  verifier(mail === 4, `vue mail : ${mail} pages dans l’ordre de lecture`);

  // Cohérence avec l'export : mêmes coupures (bloc et texte de chaque page) que le DOM du PDF léger.
  const contenuApercu = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.ap-vue-mail .ap-page .page')).map((p) => p.querySelector('.page-contenu').textContent),
  );
  await page.getByRole('tab', { name: 'Livret plié' }).click();
  await page.locator('.ap-vue .bloc[data-bloc-id="b_psaume"]').first().click();
  await page.waitForTimeout(300);
  const retour = await page.evaluate(() => ({ mode: document.querySelector('.ecran-editeur').classList.contains('mode-apercu'), sel: document.querySelector('.planche .bloc.selectionne')?.dataset.blocId }));
  verifier(!retour.mode && retour.sel === 'b_psaume', 'clic sur un bloc de l’aperçu : retour à l’édition, bloc sélectionné');
  const contenuExport = await page.evaluate(async () => {
    await window.__ambon.preparerImpression('pdf-leger');
    return Array.from(document.querySelectorAll('#impression .page')).map((p) => p.querySelector('.page-contenu').textContent);
  });
  verifier(JSON.stringify(contenuApercu) === JSON.stringify(contenuExport), 'aperçu et export identiques, page par page');

  // 4 quinquies. Coupures : lecture coupée entre deux lignes (2 lignes minimum de chaque côté), chant en strophes entières avec rappel du refrain.
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.evaluate(() =>
    window.__ambon.modifier((l) => {
      const lecture = l.blocs.find((x) => x.id === 'b_lecture');
      lecture.images = [];
      lecture.texte = Array.from({ length: 4 }, (_, i) => `Paragraphe long ${i + 1}. ` + 'Texte de remplissage pour tester la coupure entre deux lignes, sans valeur liturgique. '.repeat(9)).join('\n\n');
      const chant = l.blocs.find((x) => x.id === 'b_chant');
      chant.colonnes = 1;
      chant.images = [];
      chant.texte = ['R/ Refrain de test, première ligne\nrefrain deuxième ligne'].concat(Array.from({ length: 12 }, (_, i) => `${i + 1}. Couplet de test ligne un\nligne deux\nligne trois\nligne quatre`)).join('\n\n');
    }),
  );
  await page.waitForTimeout(400);
  const coupes = await page.evaluate(() => {
    const r = window.__ambon.pagination();
    const lignes = (p) => (p ? Math.round(p.offsetHeight / parseFloat(getComputedStyle(p).lineHeight)) : 0);
    const res = { milieu: [], chant: [], rappel: 0 };
    r.pages.forEach((pg) =>
      pg.fragments.forEach((f) => {
        const el = document.querySelector(`.planche .page[data-cle="${pg.cle}"] .bloc[data-bloc-id="${f.bloc.id}"]`);
        if (f.bloc.id === 'b_lecture' && !f.dernier && f.fin.mot > 0) {
          const ps = el.querySelectorAll('.corps p');
          const suivant = document.querySelector(`.planche .page[data-cle="${r.pages[r.pages.indexOf(pg) + 1].cle}"] .bloc[data-bloc-id="b_lecture"] .corps p`);
          res.milieu.push({ avant: lignes(ps[ps.length - 1]), apres: lignes(suivant) });
        }
        if (f.bloc.id === 'b_chant') res.chant.push(el.querySelectorAll('.corps p').length);
        if (f.bloc.id === 'b_chant' && !f.premier) res.rappel += el.querySelectorAll('.rappel-refrain').length;
      }),
    );
    return res;
  });
  verifier(coupes.milieu.length > 0 && coupes.milieu.every((m) => m.avant >= 2 && m.apres >= 2), `lecture coupée entre deux lignes sans veuve ni orpheline (${JSON.stringify(coupes.milieu)})`);
  verifier(coupes.chant.length === 2 && coupes.chant.every((n) => n >= 2) && coupes.rappel === 1, `chant coupé en strophes entières, au moins 2 de chaque côté, refrain rappelé (${JSON.stringify(coupes)})`);
  const tourner = await page.evaluate(() => document.querySelector('.bandeau').textContent);
  verifier(tourner.includes('il faut tourner la page pendant le chant'), 'chant coupé entre les pages 1 et 2 : alerte « tourner la page »');
  await page.screenshot({ path: path.join(sortie, '10-coupures.png') });

  // 4 sexies. Chercher de la place : pistes mesurées, rien d'appliqué sans clic.
  const avantPistes = await page.evaluate(() => JSON.stringify(window.__ambon.livret()));
  const pistes = await page.evaluate(() => window.__ambon.chercherDeLaPlace());
  const apresPistes = await page.evaluate(() => JSON.stringify(window.__ambon.livret()));
  verifier(pistes.length > 0 && avantPistes === apresPistes, `pistes pour gagner de la place sans rien changer : ${pistes.slice(0, 3).map((x) => `${x.libelle} (${x.gainMm} mm)`).join(' ; ')}`);
  verifier(!pistes.some((x) => x.libelle.startsWith('Échanger')), 'aucun échange de blocs proposé sans « ordre libre »');

  // 4 septies. Feuille devenue inutile : retrait proposé, pas automatique (livret de démonstration, qui tient en 4 pages).
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.evaluate(() => window.__ambon.modifier((l) => (l.pages = 8)));
  await page.waitForTimeout(400);
  const retrait = await page.evaluate(() => ({ pages: window.__ambon.livret().pages, bouton: !!Array.from(document.querySelectorAll('.bandeau button')).find((b) => b.textContent === 'Retirer la dernière feuille') }));
  verifier(retrait.pages === 8 && retrait.bouton, 'retrait de la feuille inutile proposé, pas appliqué');

  // 5. Exports : on revient au livret de démonstration d'origine (4 pages).
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.evaluate(() => window.__ambon.preparerImpression('pdf-impression'));
  await page.pdf({ path: path.join(sortie, 'livret-impression.pdf'), preferCSSPageSize: true, printBackground: true });
  await page.goto(url);
  await page.waitForSelector('body[data-pret="1"]');
  await page.evaluate(() => window.__ambon.preparerImpression('pdf-leger'));
  await page.pdf({ path: path.join(sortie, 'livret-mail.pdf'), preferCSSPageSize: true, printBackground: true });

  // PNG à 300 points par pouce, une image par page.
  const png = await navigateur.newPage({ viewport: { width: 600, height: 800 }, deviceScaleFactor: 300 / 96 });
  await png.goto(url);
  await png.waitForSelector('body[data-pret="1"]');
  const n = await png.evaluate(() => window.__ambon.preparerImpression('png'));
  for (let i = 0; i < n; i++) await png.locator('#impression .page').nth(i).screenshot({ path: path.join(sortie, `livret-page-${i + 1}.png`) });
  verifier(n === 4, `${n} PNG exportés`);

  verifier(erreurs.length === 0, `aucune erreur JavaScript${erreurs.length ? ' : ' + erreurs.join(' | ') : ''}`);
} finally {
  await navigateur.close();
  serveur.close();
}

await writeFile(path.join(sortie, 'resultat.txt'), echecs.length ? `ÉCHECS :\n${echecs.join('\n')}\n` : 'Tous les contrôles sont passés.\n');
if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
