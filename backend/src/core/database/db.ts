/**
 * src/core/database/db.ts
 *
 * SQLite connection and Kysely instance.
 *
 *  - WAL mode lets reads proceed while a write is in progress.
 *  - synchronous NORMAL is safe with WAL and faster than FULL.
 *  - foreign_keys must be enabled per connection.
 *  - One connection per process: better-sqlite3 is synchronous, so a pool
 *    would only add overhead.
 *
 * `initDatabase()` applies pending migrations and must complete before the
 * app serves requests. Repositories use `getKysely()`; the raw handle
 * (`getSqlite()`) is for health checks and the synchronous source-health
 * store.
 */

import BetterSqlite3 from 'better-sqlite3';
import type { Database as SqliteDatabase } from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { Kysely, sql } from 'kysely';
import { Migrator } from 'kysely/migration';
import { logger } from '../logging';
import { getConfig } from '../config';
import type { Database } from './schema';
import { migrationProvider } from './migrations';
import { createCachedSqliteDialect } from './cachedSqliteDialect';
import type { CachedSqliteDatabase } from './cachedSqliteDialect';

let sqlite: SqliteDatabase | null = null;
let kysely: Kysely<Database> | null = null;
let statements: CachedSqliteDatabase | null = null;

const IN_MEMORY = ':memory:';

const openSqlite = (): SqliteDatabase => {
  const { dbPath } = getConfig();
  if (dbPath !== IN_MEMORY) fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new BetterSqlite3(dbPath);
  db.pragma('busy_timeout = 5000');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('cache_size = -64000'); // 64 MB
  db.pragma('temp_store = MEMORY');
  db.pragma('mmap_size = 134217728'); // 128 MB memory-mapped I/O
  db.pragma('journal_size_limit = 67108864'); // 64 MB

  logger.debug(`SQLite database opened at ${dbPath}`);
  return db;
};

/** The raw better-sqlite3 connection, opened on first use. */
export const getSqlite = (): SqliteDatabase => (sqlite ??= openSqlite());

/** The typed query builder over the shared connection. */
export const getKysely = (): Kysely<Database> => {
  if (!kysely) {
    const { dialect, statements: cache } = createCachedSqliteDialect(getSqlite());
    statements = cache;
    kysely = new Kysely<Database>({ dialect });
  }
  return kysely;
};

/** Drops every cached prepared statement so the next queries prepare afresh. */
export const clearStatementCache = (): void => statements?.clear();

const fileHasData = (file: string): boolean => {
  try {
    return fs.statSync(file).size > 0;
  } catch {
    return false;
  }
};

/**
 * Writes a consistent copy of the database next to `dbFile` before pending
 * migrations change stored data. A failure is logged and never blocks startup.
 */
const snapshotBeforeMigrating = async (
  db: Kysely<Database>,
  migrator: Migrator,
  dbFile: string,
): Promise<void> => {
  try {
    const stored = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM sqlite_master
      WHERE type = 'table' AND name NOT IN ('kysely_migration', 'kysely_migration_lock') AND name NOT LIKE 'sqlite%'`.execute(
      db,
    );
    if (!stored.rows[0]?.n) return;
    const known = await migrator.getMigrations();
    if (!known.some((m) => m.executedAt === undefined)) return;
    const applied = known.filter((m) => m.executedAt !== undefined).map((m) => m.name);
    const last = applied.length ? applied[applied.length - 1] : 'none';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = `${dbFile}.${stamp}.after-${last}.bak`;
    await sql`VACUUM INTO ${target}`.execute(db);
    logger.info(`Database snapshot written to ${target}`);
  } catch (error) {
    logger.warn(`Database snapshot before migrating failed: ${String(error)}`);
  }
};

/**
 * Applies every pending migration to the given database. Throws when one fails.
 * With `dbFile`, an existing non-empty database file is copied first when
 * migrations are pending.
 */
export const applyMigrations = async (db: Kysely<Database>, dbFile?: string): Promise<string[]> => {
  const migrator = new Migrator({ db, provider: migrationProvider });
  if (dbFile && dbFile !== IN_MEMORY && fileHasData(dbFile)) {
    await snapshotBeforeMigrating(db, migrator, dbFile);
  }
  let outcome: Awaited<ReturnType<Migrator['migrateToLatest']>>;
  try {
    outcome = await migrator.migrateToLatest();
  } finally {
    clearStatementCache();
  }
  const { error, results } = outcome;
  if (error) throw error instanceof Error ? error : new Error(String(error));
  return (results ?? []).filter((r) => r.status === 'Success').map((r) => r.migrationName);
};

/** Brings the process database up to date; must finish before requests are served. */
export const initDatabase = async (): Promise<void> => {
  for (const name of await applyMigrations(getKysely(), getConfig().dbPath)) {
    logger.info(`Applied migration ${name}`);
  }
  const db = getSqlite();
  db.pragma('analysis_limit = 1000');
  db.pragma('optimize = 0x10002');
};

/** Closes the connection; call during shutdown so the WAL is checkpointed. */
export const closeDb = async (): Promise<void> => {
  if (!sqlite) return;
  if (sqlite.open) {
    try {
      sqlite.pragma('optimize');
    } catch (error) {
      logger.warn(`SQLite optimize failed during shutdown: ${String(error)}`);
    }
  }
  // Destroying Kysely closes the underlying connection.
  if (kysely) await kysely.destroy();
  else sqlite.close();
  statements?.clear();
  statements = null;
  kysely = null;
  sqlite = null;
  logger.debug('SQLite database closed.');
};
