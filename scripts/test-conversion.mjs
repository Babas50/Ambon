// Essai de la conversion des archives en PDF, sans Electron : LibreOffice, et sous Windows le pilotage de Word.
// Usage : npm run test:conversion  (LibreOffice doit être installé ; Word est simulé, il n'existe pas sur les machines d'essai)

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const { Convertisseur, SCRIPT_WORD, estPdf, estProtege, trouverMoteurs } = createRequire(import.meta.url)(path.resolve('dist-electron/conversion.js'));
const { dossierProgrammes, preparerMoteur } = createRequire(import.meta.url)(path.resolve('dist-electron/moteur.js'));
const fixtures = path.resolve('scripts/fixtures/import');
const sortie = path.resolve('test-output/conversion');
await mkdir(sortie, { recursive: true });

const echecs = [];
const verifier = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'ÉCHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
};
const lire = (nom) => readFile(path.join(fixtures, nom));
const temporaires = async () => (await readdir(os.tmpdir())).filter((f) => f.startsWith('ambon-archives-')).length;
const avant = await temporaires();

const moteurs = await trouverMoteurs();
console.log('Convertisseurs trouvés :', JSON.stringify(moteurs));
const libre = moteurs.filter((m) => m.nom === 'LibreOffice');
verifier(libre.length === 1, 'LibreOffice trouvé');

const c = new Convertisseur(libre);
const original = await lire('Tableau et image.docx');
const empreinte = createHash('sha256').update(original).digest('hex');
const r = await c.convertir(original, 'docx');
verifier(r?.outil === 'LibreOffice' && estPdf(r.pdf), `document Word converti (${r?.pdf.length} octets)`);
if (r) await writeFile(path.join(sortie, 'libreoffice.pdf'), r.pdf);
verifier(createHash('sha256').update(await lire('Tableau et image.docx')).digest('hex') === empreinte, 'fichier d’origine inchangé');
verifier((await c.convertir(Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0]), 'docx')) === null, 'document abîmé : aucun PDF');
verifier(!!(await c.convertir(await lire('Paragraphes.docx'), 'docx')), 'le document suivant est converti');
await c.terminer();
verifier((await temporaires()) === avant, 'copies temporaires effacées');

const chiffre = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(600), Buffer.from('EncryptedPackage', 'utf16le')]);
verifier(estProtege(chiffre) && !estProtege(original), 'document protégé reconnu');

const bloque = new Convertisseur(libre, SCRIPT_WORD, 50);
verifier((await bloque.convertir(original, 'docx')) === null, 'convertisseur trop lent : arrêté');
await bloque.terminer();

if (process.platform === 'win32') {
  // Faux Word, même script : il « exporte » un PDF tout prêt et refuse le deuxième document.
  const faux = `
function New-Object($ComObject) {
  $docs = [PSCustomObject]@{}
  $docs | Add-Member ScriptMethod Open {
    if ($args.Count -ne 15) { throw 'arguments' }
    if ($args[0] -like '*\\2.docx') { throw 'refus' }
    $d = [PSCustomObject]@{}
    $d | Add-Member ScriptMethod ExportAsFixedFormat { if ($args.Count -ne 14) { throw 'arguments' }; [IO.File]::Copy($env:AMBON_FAUX_PDF, $args[0]) }
    $d | Add-Member ScriptMethod Close { }
    $d
  }
  $w = [PSCustomObject]@{ Visible = $true; DisplayAlerts = 1; AutomationSecurity = 1; Documents = $docs }
  $w | Add-Member ScriptMethod Quit { [IO.File]::WriteAllText($env:AMBON_FAUX_FIN, 'fin') }
  $w
}
`;
  process.env.AMBON_FAUX_PDF = path.join(fixtures, 'Chant en PDF.pdf');
  process.env.AMBON_FAUX_FIN = path.join(sortie, 'fin.txt');
  const w = new Convertisseur([{ nom: 'Word' }], faux + SCRIPT_WORD);
  const rendus = [];
  for (let i = 0; i < 3; i++) rendus.push((await w.convertir(original, 'docx'))?.outil ?? null);
  await w.terminer();
  verifier(JSON.stringify(rendus) === '["Word",null,"Word"]', `script de Word : ordres suivis, un refus n'arrête pas la suite (${JSON.stringify(rendus)})`);
  verifier((await readFile(process.env.AMBON_FAUX_FIN, 'utf8').catch(() => '')) === 'fin', 'Word fermé à la fin du lot');

  // Sans Word installé, le vrai script le dit et la conversion passe à LibreOffice.
  if (!moteurs.some((m) => m.nom === 'Word')) {
    const repli = new Convertisseur([{ nom: 'Word' }, ...libre]);
    verifier((await repli.convertir(original, 'docx'))?.outil === 'LibreOffice', 'Word impossible à démarrer : LibreOffice prend le relais');
    await repli.terminer();
  }
}

if (process.platform === 'win32') {
  // Moteur d'Ambon : vrai téléchargement, vraie mise en place, dans un dossier accentué avec des espaces.
  const racine = path.join(sortie, 'Moteur d’Élodie');
  await rm(racine, { recursive: true, force: true });
  const debut = Date.now();
  const erreur = await preparerMoteur({ racine, telecharger: fetch, signal: AbortSignal.timeout(15 * 60_000), surProgression: () => undefined }).then(() => null, (e) => e);
  const programmes = dossierProgrammes(racine);
  verifier(!erreur && existsSync(path.join(programmes, 'soffice.com')), `moteur d'Ambon mis en place en ${Math.round((Date.now() - debut) / 1000)} s ${erreur ?? ''}`);
  console.log('Contenu :', (await readdir(racine)).join(), '/', (await readdir(path.dirname(programmes))).join());
  console.log('Polices :', (await readdir(path.join(programmes, '..', 'share', 'fonts', 'truetype'))).length, '/ System64 :', (await readdir(path.join(programmes, '..', 'System64'))).join());
  // Livrées avec le moteur : un ordinateur sans les composants de Visual C++ doit aussi pouvoir convertir.
  for (const dll of ['vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll']) verifier(existsSync(path.join(programmes, dll)), `${dll} à côté du moteur`);
  const [moteur] = (await trouverMoteurs(programmes)).filter((m) => m.nom === 'LibreOffice');
  verifier(moteur?.programme.startsWith(racine), 'moteur d’Ambon préféré au LibreOffice installé');
  const m = new Convertisseur([moteur]);
  for (const nom of ['Tableau et image.docx', 'Chant d_essai à lignes vides.docx']) verifier((await m.convertir(await lire(nom), 'docx'))?.outil === 'LibreOffice', `moteur d'Ambon : ${nom} converti`);
  await m.terminer();
}

if (echecs.length) {
  console.error(`\n${echecs.length} contrôle(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles sont passés.');
