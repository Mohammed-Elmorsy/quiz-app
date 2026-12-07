import Database from 'better-sqlite3';
import { migrations } from './migrations.js';

export type Db = Database.Database;

/**
 * Opens a SQLite database, applies connection pragmas and runs pending migrations.
 * Pass ':memory:' for an isolated in-memory database (tests).
 */
export function openDatabase(filename: string): Db {
  const db = new Database(filename);

  // Must be set outside a transaction, on every connection (SQLite defaults it to OFF).
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  if (filename !== ':memory:') {
    // Readers don't block the writer (API requests vs. notification worker).
    db.pragma('journal_mode = WAL');
  }

  migrate(db);
  return db;
}

/** Applies every migration newer than `PRAGMA user_version`, each in its own transaction. */
export function migrate(db: Db): void {
  const current = db.pragma('user_version', { simple: true }) as number;

  migrations.slice(current).forEach((sql, i) => {
    const version = current + i + 1;
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${String(version)}`);
    })();
  });
}
