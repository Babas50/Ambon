// Recherche sans tenir compte des accents ni des majuscules, filtres combinables et tris.

export function normaliser(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .toLowerCase();
}

/** Tous les mots de la requête doivent apparaître (dans n'importe quel champ). */
export function correspond(requete: string, ...champs: (string | string[] | undefined)[]): boolean {
  const mots = normaliser(requete).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const texte = normaliser(champs.flat().filter(Boolean).join(' '));
  return mots.every((m) => texte.includes(m));
}

export type CleTri = 'nom' | 'ajout' | 'modification' | 'utilisation' | 'date';

export const LIBELLES_TRI: Record<CleTri, string> = {
  nom: 'Nom',
  ajout: 'Date d’ajout',
  modification: 'Date de modification',
  utilisation: 'Dernière utilisation',
  date: 'Date de célébration',
};

export function trier<T>(liste: T[], cle: CleTri, acces: { nom: (x: T) => string; ajout: (x: T) => string; modification: (x: T) => string; utilisation?: (x: T) => string; date?: (x: T) => string }): T[] {
  const c = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  const copie = [...liste];
  if (cle === 'nom') return copie.sort((a, b) => c.compare(acces.nom(a), acces.nom(b)));
  const f = cle === 'ajout' ? acces.ajout : cle === 'modification' ? acces.modification : cle === 'utilisation' ? acces.utilisation : acces.date;
  if (!f) return copie;
  // Les plus récents d'abord ; les fiches sans date à la fin.
  return copie.sort((a, b) => (f(b) || '').localeCompare(f(a) || ''));
}

/** Choix neutre d'un filtre, toujours en tête de liste : « Moment : tous », « Étiquette : toutes ». */
export const choixTous = (libelle: string, feminin = false) => ['', `${libelle} : ${feminin ? 'toutes' : 'tous'}`] as const;

/** Choix du filtre par étiquette, présent même quand aucune étiquette n'existe encore. */
export const choixEtiquettes = (etiquettes: string[]) => [choixTous('Étiquette', true), ...etiquettes.map((e) => [e, e] as const)];

export function toutesLesEtiquettes(fiches: { etiquettes: string[] }[]): string[] {
  const c = new Intl.Collator('fr', { sensitivity: 'base' });
  return [...new Set(fiches.flatMap((f) => f.etiquettes))].sort(c.compare);
}
