import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BetterSqlite3 from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Kysely, SqliteDialect } from 'kysely';
import { Migrator } from 'kysely/migration';
import { migrationProvider } from '../../src/core/database/migrations';
import { applyMigrations } from '../../src/core/database/db';
import type { Database } from '../../src/core/database/schema';

let dir: string;
let dbFile: string;
let sqlite: BetterSqlite3.Database;
let db: Kysely<Database>;

const snapshots = (): string[] => fs.readdirSync(dir).filter((f) => f.endsWith('.bak'));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantcare-snapshot-'));
  dbFile = path.join(dir, 'app.db');
  sqlite = new BetterSqlite3(dbFile);
  sqlite.pragma('journal_mode = WAL');
  db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.destroy();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('snapshot before migrating', () => {
  it('writes no snapshot for a new empty database', async () => {
    await applyMigrations(db, dbFile);
    expect(snapshots()).toEqual([]);
  });

  it('copies a database that has pending migrations and names the last applied one', async () => {
    const migrator = new Migrator({ db, provider: migrationProvider });
    await migrator.migrateTo('0009_sessions');
    sqlite.prepare("INSERT INTO roles (name) VALUES ('keepme')").run();

    await applyMigrations(db, dbFile);

    const [file] = snapshots();
    expect(snapshots()).toHaveLength(1);
    expect(file).toContain('after-0009_sessions');
    const copy = new BetterSqlite3(path.join(dir, file), { readonly: true });
    const roles = copy.prepare('SELECT name FROM roles').all() as { name: string }[];
    const done = copy.prepare('SELECT name FROM kysely_migration').all() as { name: string }[];
    copy.close();
    expect(roles.map((r) => r.name)).toContain('keepme');
    expect(done.map((m) => m.name)).not.toContain('0010_watering_history_id_index');
  });

  it('writes no snapshot when nothing is pending', async () => {
    await applyMigrations(db, dbFile);
    await applyMigrations(db, dbFile);
    expect(snapshots()).toEqual([]);
  });

  it('still migrates when the copy cannot be written', async () => {
    const migrator = new Migrator({ db, provider: migrationProvider });
    await migrator.migrateTo('0009_sessions');
    vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('no/such/folder');

    const applied = await applyMigrations(db, dbFile);

    expect(applied).toContain('0010_watering_history_id_index');
    expect(snapshots()).toEqual([]);
  });
});
