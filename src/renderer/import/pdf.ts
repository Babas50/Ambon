// Lecture d'un PDF contenant du texte avec pdf.js, sur le poste. Un PDF ne connaît que des morceaux de texte
// placés sur une page : Ambon en déduit les lignes, les lignes vides et les colonnes.

import type { Segment } from '../model';
import { compacter } from '../texte/riche';
import { ErreurLecture, MESSAGES, RAISON_REPETEES, type DocumentLu, type LigneLue } from './document';

interface Morceau {
  texte: string;
  x: number;
  fin: number;
  /** Hauteur de la ligne de base, depuis le bas de la page. */
  y: number;
  corps: number;
  gras: boolean;
  italique: boolean;
}

/** Suite de morceaux voisins sur une même ligne de base. */
interface Trait {
  morceaux: Morceau[];
  x: number;
  fin: number;
  y: number;
  corps: number;
}

let prepare: Promise<typeof import('pdfjs-dist')> | null = null;
function pdfjs() {
  prepare ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?worker')]).then(([lib, { default: Travailleur }]) => {
    lib.GlobalWorkerOptions.workerPort = new Travailleur();
    return lib;
  });
  return prepare;
}

export async function lirePdf(contenu: ArrayBuffer): Promise<DocumentLu> {
  const lib = await pdfjs();
  const tache = lib.getDocument({ data: new Uint8Array(contenu), fontExtraProperties: true, disableFontFace: true, verbosity: lib.VerbosityLevel.ERRORS });
  try {
    const doc = await tache.promise;
    const pages: Trait[][] = [];
    const ignorees: number[] = [];
    const raisons: string[] = [];
    let images = false;
    let total = 0;
    let douteux = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const operations = await page.getOperatorList();
      const image = operations.fnArray.some((f) => f === lib.OPS.paintImageXObject || f === lib.OPS.paintInlineImageXObject || f === lib.OPS.paintImageMaskXObject);
      const police = (nom: string) => {
        const f = page.commonObjs.has(nom) ? (page.commonObjs.get(nom) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean }) : {};
        return { gras: !!(f.bold || f.black || /bold|black|heavy|gras/i.test(f.name ?? '')), italique: !!(f.italic || /italic|oblique/i.test(f.name ?? '')) };
      };
      const morceaux: Morceau[] = [];
      for (const i of (await page.getTextContent()).items) {
        if (!('str' in i) || !i.str) continue;
        const [a, b, , d, x, y] = i.transform as number[];
        // Texte tourné (filigrane, marge) : hors du texte courant.
        if (Math.abs(b) > Math.abs(a) * 0.05) continue;
        morceaux.push({ texte: i.str, x, fin: x + i.width, y, corps: Math.abs(d) || i.height || 1, ...police(i.fontName) });
      }
      const texte = morceaux.map((m) => m.texte).join('').replace(/\s/g, '');
      if (texte.length < 10 && image) {
        ignorees.push(n);
        pages.push([]);
      } else {
        images ||= image;
        total += texte.length;
        douteux += (texte.match(/[\p{Co}\p{Cn}\p{Cc}\ufffd]/gu) ?? []).length;
        pages.push(tracer(morceaux));
      }
      page.cleanup();
    }
    if (!total) throw new ErreurLecture(ignorees.length ? MESSAGES.scan : MESSAGES.vide);
    if (douteux > total * 0.1) throw new ErreurLecture(MESSAGES.incoherent);
    if (ignorees.length) raisons.push(`Page${ignorees.length > 1 ? 's' : ''} scannée${ignorees.length > 1 ? 's' : ''} ignorée${ignorees.length > 1 ? 's' : ''} : ${ignorees.join(', ')}`);
    if (images) raisons.push('Image non importée');
    return assembler(pages, raisons);
  } catch (e) {
    if (e instanceof ErreurLecture) throw e;
    throw new ErreurLecture((e as Error)?.name === 'PasswordException' ? MESSAGES.protege : MESSAGES.illisible);
  } finally {
    await tache.destroy();
  }
}

/**
 * Réunit les morceaux d'une même ligne ; un grand blanc (gouttière entre colonnes) les sépare.
 * Les espaces seules sont écartées : la distance entre les morceaux suffit à séparer les mots.
 */
function tracer(morceaux: Morceau[]): Trait[] {
  const rangees: Morceau[][] = [];
  for (const m of morceaux.filter((x) => x.texte.trim()).sort((a, b) => b.y - a.y)) {
    const r = rangees.at(-1);
    if (r && Math.abs(r[0].y - m.y) < Math.min(r[0].corps, m.corps) * 0.35) r.push(m);
    else rangees.push([m]);
  }
  const traits: Trait[] = [];
  for (const r of rangees) {
    let t: Trait | null = null;
    for (const m of r.sort((a, b) => a.x - b.x)) {
      if (t && m.x - t.fin < m.corps * 1.6) {
        t.morceaux.push(m);
        t.fin = Math.max(t.fin, m.fin);
        t.corps = Math.max(t.corps, m.corps);
      } else traits.push((t = { morceaux: [m], x: m.x, fin: m.fin, y: m.y, corps: m.corps }));
    }
  }
  return traits;
}

/** Gouttière entre deux colonnes : une bande verticale que presque aucune ligne ne traverse. */
function gouttiere(traits: Trait[]): number | null {
  const gauche = Math.min(...traits.map((t) => t.x));
  const droite = Math.max(...traits.map((t) => t.fin));
  let meilleure: { x: number; traversees: number } | null = null;
  for (const { x } of traits) {
    const coupe = x - 1;
    if (coupe < gauche + (droite - gauche) * 0.25 || coupe > gauche + (droite - gauche) * 0.75) continue;
    const a = traits.filter((t) => t.fin <= coupe);
    const b = traits.filter((t) => t.x >= coupe);
    const traversees = traits.length - a.length - b.length;
    // Des lignes alignées de chaque côté, et face à face : sinon ce sont des retraits ou du texte centré.
    const alignees = b.filter((t) => Math.abs(t.x - x) < 3).length;
    const hautB = Math.max(...b.map((t) => t.y));
    const basB = Math.min(...b.map((t) => t.y));
    const enFace = a.filter((t) => t.y <= hautB + t.corps && t.y >= basB - t.corps).length;
    if (a.length < 3 || b.length < 3 || alignees < b.length * 0.6 || enFace < 3 || traversees > traits.length * 0.25) continue;
    if (!meilleure || traversees < meilleure.traversees) meilleure = { x: coupe, traversees };
  }
  return meilleure && meilleure.x;
}

/** Ordre de lecture : les lignes pleine largeur séparent la page en bandes, lues colonne après colonne. */
function ordonner(traits: Trait[]): { suites: Trait[][]; colonnes: boolean } {
  const x = traits.length ? gouttiere(traits) : null;
  if (x === null) return { suites: [reunir(traits)], colonnes: false };
  const suites: Trait[][] = [];
  let bande: Trait[] = [];
  const vider = () => {
    for (const cote of [bande.filter((t) => t.fin <= x), bande.filter((t) => t.x >= x)]) if (cote.length) suites.push(reunir(cote));
    bande = [];
  };
  for (const t of traits) {
    if (t.fin <= x || t.x >= x) bande.push(t);
    else {
      vider();
      suites.push([t]);
    }
  }
  vider();
  return { suites, colonnes: true };
}

/** Dans une colonne, deux traits de même hauteur forment une seule ligne (tabulation, points de suite). */
function reunir(traits: Trait[]): Trait[] {
  const res: Trait[] = [];
  for (const t of traits) {
    const d = res.at(-1);
    if (d && Math.abs(d.y - t.y) < Math.min(d.corps, t.corps) * 0.35) res[res.length - 1] = { ...d, morceaux: [...d.morceaux, ...t.morceaux], fin: t.fin, corps: Math.max(d.corps, t.corps) };
    else res.push(t);
  }
  return res;
}

function segmentsDe(t: Trait): Segment[] {
  const res: Segment[] = [];
  t.morceaux.forEach((m, i) => {
    const p = t.morceaux[i - 1];
    const colle = !p || m.x - p.fin < m.corps * 0.12 || /\s$/.test(p.texte) || /^\s/.test(m.texte);
    const style = { ...(m.gras && { gras: true }), ...(m.italique && { italique: true }) };
    res.push({ ...style, texte: (colle ? '' : ' ') + m.texte });
  });
  return compacter(res);
}

const cleRepetition = (l: LigneLue) =>
  l.segments
    .map((s) => s.texte)
    .join('')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim();

function assembler(pages: Trait[][], raisons: string[]): DocumentLu {
  const ordre = pages.map(ordonner);
  if (ordre.some((o) => o.colonnes)) raisons.push('Deux colonnes lues l’une après l’autre');

  // Interligne courant du document, rapporté à la taille du texte.
  const ecarts = ordre.flatMap((o) => o.suites.flatMap((s) => s.slice(1).map((t, i) => (s[i].y - t.y) / t.corps))).sort((a, b) => a - b);
  const interligne = ecarts[Math.floor(ecarts.length / 4)] ?? 1.2;

  const parPage = ordre.map((o, n) => {
    const lignes: LigneLue[] = [];
    o.suites.forEach((s, k) => {
      if (k) lignes.push({ segments: [], page: n + 1 });
      s.forEach((t, i) => {
        if (i && (s[i - 1].y - t.y) / t.corps > interligne * 1.35) lignes.push({ segments: [], page: n + 1 });
        lignes.push({ segments: segmentsDe(t), page: n + 1 });
      });
    });
    return lignes;
  });

  // En-têtes et pieds de page : première ou dernière ligne identique, aux chiffres près, sur toutes les pages.
  const pleines = parPage.filter((p) => p.length);
  if (pleines.length > 1)
    for (const position of [0, -1]) {
      const bords = pleines.map((p) => p.at(position)!);
      const cle = cleRepetition(bords[0]);
      if (bords.every((l) => cleRepetition(l) === cle)) bords.forEach((l) => (l.repetee = true));
    }
  const lignes = parPage.flat();
  if (lignes.some((l) => l.repetee)) raisons.push(RAISON_REPETEES);
  return { source: 'pdf', lignes, raisons };
}
