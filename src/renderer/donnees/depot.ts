// Dépôt des bibliothèques.
// Dans l'application : base SQLite gérée par le processus principal (fichier ambon.sqlite du profil Windows).
// Dans un navigateur (développement, tests) : stockage local du navigateur, même interface.

import type { CollectionsAmbon, NomCollection } from './types';

export interface PontBdd {
  lister(collection: string): Promise<unknown[]>;
  enregistrer(collection: string, fiche: unknown): Promise<void>;
  /** Tout le lot, ou rien. */
  enregistrerLot(lot: { collection: string; fiche: unknown }[]): Promise<void>;
  supprimer(collection: string, id: string): Promise<void>;
  sauvegarder(): Promise<string | null>;
  /** Copie faite au démarrage si la base vient d'être convertie. */
  copieMigration?(): Promise<string | null>;
  emplacement(): Promise<string>;
}

declare global {
  interface Window {
    ambonBdd?: PontBdd;
  }
}

const pontNavigateur: PontBdd = {
  async lister(c) {
    try {
      return JSON.parse(localStorage.getItem(`ambon.bdd.${c}`) ?? '[]');
    } catch {
      return [];
    }
  },
  async enregistrer(c, fiche) {
    const liste = (await this.lister(c)) as { id: string }[];
    const f = fiche as { id: string };
    const i = liste.findIndex((x) => x.id === f.id);
    if (i >= 0) liste[i] = f;
    else liste.push(f);
    localStorage.setItem(`ambon.bdd.${c}`, JSON.stringify(liste));
  },
  async enregistrerLot(lot) {
    const avant = new Map([...new Set(lot.map((x) => `ambon.bdd.${x.collection}`))].map((cle) => [cle, localStorage.getItem(cle)]));
    try {
      for (const { collection, fiche } of lot) await this.enregistrer(collection, fiche);
    } catch (e) {
      for (const [cle, valeur] of avant) valeur === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, valeur);
      throw e;
    }
  },
  async supprimer(c, id) {
    const liste = ((await this.lister(c)) as { id: string }[]).filter((x) => x.id !== id);
    localStorage.setItem(`ambon.bdd.${c}`, JSON.stringify(liste));
  },
  async sauvegarder() {
    const tout: Record<string, unknown> = {};
    for (const c of ['chants', 'textes', 'notes', 'images', 'paroisses', 'livrets', 'categories', 'archives']) tout[c] = await this.lister(c);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(tout)], { type: 'application/json' }));
    a.download = `ambon-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    return a.download;
  },
  async emplacement() {
    return 'stockage local du navigateur';
  },
};

const pont = (): PontBdd => window.ambonBdd ?? pontNavigateur;

/** Cache mémoire : les bibliothèques d'une paroisse tiennent largement en mémoire, la recherche y est instantanée. */
const cache = new Map<NomCollection, Map<string, unknown>>();

export async function charger<C extends NomCollection>(c: C): Promise<CollectionsAmbon[C][]> {
  if (!cache.has(c)) {
    const liste = (await pont().lister(c)) as { id: string }[];
    cache.set(c, new Map(liste.map((f) => [f.id, f])));
  }
  return [...cache.get(c)!.values()] as CollectionsAmbon[C][];
}

/** Le processus principal a modifié la base lui-même : la prochaine lecture repartira d'elle. */
export const oublierCache = (c: NomCollection) => void cache.delete(c);

export async function lire<C extends NomCollection>(c: C, id: string): Promise<CollectionsAmbon[C] | undefined> {
  await charger(c);
  return cache.get(c)!.get(id) as CollectionsAmbon[C] | undefined;
}

export async function enregistrer<C extends NomCollection>(c: C, fiche: CollectionsAmbon[C], opts: { garderDate?: boolean } = {}): Promise<void> {
  await charger(c);
  const f = fiche as unknown as { id: string; modifie?: string };
  if (c !== 'categories' && !opts.garderDate) f.modifie = new Date().toISOString();
  cache.get(c)!.set(f.id, JSON.parse(JSON.stringify(fiche)));
  await pont().enregistrer(c, fiche);
}

type CollectionImport = 'chants' | 'textes' | 'notes';
export type FicheDeLot = { [C in CollectionImport]: { collection: C; fiche: CollectionsAmbon[C] } }[CollectionImport];

/** Enregistre plusieurs fiches ensemble. En cas d'échec, aucune n'est ajoutée. */
export async function enregistrerLot(lot: FicheDeLot[]): Promise<void> {
  const copies = lot.map(({ collection, fiche }) => ({ collection, fiche: { ...JSON.parse(JSON.stringify(fiche)), modifie: maintenant() } as FicheDeLot['fiche'] }));
  for (const { collection } of copies) await charger(collection);
  await pont().enregistrerLot(copies);
  for (const { collection, fiche } of copies) cache.get(collection)!.set(fiche.id, fiche);
}

export async function supprimer(c: NomCollection, id: string): Promise<void> {
  await charger(c);
  cache.get(c)!.delete(id);
  await pont().supprimer(c, id);
}

export const sauvegarderTout = () => pont().sauvegarder();
export const emplacementBase = () => pont().emplacement();
export const copieMigration = async () => (await window.ambonBdd?.copieMigration?.()) ?? null;
export const dansApplication = () => !!window.ambonBdd;

export function maintenant() {
  return new Date().toISOString();
}
