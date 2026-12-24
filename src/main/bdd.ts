// Base SQLite d'Ambon (module node:sqlite intégré à Electron : aucune dépendance native à compiler).
// Une table par bibliothèque ; chaque fiche est un document JSON. Un seul fichier contient tout,
// images importées comprises : la sauvegarde est une copie cohérente de ce fichier.

import { mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const COLLECTIONS = ['chants', 'textes', 'notes', 'images', 'paroisses', 'livrets', 'categories', 'archives'] as const;
export type Collection = (typeof COLLECTIONS)[number];

const SCHEMA = 3;

/**
 * Champs abandonnés le 23/12/2026 : statut des droits et source des textes (schéma 2), auteurs et cote des chants
 * (schéma 3). Retirés d'une fiche ; indique si elle a changé.
 * La source, l'auteur et la licence des images restent : ils servent aux crédits.
 */
function retirerAnciensChamps(c: Collection, fiche: unknown): boolean {
  let change = false;
  const oter = (objet: unknown, ...cles: string[]) => {
    for (const cle of cles)
      if (objet && typeof objet === 'object' && cle in objet) {
        delete (objet as Record<string, unknown>)[cle];
        change = true;
      }
  };
  if (c === 'chants' || c === 'textes') oter(fiche, 'source', 'droits');
  if (c === 'chants') oter(fiche, 'auteurs', 'cote');
  if (c === 'images') oter(fiche, 'statutDroits');
  if (c === 'livrets') {
    const blocs = (fiche as { livret?: { blocs?: unknown } }).livret?.blocs;
    if (Array.isArray(blocs)) for (const b of blocs) oter(b, 'source', 'droits', 'auteurs', 'cote');
  }
  return change;
}

export class BaseAmbon {
  private db: DatabaseSync;

  constructor(readonly chemin: string) {
    this.db = new DatabaseSync(chemin);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    for (const c of COLLECTIONS)
      this.db.exec(`CREATE TABLE IF NOT EXISTS ${c} (id TEXT PRIMARY KEY, json TEXT NOT NULL, modifie TEXT NOT NULL DEFAULT (datetime('now')))`);
    // PDF des archives, à part de leurs fiches : la liste s'affiche sans les charger.
    this.db.exec(`CREATE TABLE IF NOT EXISTS archives_pdf (id TEXT PRIMARY KEY, pdf BLOB NOT NULL)`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS meta (cle TEXT PRIMARY KEY, valeur TEXT)`);
    this.db.prepare(`INSERT OR IGNORE INTO meta (cle, valeur) VALUES ('version_schema', '1')`).run();
  }

  private verifier(c: string): Collection {
    if (!(COLLECTIONS as readonly string[]).includes(c)) throw new Error(`Bibliothèque inconnue : ${c}`);
    return c as Collection;
  }

  lister(c: string): unknown[] {
    const t = this.verifier(c);
    return (this.db.prepare(`SELECT json FROM ${t}`).all() as { json: string }[]).map((r) => JSON.parse(r.json));
  }

  enregistrer(c: string, fiche: { id: string }): void {
    const t = this.verifier(c);
    if (typeof fiche?.id !== 'string' || !fiche.id) throw new Error('Fiche sans identifiant');
    // Un fichier exporté par une version précédente peut encore porter ces champs.
    retirerAnciensChamps(t, fiche);
    this.db
      .prepare(`INSERT INTO ${t} (id, json, modifie) VALUES (?, ?, datetime('now')) ON CONFLICT(id) DO UPDATE SET json = excluded.json, modifie = excluded.modifie`)
      .run(fiche.id, JSON.stringify(fiche));
  }

  /** Plusieurs fiches en une seule transaction : toutes sont enregistrées, ou aucune. */
  enregistrerLot(lot: { collection: string; fiche: { id: string } }[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const { collection, fiche } of lot) this.enregistrer(collection, fiche);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  supprimer(c: string, id: string): void {
    const t = this.verifier(c);
    if (t === 'archives') this.db.prepare(`DELETE FROM archives_pdf WHERE id = ?`).run(id);
    this.db.prepare(`DELETE FROM ${t} WHERE id = ?`).run(id);
  }

  /** La fiche et son PDF ensemble, ou rien. */
  ajouterArchive(fiche: { id: string }, pdf: Uint8Array): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.enregistrer('archives', fiche);
      this.db.prepare(`INSERT INTO archives_pdf (id, pdf) VALUES (?, ?)`).run(fiche.id, pdf);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  lireArchive(id: string): { fiche: { titre: string }; pdf: Uint8Array } | null {
    const r = this.db.prepare(`SELECT json, pdf FROM archives JOIN archives_pdf USING (id) WHERE id = ?`).get(id) as { json: string; pdf: Uint8Array } | undefined;
    return r ? { fiche: JSON.parse(r.json), pdf: r.pdf } : null;
  }

  /** Copie complète et cohérente de la base dans un nouveau fichier. */
  sauvegarderVers(destination: string): void {
    this.db.prepare('VACUUM INTO ?').run(destination);
  }

  /**
   * Passage au schéma 3, une seule fois : retire des fiches existantes les champs abandonnés.
   * La base est d'abord copiée et la copie contrôlée ; sans copie valable, rien n'est modifié.
   * Retourne le chemin de la copie, ou null si aucune fiche n'était concernée.
   */
  migrer(dossierSauvegardes: string): string | null {
    const version = (this.db.prepare(`SELECT valeur FROM meta WHERE cle = 'version_schema'`).get() as { valeur: string }).valeur;
    if (Number(version) >= SCHEMA) return null;
    const changees: { c: Collection; id: string; json: string }[] = [];
    for (const c of COLLECTIONS)
      for (const { id, json } of this.db.prepare(`SELECT id, json FROM ${c}`).all() as { id: string; json: string }[]) {
        const fiche = JSON.parse(json);
        if (retirerAnciensChamps(c, fiche)) changees.push({ c, id, json: JSON.stringify(fiche) });
      }
    let copie: string | null = null;
    if (changees.length) {
      mkdirSync(dossierSauvegardes, { recursive: true });
      copie = path.join(dossierSauvegardes, `avant-conversion-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
      this.sauvegarderVers(copie);
      this.controlerCopie(copie);
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const { c, id, json } of changees) this.db.prepare(`UPDATE ${c} SET json = ? WHERE id = ?`).run(json, id);
      this.db.prepare(`UPDATE meta SET valeur = ? WHERE cle = 'version_schema'`).run(String(SCHEMA));
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return copie;
  }

  private controlerCopie(chemin: string) {
    const copie = new DatabaseSync(chemin, { readOnly: true });
    try {
      for (const c of COLLECTIONS) {
        const contenu = (db: DatabaseSync) => JSON.stringify(db.prepare(`SELECT id, json FROM ${c} ORDER BY id`).all());
        if (contenu(copie) !== contenu(this.db)) throw new Error(`Copie incomplète : ${c}`);
      }
    } finally {
      copie.close();
    }
  }

  fermer() {
    this.db.close();
  }
}
