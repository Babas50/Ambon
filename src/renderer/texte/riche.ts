// Texte mis en forme d'un bloc (docs/MISE-EN-FORME.md). Aucune dépendance au DOM.
// `bloc.texte` reste la version brute, toujours tenue à jour ; `bloc.riche` porte la mise en forme.
// Si les deux ne correspondent plus (texte remplacé par un autre), la mise en forme est ignorée.

import type { Bloc, Paragraphe, Segment, StyleTexte } from '../model';

export const INSECABLE = '\u00a0';
export const ESPACE_LARGE = '\u2003';
export const MARQUE_COUPE = '[…]';
export const TAILLES = { min: 70, max: 150, pas: 10 };

const CLES: (keyof StyleTexte)[] = ['gras', 'italique', 'souligne', 'barre', 'rouge', 'taille'];

export function styleDe(s: StyleTexte): StyleTexte {
  const r: StyleTexte = {};
  for (const c of CLES) if (s[c]) (r as Record<string, unknown>)[c] = s[c];
  if (r.taille === 100) delete r.taille;
  return r;
}

const memeStyle = (a: StyleTexte, b: StyleTexte) => CLES.every((c) => (a[c] || undefined) === (b[c] || undefined));

/** Réunit les segments voisins de même style et retire les segments vides. */
export function compacter(segments: Segment[]): Segment[] {
  const res: Segment[] = [];
  for (const s of segments) {
    if (!s.texte) continue;
    const dernier = res[res.length - 1];
    if (dernier && memeStyle(dernier, s)) dernier.texte += s.texte;
    else res.push({ texte: s.texte, ...styleDe(s) });
  }
  return res;
}

export const texteDe = (p: Paragraphe): string => p.segments.map((s) => s.texte).join('');

/** Segments couvrant les caractères [a, b[. */
export function extraire(segments: Segment[], a: number, b: number): Segment[] {
  const res: Segment[] = [];
  let i = 0;
  for (const s of segments) {
    const t = s.texte.slice(Math.max(0, a - i), Math.max(0, b - i));
    if (t) res.push({ ...s, texte: t });
    i += s.texte.length;
  }
  return res;
}

/** Texte brut vers paragraphes : une ligne vide sépare, les espaces ordinaires répétées sont réduites, les insécables gardées. */
export function depuisTexte(texte: string): Paragraphe[] {
  return texte
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((p) =>
      p
        .replace(/^\n+|\n+$/g, '')
        .split('\n')
        .map((l) => l.replace(/[ \t]+/g, ' ').replace(/^ | $/g, ''))
        .join('\n'),
    )
    .filter((p) => p.trim())
    .map((t) => ({ segments: [{ texte: t }] }));
}

export function versTexte(paras: Paragraphe[]): string {
  return paras
    .filter((p) => !p.retire)
    .map(texteDe)
    .join('\n\n');
}

/** Tous les paragraphes du bloc, y compris ceux retirés du livret (pour l'édition). */
export function paragraphesEdition(bloc: Bloc): Paragraphe[] {
  if (Array.isArray(bloc.riche) && bloc.riche.every((p) => Array.isArray(p.segments)) && versTexte(bloc.riche) === bloc.texte) return bloc.riche;
  return depuisTexte(bloc.texte);
}

/** Paragraphes imprimés : ni retirés, ni vides. */
export function paragraphes(bloc: Bloc): Paragraphe[] {
  return paragraphesEdition(bloc).filter((p) => !p.retire && texteDe(p).trim());
}

/** Enregistre les paragraphes. Le texte d'avant la première modification est gardé pour « Rétablir l'original ». */
export function ecrireParagraphes(bloc: Bloc, paras: Paragraphe[]) {
  if (bloc.original === undefined) {
    bloc.original = bloc.texte;
    if (bloc.riche && versTexte(bloc.riche) === bloc.texte) bloc.richeOriginal = bloc.riche;
  }
  bloc.riche = paras.map((p) => ({ ...p, segments: compacter(p.segments) }));
  bloc.texte = versTexte(bloc.riche);
}

export function retablirOriginal(bloc: Bloc) {
  if (!bloc.original) return;
  bloc.texte = bloc.original;
  if (bloc.richeOriginal) bloc.riche = bloc.richeOriginal;
  else delete bloc.riche;
  delete bloc.original;
  delete bloc.richeOriginal;
}

/** Remplace les caractères [a, b[ par un texte, au style du caractère qui précède (ou suit, en début de paragraphe). */
export function remplacer(p: Paragraphe, a: number, b: number, texte: string) {
  const longueur = texteDe(p).length;
  const modele = extraire(p.segments, Math.max(0, a - 1), Math.max(1, a))[0] ?? {};
  p.segments = compacter([...extraire(p.segments, 0, a), { ...styleDe(modele), texte }, ...extraire(p.segments, b, longueur)]);
}

export function appliquerStyle(p: Paragraphe, a: number, b: number, style: Partial<Record<keyof StyleTexte, unknown>>) {
  p.segments = compacter([
    ...extraire(p.segments, 0, a),
    ...extraire(p.segments, a, b).map((s) => ({ ...s, ...style }) as Segment),
    ...extraire(p.segments, b, Infinity),
  ]);
}

/** Style commun à tous les caractères [a, b[ ; pour un curseur, celui du caractère qui précède. */
export function styleCommun(p: Paragraphe, a: number, b: number): StyleTexte {
  const segs = a === b ? extraire(p.segments, Math.max(0, a - 1), Math.max(1, a)) : extraire(p.segments, a, b);
  if (!segs.length) return {};
  const r: StyleTexte = styleDe(segs[0]);
  for (const c of CLES) if (!segs.every((s) => (s[c] || undefined) === (r[c] || undefined))) delete r[c];
  return r;
}

/** Mot entourant le curseur, ou null si le curseur n'est pas à l'intérieur d'un mot. */
export function motAutour(p: Paragraphe, i: number): [number, number] | null {
  const t = texteDe(p);
  const lettre = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  if (!lettre(t[i - 1]) || !lettre(t[i])) return null;
  let a = i;
  let b = i;
  while (lettre(t[a - 1])) a--;
  while (lettre(t[b])) b++;
  return [a, b];
}

/** « Couper ici » : sépare le paragraphe en deux ; les blancs autour du point de coupe disparaissent. */
export function scinder(p: Paragraphe, i: number): [Paragraphe, Paragraphe] {
  const t = texteDe(p);
  const a = t.slice(0, i).replace(/[ \t\n]+$/, '').length;
  const b = t.length - t.slice(i).replace(/^[ \t\n]+/, '').length;
  return [
    { ...p, segments: extraire(p.segments, 0, a) },
    { ...p, refrain: undefined, segments: extraire(p.segments, b, t.length) },
  ];
}

/** « Couper avec marque » : la partie [a, b[ devient […], entouré d'espaces. Retourne la position après la marque. */
export function couperAvecMarque(p: Paragraphe, a: number, b: number): number {
  const t = texteDe(p);
  while (a < b && /\s/.test(t[a])) a++;
  while (b > a && /\s/.test(t[b - 1])) b--;
  const avant = a > 0 && !/\s/.test(t[a - 1]) ? ' ' : '';
  const apres = b < t.length && !/[\s.,)]/.test(t[b]) ? ' ' : '';
  remplacer(p, a, b, avant + MARQUE_COUPE + apres);
  return a + avant.length + MARQUE_COUPE.length;
}

export function nomParagraphe(bloc: Bloc, paras: Paragraphe[], i: number): string {
  const t = texteDe(paras[i]).trim();
  if (/^R\s*\//.test(t)) return 'Refrain';
  if (bloc.type !== 'chant') return `Paragraphe ${i + 1}`;
  const n = /^(\d+)\s*[.)]/.exec(t);
  return n ? `Couplet ${n[1]}` : `Strophe ${i + 1}`;
}

/** Un mot, avec les blancs qui le précèdent. Les espaces insécables et larges font partie du mot. */
export interface Mot {
  blancs: Segment[];
  segments: Segment[];
  /** Le mot commence une ligne (vers de chant). */
  retour: boolean;
  /** Dernier mot : blancs de fin de paragraphe (lignes vides ajoutées). */
  fin?: Segment[];
}

export function mots(p: Paragraphe): Mot[] {
  const t = texteDe(p);
  const res: Mot[] = [];
  let i = 0;
  for (const m of t.matchAll(/[^ \t\n]+/g)) {
    const blancs = t.slice(i, m.index);
    res.push({ blancs: extraire(p.segments, i, m.index), segments: extraire(p.segments, m.index, m.index + m[0].length), retour: blancs.includes('\n') });
    i = m.index + m[0].length;
  }
  if (res.length && i < t.length) res[res.length - 1].fin = extraire(p.segments, i, t.length);
  return res;
}
