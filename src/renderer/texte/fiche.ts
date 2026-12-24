// Texte mis en forme des fiches de bibliothèque (chants, textes et notes). Aucune dépendance au DOM.
// Le texte brut (`refrain`, `couplets`, `contenu`) reste la référence pour la recherche et les doublons ;
// `riche` n'est gardé que s'il apporte quelque chose, et ignoré s'il ne correspond plus au texte brut.

import type { Paragraphe } from '../model';
import type { Chant, Note } from '../donnees/types';
import { compacter, depuisTexte, extraire, styleDe, texteDe, versTexte } from './riche';

/** Sans paragraphes vides ni blancs autour de chaque paragraphe. */
export function nettoyer(paras: Paragraphe[]): Paragraphe[] {
  return paras
    .map((p) => {
      const t = texteDe(p);
      const debut = t.length - t.replace(/^[ \t\n]+/, '').length;
      return { ...p, segments: compacter(extraire(p.segments, debut, t.replace(/[ \t\n]+$/, '').length)) };
    })
    .filter((p) => texteDe(p).trim());
}

const copier = (paras: Paragraphe[]): Paragraphe[] => JSON.parse(JSON.stringify(paras));

/** La mise en forme, ou rien si le texte brut suffit à retrouver les mêmes paragraphes. */
function utile(paras: Paragraphe[]): Paragraphe[] | undefined {
  const stylee = paras.some((p) => p.segments.some((s) => Object.keys(styleDe(s)).length) || Object.entries(p).some(([c, v]) => c !== 'segments' && c !== 'refrain' && v !== undefined));
  const bruts = depuisTexte(versTexte(paras));
  const identiques = bruts.length === paras.length && bruts.every((b, i) => texteDe(b) === texteDe(paras[i]));
  return stylee || !identiques ? copier(paras) : undefined;
}

const lisible = (riche: unknown): riche is Paragraphe[] => Array.isArray(riche) && riche.every((p) => Array.isArray(p?.segments));

// ---------- Textes et notes ----------

export function richeDuTexte(t: Note): Paragraphe[] | undefined {
  return lisible(t.riche) && versTexte(t.riche) === t.contenu ? copier(t.riche) : undefined;
}

export const parasDuTexte = (t: Note): Paragraphe[] => richeDuTexte(t) ?? depuisTexte(t.contenu);

export function ecrireTexte(t: Note, paras: Paragraphe[]) {
  const propres = nettoyer(paras);
  t.contenu = versTexte(propres);
  t.riche = utile(propres);
}

// ---------- Chants : le refrain d'abord, puis les couplets ----------

function richeDuChant(c: Chant): Paragraphe[] | undefined {
  if (!lisible(c.riche)) return undefined;
  const refrain = c.riche.filter((p) => p.refrain).map(texteDe);
  const couplets = c.riche.filter((p) => !p.refrain).map(texteDe);
  const attendus = c.couplets.filter((x) => x.trim());
  const pareil = refrain.join('') === c.refrain && couplets.length === attendus.length && couplets.every((x, i) => x === attendus[i]);
  return pareil ? copier(c.riche) : undefined;
}

export function parasDuChant(c: Chant): Paragraphe[] {
  const brut = (texte: string): Paragraphe => ({ segments: [{ texte }] });
  return richeDuChant(c) ?? [...(c.refrain.trim() ? [{ ...brut(c.refrain), refrain: true }] : []), ...c.couplets.filter((x) => x.trim()).map(brut)];
}

export function ecrireChant(c: Chant, paras: Paragraphe[]) {
  const propres = nettoyer(paras);
  const refrain = propres.find((p) => p.refrain);
  const couplets = propres.filter((p) => p !== refrain).map((p) => ({ ...p, refrain: undefined }));
  c.refrain = refrain ? texteDe(refrain) : '';
  c.couplets = couplets.length ? couplets.map(texteDe) : [''];
  c.riche = utile(refrain ? [refrain, ...couplets] : couplets);
}

/** Marques de chaque partie : « R/ » pour le refrain, numéro pour les couplets, sauf s'ils portent déjà une marque. */
function marques(textes: { texte: string; refrain: boolean }[]): string[] {
  let n = 0;
  return textes.map(({ texte, refrain }) => {
    if (refrain) return 'R/ ';
    if (/^R\s*\//.test(texte)) return '';
    n++;
    return /^\d+[.)]/.test(texte) ? '' : `${n}. `;
  });
}

/** Chant prêt pour un bloc de livret, marques « R/ » et numéros compris. */
export function chantPourLivret(c: Chant): { texte: string; riche: Paragraphe[] | undefined } {
  const paras = nettoyer(parasDuChant(c));
  const debuts = marques(paras.map((p) => ({ texte: texteDe(p), refrain: !!p.refrain })));
  const marquees = paras.map(({ refrain: _, ...p }, i) => ({ ...p, segments: compacter([{ texte: debuts[i] }, ...p.segments]) }));
  // Une fiche en texte brut s'insère en texte brut : le livret en fait lui-même des paragraphes.
  return { texte: versTexte(marquees), riche: richeDuChant(c) && marquees };
}
