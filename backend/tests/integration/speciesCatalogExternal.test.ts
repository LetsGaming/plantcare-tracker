/** A second connection stands for another process, so the database has to be a file. */

import fs from 'fs';
import os from 'os';
import path from 'path';
import BetterSqlite3 from 'better-sqlite3';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantcare-species-'));
process.env.DB_PATH = path.join(workDir, 'species.db');

import { initDatabase, closeDb, getKysely } from '../../src/core/database/db';
import {
  SQLiteSpeciesCatalog,
  createSpeciesCache,
} from '../../src/modules/plants/infrastructure/SQLiteSpeciesCatalog';

let other: BetterSqlite3.Database;

beforeAll(async () => {
  await initDatabase();
  other = new BetterSqlite3(process.env.DB_PATH!);
});

afterAll(async () => {
  other.close();
  await closeDb();
  fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

describe('species cache', () => {
  it('reads again after another process wrote', async () => {
    const cache = createSpeciesCache();
    const names = async () =>
      (await new SQLiteSpeciesCatalog(getKysely(), cache).all()).map((entry) => entry.name);
    expect(await names()).toEqual([]);

    other.prepare("INSERT INTO species (name) VALUES ('Hoya kerrii')").run();

    expect(await names()).toEqual(['Hoya kerrii']);
  });
});
