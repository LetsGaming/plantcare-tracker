/**
 * The q parameter of the lists, served by the FTS5 trigram index, returns exactly the rows,
 * order, pages and totals of a plain LIKE search.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import { Migrator } from 'kysely/migration';

process.env.DB_PATH = ':memory:';

import { initDatabase, closeDb, getSqlite, getKysely } from '../../src/core/database/db';
import { migrationProvider } from '../../src/core/database/migrations';
import { containsText, decodeCursor, escapeLike, type Cursor } from '../../src/core/pagination';
import { SQLitePlantRepository } from '../../src/modules/plants/infrastructure/SQLitePlantRepository';
import { SQLiteSpeciesCatalog } from '../../src/modules/plants/infrastructure/SQLiteSpeciesCatalog';
import { SpeciesResolver } from '../../src/modules/plants/domain/SpeciesResolver';
import { SQLiteSubstrateRepository } from '../../src/modules/substrate/infrastructure/SQLiteSubstrateRepository';
import { SQLiteComponentRepository } from '../../src/modules/components/infrastructure/SQLiteComponentRepository';

const plants = new SQLitePlantRepository((db) => new SpeciesResolver(new SQLiteSpeciesCatalog(db)));
const substrates = new SQLiteSubstrateRepository();
const components = new SQLiteComponentRepository();

const NAMES = [
  'Monstera deliciosa',
  'monstera Adansonii',
  'MONSTERA albo',
  'Gummibaum Ünal',
  'gummibaum ünal',
  'Ölbaum Straße',
  'STRASSE',
  '100% Torf',
  '100 Torf',
  '50%_mix',
  'a_b_c',
  'axbxc',
  'Say "cheese"',
  "Bob's plant",
  'back\\slash',
  'semi;colon -- dash',
  'star * OR NOT ( NEAR',
  'emoji 🌱🌿🌵',
  'café',
  'cafe',
  'ab',
  'xyz',
];

const QUERIES = [
  'mon',
  'MONSTERA',
  'stera del',
  'ünal',
  'Ünal',
  'ÜNAL',
  'aße',
  'asse',
  '100%',
  '0%_',
  'a_b',
  '"ch',
  'y "cheese"',
  "b's",
  'k\\s',
  '-- d',
  ' OR ',
  'NEAR',
  '* O',
  '🌱🌿🌵',
  '🌱',
  'café',
  'caf',
  'ab',
  'm',
  '%',
  '_',
  '"',
  'ü',
  'nothing here',
  'spec',
  'Ficus',
  'ficus elas',
];

const ids = (sql: string, ...params: unknown[]): number[] =>
  (
    getSqlite()
      .prepare(sql)
      .all(...params) as { id: number }[]
  ).map((row) => row.id);

const like = (column: string) => `${column} LIKE '%' || ? || '%' ESCAPE '\\'`;

const insert = (sql: string, ...params: unknown[]): number =>
  Number(
    getSqlite()
      .prepare(sql)
      .run(...params).lastInsertRowid,
  );

const walk = async (
  load: (cursor: Cursor | null) => Promise<{ ids: number[]; nextCursor: string | null }>,
  sort: 'created' | 'name',
): Promise<number[]> => {
  const all: number[] = [];
  let cursor: Cursor | null = null;
  for (let guard = 0; guard < 200; guard++) {
    const page = await load(cursor);
    all.push(...page.ids);
    if (!page.nextCursor) return all;
    cursor = decodeCursor(page.nextCursor, sort, {
      valueType: sort === 'name' ? 'string' : 'number',
      idType: 'number',
    });
  }
  throw new Error('paging does not end');
};

const ORDER = {
  created: (t: string) => `${t}.created_at DESC, ${t}.id DESC`,
  name: (t: string) => `${t}.name COLLATE NOCASE, ${t}.id`,
};

let owner: number;

beforeAll(async () => {
  await initDatabase();
  owner = insert("INSERT INTO users (username, password) VALUES ('search-owner', 'h')");
  const other = insert("INSERT INTO users (username, password) VALUES ('search-other', 'h')");
  const species = ['Ficus elastica', 'Ficus lyrata Ünica', 'Species "quoted" 100%'].map((name) =>
    insert('INSERT INTO species (name) VALUES (?)', name),
  );
  NAMES.forEach((name, i) => {
    const user = i % 4 === 3 ? other : owner;
    const isPublic = i % 3 === 0 ? 1 : 0;
    const createdAt = 1_700_000_000 + (i % 5);
    insert(
      'INSERT INTO plants (name, user_id, is_public, created_at, species_id) VALUES (?, ?, ?, ?, ?)',
      name,
      user,
      isPublic,
      createdAt,
      i % 2 === 0 ? species[i % 3] : null,
    );
    insert(
      'INSERT INTO substrates (name, user_id, is_public, created_at) VALUES (?, ?, ?, ?)',
      name,
      user,
      isPublic,
      createdAt,
    );
    insert('INSERT INTO components (name, fineness_id) VALUES (?, 1)', name);
  });
});

afterAll(async () => {
  await closeDb();
});

describe.each(['created', 'name'] as const)('plant search sorted by %s', (sort) => {
  it.each(QUERIES)('mine, q=%j', async (q) => {
    const expected = ids(
      `SELECT p.id FROM plants p LEFT JOIN species s ON s.id = p.species_id
       WHERE p.user_id = ? AND (${like('p.name')} OR ${like('s.name')})
       ORDER BY ${ORDER[sort]('p')}`,
      owner,
      escapeLike(q),
      escapeLike(q),
    );

    const found = await walk(async (cursor) => {
      const page = await plants.listMine(owner, { q, sort, cursor, limit: 2 }, 0);
      if (!cursor) expect(page.total).toBe(expected.length);
      return { ids: page.items.map((p) => p.plant_id), nextCursor: page.nextCursor };
    }, sort);

    expect(found).toEqual(expected);
  });

  it.each(QUERIES)('public, q=%j', async (q) => {
    const expected = ids(
      `SELECT p.id FROM plants p WHERE p.is_public = 1 AND ${like('p.name')} ORDER BY ${ORDER[sort]('p')}`,
      escapeLike(q),
    );

    const found = await walk(async (cursor) => {
      const page = await plants.listPublic({ q, sort, cursor, limit: 2 });
      if (!cursor) expect(page.total).toBe(expected.length);
      return { ids: page.items.map((p) => p.plant_id), nextCursor: page.nextCursor };
    }, sort);

    expect(found).toEqual(expected);
  });
});

describe.each(['created', 'name'] as const)('substrate search sorted by %s', (sort) => {
  it.each(QUERIES)('mine and public, q=%j', async (q) => {
    for (const scope of ['mine', 'public'] as const) {
      const expected = ids(
        `SELECT s.id FROM substrates s
         WHERE ${scope === 'mine' ? 's.user_id = ?' : 's.is_public = ?'} AND ${like('s.name')}
         ORDER BY ${ORDER[sort]('s')}`,
        scope === 'mine' ? owner : 1,
        escapeLike(q),
      );

      const found = await walk(async (cursor) => {
        const params = { q, sort, cursor, limit: 2, componentId: null };
        const page =
          scope === 'mine'
            ? await substrates.listMine(owner, params)
            : await substrates.listPublic(params);
        if (!cursor) expect(page.total).toBe(expected.length);
        return { ids: page.items.map((s) => s.id), nextCursor: page.nextCursor };
      }, sort);

      expect(found).toEqual(expected);
    }
  });
});

describe('component search', () => {
  it.each(QUERIES)('q=%j', async (q) => {
    const expected = ids(
      `SELECT c.id FROM components c WHERE ${like('c.name')} ORDER BY ${ORDER.name('c')}`,
      escapeLike(q),
    );

    const found = await walk(async (cursor) => {
      const page = await components.findPage({ q, cursor, limit: 2 }, 'name');
      return { ids: page.items.map((c) => c.id), nextCursor: page.nextCursor };
    }, 'name');

    expect(found).toEqual(expected);
    expect(await components.count(q)).toBe(expected.length);
  });
});

describe('search index', () => {
  const target = { column: 'c.name', idColumn: 'c.id', fts: 'components_fts' };
  const compiled = (q: string) => containsText(q, target).compile(getKysely()).sql;

  it('is used from three characters on, counted as characters', () => {
    expect(compiled('mon')).toContain('MATCH');
    expect(compiled('mo')).not.toContain('MATCH');
    expect(compiled('🌱🌿')).not.toContain('MATCH');
    expect(compiled('ab\x00cd')).not.toContain('MATCH');
  });

  it('follows inserts, renames, deletes and cascades', async () => {
    const user = insert("INSERT INTO users (username, password) VALUES ('search-gone', 'h')");
    const species = insert("INSERT INTO species (name) VALUES ('Temporaria')");
    const plant = insert(
      'INSERT INTO plants (name, user_id, species_id) VALUES (?, ?, ?)',
      'Before rename',
      user,
      species,
    );
    const substrate = insert("INSERT INTO substrates (name, user_id) VALUES ('Old mix', ?)", user);
    const component = insert("INSERT INTO components (name, fineness_id) VALUES ('Old bark', 1)");
    const matches = (table: string, term: string) =>
      ids(`SELECT rowid AS id FROM ${table} WHERE ${table} MATCH ?`, `"${term}"`);

    getSqlite().prepare("UPDATE plants SET name = 'After rename' WHERE id = ?").run(plant);
    getSqlite().prepare("UPDATE species SET name = 'Permanens' WHERE id = ?").run(species);
    getSqlite().prepare("UPDATE substrates SET name = 'New mix' WHERE id = ?").run(substrate);
    getSqlite().prepare("UPDATE components SET name = 'New bark' WHERE id = ?").run(component);

    expect(matches('plants_fts', 'Before')).toEqual([]);
    expect(matches('plants_fts', 'After')).toEqual([plant]);
    expect(matches('species_fts', 'Permanens')).toEqual([species]);
    expect(matches('substrates_fts', 'New mix')).toEqual([substrate]);
    expect(matches('components_fts', 'New bark')).toEqual([component]);

    getSqlite().prepare('DELETE FROM substrates WHERE id = ?').run(substrate);
    getSqlite().prepare('DELETE FROM components WHERE id = ?').run(component);
    // The plant goes with its owner through the foreign key.
    getSqlite().prepare('DELETE FROM users WHERE id = ?').run(user);
    getSqlite().prepare('DELETE FROM species WHERE id = ?').run(species);

    expect(matches('plants_fts', 'After')).toEqual([]);
    expect(matches('substrates_fts', 'New mix')).toEqual([]);
    for (const table of ['plants', 'species', 'substrates', 'components']) {
      expect(() =>
        getSqlite().exec(
          `INSERT INTO ${table}_fts (${table}_fts, rank) VALUES ('integrity-check', 1)`,
        ),
      ).not.toThrow();
    }
  });

  it('is filled from the rows that existed before the migration', async () => {
    const sqlite = new BetterSqlite3(':memory:');
    const db = new Kysely<unknown>({ dialect: new SqliteDialect({ database: sqlite }) });
    const migrator = new Migrator({ db, provider: migrationProvider });
    await migrator.migrateTo('0012_image_url_index');
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO species (id, name) VALUES (1, 'Existing species');
      INSERT INTO plants (id, name, user_id) VALUES (1, 'Existing plant', 9);
      INSERT INTO substrates (id, name, user_id) VALUES (1, 'Existing mix', 9);
      INSERT INTO components (id, name, fineness_id) VALUES (1, 'Existing bark', 1);
    `);

    const { error } = await migrator.migrateToLatest();

    expect(error).toBeUndefined();
    for (const table of ['plants', 'species', 'substrates', 'components']) {
      expect(
        sqlite
          .prepare(`SELECT rowid AS id FROM ${table}_fts WHERE ${table}_fts MATCH 'Exist'`)
          .all(),
      ).toEqual([{ id: 1 }]);
    }
    await db.destroy();
  });
});
