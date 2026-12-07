import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { sql } from 'kysely';

process.env.DB_PATH = ':memory:';

import { initDatabase, closeDb, getKysely } from '../../src/core/database/db';
import { SQLiteImageRepository } from '../../src/modules/images/infrastructure/SQLiteImageRepository';
import {
  coverOf,
  loadCoverMap,
  loadEntityImages,
  newestImageIdSql,
} from '../../src/modules/images/infrastructure/imageRows';

const images = new SQLiteImageRepository();

beforeAll(async () => {
  await initDatabase();
});
afterAll(closeDb);

describe('image row helpers', () => {
  it('picks the newest image per entity, ties broken by id', async () => {
    await images.create('plant', 901, 'http://h/a1.webp', 100);
    await images.create('plant', 901, 'http://h/a2.webp', 200);
    const newest = await images.create('plant', 901, 'http://h/a3.webp', 200);
    await images.create('substrate', 901, 'http://h/s1.webp', 900);
    const result = await sql<{ cover_id: number | null }>`SELECT ${newestImageIdSql(
      'plant',
      'e.id',
    )} AS cover_id FROM (SELECT 901 AS id) e`.execute(getKysely());
    expect(result.rows[0]!.cover_id).toBe(newest);
  });

  it('loads covers by image id and skips null ids', async () => {
    const one = await images.create('component', 902, 'http://h/c1.webp', 10);
    const covers = await loadCoverMap([one, null]);
    expect([...covers.keys()]).toEqual([one]);
    expect(covers.get(one)!.url).toContain('c1.webp');
    expect((await loadCoverMap([null])).size).toBe(0);
  });

  it('loads every image of several entities oldest first', async () => {
    const x2 = await images.create('substrate', 903, 'http://h/x2.webp', 20);
    const x1 = await images.create('substrate', 903, 'http://h/x1.webp', 10);
    const y1 = await images.create('substrate', 904, 'http://h/y1.webp', 5);
    await images.create('plant', 903, 'http://h/other.webp', 1);
    const byEntity = await loadEntityImages('substrate', [903, 904, 905]);
    expect(byEntity.get(903)!.map((i) => i.id)).toEqual([x1, x2]);
    expect(byEntity.get(904)!.map((i) => i.id)).toEqual([y1]);
    expect(byEntity.has(905)).toBe(false);
    expect(coverOf(byEntity.get(903)!)!.id).toBe(x2);
    expect(coverOf([])).toBeNull();
    expect((await loadEntityImages('plant', [])).size).toBe(0);
  });
});
