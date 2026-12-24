// Date d'un ancien livret, cherchée dans le nom du fichier ou le début du document. Rien n'est deviné :
// sans jour, mois et année, pas de date.

import { normaliser } from './recherche';

const MOIS = ['janv', 'fev', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];

function iso(a: number, m: number, j: number): string {
  const d = new Date(Date.UTC(a, m - 1, j));
  return a >= 1950 && a < 2100 && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : '';
}

export function trouverDate(texte: string): { date: string; aVerifier: boolean } | null {
  const t = normaliser(texte);
  const formes: [RegExp, (r: string[]) => string, boolean?][] = [
    [/(?<!\d)(\d{1,2})(?:er)?[ ._-]*(janv(?:ier)?|fev(?:r(?:ier)?)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)[ ._-]*(\d{4})(?!\d)/g, (r) => iso(+r[3], MOIS.findIndex((m) => r[2].startsWith(m)) + 1, +r[1])],
    [/(?<!\d)(\d{4})[ ._/-]?(\d{2})[ ._/-]?(\d{2})(?!\d)/g, (r) => iso(+r[1], +r[2], +r[3])],
    [/(?<!\d)(\d{1,2})[ ._/-](\d{1,2})[ ._/-](\d{4})(?!\d)/g, (r) => iso(+r[3], +r[2], +r[1])],
    [/(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/g, (r) => iso(+r[3], +r[2], +r[1])],
    [/(?<!\d)(\d{1,2})[._/-](\d{1,2})[._/-](\d{2})(?!\d)/g, (r) => iso(2000 + +r[3], +r[2], +r[1]), true],
  ];
  for (const [motif, lire, aVerifier = false] of formes)
    for (const r of t.matchAll(motif)) {
      const date = lire(r);
      if (date) return { date, aVerifier };
    }
  return null;
}

/** Année pour le classement : celle de la date, sinon une année écrite dans le titre ou le dossier. */
export const anneeDe = (a: { date: string; titre: string; dossier: string }) =>
  a.date.slice(0, 4) || (/(?<!\d)(19[5-9]\d|20\d\d)(?!\d)/.exec(a.titre) ?? /(?<!\d)(19[5-9]\d|20\d\d)(?!\d)/.exec(a.dossier))?.[1] || '';
