import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

process.env.DB_PATH = ':memory:';

import { initDatabase, closeDb, getKysely, getSqlite } from '../../src/core/database/db';
import {
  SQLiteSpeciesCatalog,
  createSpeciesCache,
} from '../../src/modules/plants/infrastructure/SQLiteSpeciesCatalog';

const insertDirectly = (name: string) =>
  getSqlite().prepare('INSERT INTO species (name) VALUES (?)').run(name);

const names = async (catalog: SQLiteSpeciesCatalog) =>
  (await catalog.all()).map((entry) => entry.name);

beforeAll(async () => {
  await initDatabase();
});

afterAll(async () => {
  await closeDb();
});

beforeEach(() => {
  getSqlite().prepare('DELETE FROM species').run();
});

describe('SQLiteSpeciesCatalog with a shared cache', () => {
  it('reads the table once for every catalog that shares the cache', async () => {
    const cache = createSpeciesCache();
    insertDirectly('Hoya carnosa');
    await new SQLiteSpeciesCatalog(getKysely(), cache).all();
    insertDirectly('Hoya kerrii');

    expect(await names(new SQLiteSpeciesCatalog(getKysely(), cache))).toEqual(['Hoya carnosa']);
  });

  it('reads again after a species was added', async () => {
    const cache = createSpeciesCache();
    const first = new SQLiteSpeciesCatalog(getKysely(), cache);
    await first.all();
    await first.add('Hoya carnosa');

    expect(await names(new SQLiteSpeciesCatalog(getKysely(), cache))).toEqual(['Hoya carnosa']);
  });

  it('keeps nothing of a species that was rolled back', async () => {
    const cache = createSpeciesCache();
    await expect(
      getKysely()
        .transaction()
        .execute(async (trx) => {
          const catalog = new SQLiteSpeciesCatalog(trx, cache);
          await catalog.add('Hoya carnosa');
          expect(await names(catalog)).toEqual(['Hoya carnosa']);
          throw new Error('rollback');
        }),
    ).rejects.toThrow('rollback');

    expect(await names(new SQLiteSpeciesCatalog(getKysely(), cache))).toEqual([]);
  });
});
