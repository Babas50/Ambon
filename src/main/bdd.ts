// Base SQLite d'Ambon (module node:sqlite intégré à Electron : aucune dépendance native à compiler).
// Une table par bibliothèque ; chaque fiche est un document JSON. Un seul fichier contient tout,
// images importées comprises : la sauvegarde est une copie cohérente de ce fichier.

import { DatabaseSync } from 'node:sqlite';

export const COLLECTIONS = ['chants', 'textes', 'images', 'paroisses', 'livrets', 'categories'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export class BaseAmbon {
  private db: DatabaseSync;

  constructor(readonly chemin: string) {
    this.db = new DatabaseSync(chemin);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    for (const c of COLLECTIONS)
      this.db.exec(`CREATE TABLE IF NOT EXISTS ${c} (id TEXT PRIMARY KEY, json TEXT NOT NULL, modifie TEXT NOT NULL DEFAULT (datetime('now')))`);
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
    this.db.prepare(`DELETE FROM ${t} WHERE id = ?`).run(id);
  }

  /** Copie complète et cohérente de la base dans un nouveau fichier. */
  sauvegarderVers(destination: string): void {
    this.db.prepare('VACUUM INTO ?').run(destination);
  }

  fermer() {
    this.db.close();
  }
}
