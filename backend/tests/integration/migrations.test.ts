import { describe, it, expect } from 'vitest';
import BetterSqlite3 from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import { Migrator, NO_MIGRATIONS } from 'kysely/migration';
import { migrationProvider } from '../../src/core/database/migrations';
import { applyMigrations } from '../../src/core/database/db';
import type { Database } from '../../src/core/database/schema';

const open = () => {
  const sqlite = new BetterSqlite3(':memory:');
  const db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
  return { sqlite, db };
};

describe('baseline migration', () => {
  it('builds the full schema on an empty database', async () => {
    const { sqlite, db } = open();
    const applied = await applyMigrations(db);
    const onDisk = Object.keys(await migrationProvider.getMigrations()).sort();
    expect(applied).toEqual(onDisk);
    // Names that databases in the field have recorded. They must never change or reorder.
    expect(applied.slice(0, 12)).toEqual([
      '0001_baseline',
      '0002_purge_orphan_images',
      '0003_relative_image_paths',
      '0004_source_health_issues',
      '0005_image_embeddings',
      '0006_list_indexes',
      '0007_image_variants',
      '0008_sales',
      '0009_sessions',
      '0010_watering_history_id_index',
      '0011_substrate_copy_on_use',
      '0012_image_url_index',
    ]);
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((r) => (r as { name: string }).name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'users',
        'plants',
        'images',
        'watering_records',
        'substrate_components',
        'scrape_source_health',
        'kysely_migration',
      ]),
    );
    await db.destroy();
  });

  it('is recorded once and is a no-op afterwards', async () => {
    const { db } = open();
    await applyMigrations(db);
    expect(await applyMigrations(db)).toEqual([]);
    await db.destroy();
  });

  it('adopts a database created before migrations existed without touching its data', async () => {
    const { sqlite, db } = open();
    sqlite.exec(`
      CREATE TABLE roles (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password TEXT NOT NULL,
        role_id INTEGER NOT NULL DEFAULT 3,
        created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
      );
      INSERT INTO roles (id, name) VALUES (1, 'admin'), (2, 'user'), (3, 'guest');
      INSERT INTO users (id, username, password, role_id) VALUES (2, 'guest', 'legacy-hash', 3);
      INSERT INTO users (id, username, password, role_id) VALUES (5, 'alice', 'alice-hash', 2);
    `);

    await applyMigrations(db);

    const users = sqlite.prepare('SELECT id, username, password FROM users ORDER BY id').all();
    expect(users).toEqual([
      { id: 2, username: 'guest', password: 'legacy-hash' },
      { id: 5, username: 'alice', password: 'alice-hash' },
    ]);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM roles').get()).toEqual({ n: 3 });
    await db.destroy();
  });
});

describe('list index migration', () => {
  it('keeps existing rows and swaps the plants list index', async () => {
    const { sqlite, db } = open();
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error: baselineError } = await migrator.migrateTo('0001_baseline');
    if (baselineError) throw baselineError;
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO plants (id, name, user_id) VALUES (1, 'a', 9), (2, 'b', 9);
      INSERT INTO images (id, image_url, entity_type, entity_id) VALUES (1, '/uploads/plant/a.webp', 'plant', 1);
    `);

    const { error } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();

    expect(sqlite.prepare('SELECT id FROM plants ORDER BY id').all()).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
    expect(sqlite.prepare('SELECT id FROM images').all()).toEqual([{ id: 1 }]);
    const indexes = (sqlite.prepare('PRAGMA index_list(plants)').all() as { name: string }[]).map(
      (r) => r.name,
    );
    expect(indexes).toContain('idx_plants_user_created');
    expect(indexes).not.toContain('idx_plants_list');
    await db.destroy();
  });
});

describe('variant, sales and session migrations', () => {
  it('apply on a populated 0006 database without touching existing rows', async () => {
    const { sqlite, db } = open();
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error: earlierError } = await migrator.migrateTo('0006_list_indexes');
    if (earlierError) throw earlierError;
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO plants (id, name, user_id) VALUES (1, 'a', 9);
      INSERT INTO images (id, image_url, entity_type, entity_id, upload_date)
        VALUES (1, '/uploads/plant/a.webp', 'plant', 1, 1700000000);
    `);

    const { error } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();

    expect(sqlite.prepare('SELECT * FROM images').all()).toEqual([
      {
        id: 1,
        image_url: '/uploads/plant/a.webp',
        entity_type: 'plant',
        entity_id: 1,
        upload_date: 1700000000,
        width: null,
        height: null,
        placeholder: null,
        variants: 0,
      },
    ]);
    expect(sqlite.prepare('SELECT id, name FROM plants').all()).toEqual([{ id: 1, name: 'a' }]);
    const tables = (
      sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
        name: string;
      }[]
    ).map((r) => r.name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'sales_items',
        'sales_price_points',
        'sales_source_state',
        'sessions',
      ]),
    );
    await db.destroy();
  });

  const latest = async () => {
    const { sqlite, db } = open();
    sqlite.pragma('foreign_keys = ON');
    await applyMigrations(db);
    return { sqlite, db };
  };

  it('creates the sales indexes with their partial predicates and a rowid-less price table', async () => {
    const { sqlite, db } = await latest();
    const master = sqlite
      .prepare(
        "SELECT name, sql FROM sqlite_master WHERE tbl_name IN ('sales_items', 'sales_price_points')",
      )
      .all() as { name: string; sql: string | null }[];
    const sqlOf = (name: string) => master.find((r) => r.name === name)?.sql ?? '';

    expect(sqlOf('idx_sales_active_first_seen')).toMatch(
      /\(first_seen_at DESC, sale_id DESC\) WHERE active = 1/,
    );
    expect(sqlOf('idx_sales_inactive_seen')).toMatch(/WHERE active = 0/);
    expect(sqlOf('idx_sales_source')).toContain('(source_key, active)');
    expect(sqlOf('sales_price_points')).toMatch(/WITHOUT ROWID/);
    await db.destroy();
  });

  it('serves the active sales page from the partial index without a temp b-tree', async () => {
    const { sqlite, db } = await latest();
    const plan = (
      sqlite
        .prepare(
          'EXPLAIN QUERY PLAN SELECT sale_id FROM sales_items WHERE active = 1 ORDER BY first_seen_at DESC, sale_id DESC LIMIT 100',
        )
        .all() as { detail: string }[]
    )
      .map((r) => r.detail)
      .join('\n');
    expect(plan).toMatch(/USING (COVERING )?INDEX idx_sales_active_first_seen/);
    expect(plan).not.toContain('USE TEMP B-TREE');
    await db.destroy();
  });

  it('cascades user deletes to sessions and sales item deletes to price points', async () => {
    const { sqlite, db } = await latest();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO sessions (sid, user_id, expires_at, created_at) VALUES ('s1', 9, 2000000000, 1700000000);
      INSERT INTO sales_items (sale_id, source_key, seller, name, link, new_price, first_seen_at, last_seen_at, scraped_at)
        VALUES ('i1', 'k', 'seller', 'n', 'https://x.test', 5, 1, 1, 1);
      INSERT INTO sales_price_points (sale_id, observed_at, price) VALUES ('i1', 1, 5), ('i1', 2, 4);
    `);

    sqlite.exec('DELETE FROM users WHERE id = 9');
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });

    sqlite.exec("DELETE FROM sales_items WHERE sale_id = 'i1'");
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM sales_price_points').get()).toEqual({ n: 0 });
    await db.destroy();
  });
});

describe('image data migrations', () => {
  const BACKSLASH = String.fromCharCode(92);

  const atBaseline = async () => {
    const { sqlite, db } = open();
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await migrator.migrateTo('0001_baseline');
    if (error) throw error;
    return { sqlite, db };
  };

  it('purges rows of deleted entities and keeps live ones', async () => {
    const { sqlite, db } = await atBaseline();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO plants (id, name, user_id) VALUES (1, 'live', 9);
      INSERT INTO substrates (id, name, user_id) VALUES (1, 's', 9);
      INSERT INTO images (id, image_url, entity_type, entity_id) VALUES
        (1, '/uploads/plant/live.webp', 'plant', 1),
        (2, '/uploads/plant/gone.webp', 'plant', 2),
        (3, '/uploads/substrate/gone.webp', 'substrate', 7),
        (4, '/uploads/component/gone.webp', 'component', 3),
        (5, '/uploads/substrate/live.webp', 'substrate', 1);
    `);

    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();

    const ids = sqlite.prepare('SELECT id FROM images ORDER BY id').all();
    expect(ids).toEqual([{ id: 1 }, { id: 5 }]);
    await db.destroy();
  });

  it('turns absolute and Windows-style urls into origin-free paths', async () => {
    const { sqlite, db } = await atBaseline();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h');
      INSERT INTO plants (id, name, user_id) VALUES (1, 'p', 9);
    `);
    const insert = sqlite.prepare(
      "INSERT INTO images (image_url, entity_type, entity_id) VALUES (?, 'plant', 1)",
    );
    insert.run('https://api.example.com/uploads/plant/a.webp');
    insert.run(`http://localhost:5000/uploads${BACKSLASH}plant${BACKSLASH}b.webp`);
    insert.run('/uploads/plant/c.webp');
    insert.run('https://cdn.example.com/elsewhere/d.webp');

    const migrator = new Migrator({ db, provider: migrationProvider });
    await migrator.migrateToLatest();

    const urls = sqlite.prepare('SELECT image_url FROM images ORDER BY id').all();
    expect(urls).toEqual([
      { image_url: '/uploads/plant/a.webp' },
      { image_url: '/uploads/plant/b.webp' },
      { image_url: '/uploads/plant/c.webp' },
      { image_url: 'https://cdn.example.com/elsewhere/d.webp' },
    ]);
    await db.destroy();
  });
});

describe('substrate copy on use migration', () => {
  const atPrevious = async () => {
    const { sqlite, db } = open();
    sqlite.pragma('foreign_keys = ON');
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await migrator.migrateTo('0010_watering_history_id_index');
    if (error) throw error;
    return { sqlite, db, migrator };
  };

  it('gives each plant owner one private copy of a foreign substrate and repoints the plants', async () => {
    const { sqlite, db, migrator } = await atPrevious();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (1, 'a', 'h'), (2, 'b', 'h'), (3, 'c', 'h');
      INSERT INTO fineness_levels (id, name) VALUES (50, 'x');
      INSERT INTO components (id, name, fineness_id) VALUES (1, 'Bark', 50), (2, 'Perlite', 50);
      INSERT INTO substrates (id, name, user_id, is_public) VALUES (10, 'Shared', 1, 1), (11, 'Own', 2, 0);
      INSERT INTO substrate_components (substrate_id, component_id, parts) VALUES (10, 1, 2), (10, 2, 1.5), (11, 1, 1);
      INSERT INTO plants (id, name, user_id, substrate_id) VALUES
        (1, 'p1', 2, 10), (2, 'p2', 2, 10), (3, 'p3', 3, 10),
        (4, 'p4', 1, 10), (5, 'p5', 2, 11), (6, 'p6', 2, NULL);
    `);

    const { error } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();

    const copies = sqlite
      .prepare(
        'SELECT id, name, user_id, is_public, source_substrate_id FROM substrates WHERE source_substrate_id IS NOT NULL ORDER BY user_id',
      )
      .all() as {
      id: number;
      name: string;
      user_id: number;
      is_public: number;
      source_substrate_id: number;
    }[];
    expect(copies).toHaveLength(2);
    expect(copies.map((c) => [c.name, c.user_id, c.is_public, c.source_substrate_id])).toEqual([
      ['Shared', 2, 0, 10],
      ['Shared', 3, 0, 10],
    ]);
    const plants = sqlite.prepare('SELECT id, substrate_id FROM plants ORDER BY id').all();
    expect(plants).toEqual([
      { id: 1, substrate_id: copies[0].id },
      { id: 2, substrate_id: copies[0].id },
      { id: 3, substrate_id: copies[1].id },
      { id: 4, substrate_id: 10 },
      { id: 5, substrate_id: 11 },
      { id: 6, substrate_id: null },
    ]);
    const mix = sqlite
      .prepare(
        'SELECT component_id, parts FROM substrate_components WHERE substrate_id = ? ORDER BY component_id',
      )
      .all(copies[1].id);
    expect(mix).toEqual([
      { component_id: 1, parts: 2 },
      { component_id: 2, parts: 1.5 },
    ]);
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM substrates').get()).toEqual({ n: 4 });
    await db.destroy();
  });

  it('sets the source to null when the original is deleted and indexes the lookup', async () => {
    const { sqlite, db, migrator } = await atPrevious();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (1, 'a', 'h'), (2, 'b', 'h');
      INSERT INTO substrates (id, name, user_id, is_public) VALUES (10, 'Shared', 1, 1);
      INSERT INTO plants (id, name, user_id, substrate_id) VALUES (1, 'p1', 2, 10);
    `);
    await migrator.migrateToLatest();

    sqlite.exec('DELETE FROM substrates WHERE id = 10');
    const plant = sqlite.prepare('SELECT substrate_id FROM plants WHERE id = 1').get() as {
      substrate_id: number | null;
    };
    expect(plant.substrate_id).not.toBeNull();
    expect(
      sqlite
        .prepare('SELECT source_substrate_id FROM substrates WHERE id = ?')
        .get(plant.substrate_id),
    ).toEqual({ source_substrate_id: null });
    const index = sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_substrates_user_source'",
      )
      .get();
    expect(index).toEqual({ name: 'idx_substrates_user_source' });
    await db.destroy();
  });

  it('changes nothing on a database without cross-owner references', async () => {
    const { sqlite, db, migrator } = await atPrevious();
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (1, 'a', 'h');
      INSERT INTO substrates (id, name, user_id) VALUES (10, 'Mine', 1);
      INSERT INTO plants (id, name, user_id, substrate_id) VALUES (1, 'p1', 1, 10);
    `);
    await migrator.migrateToLatest();
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM substrates').get()).toEqual({ n: 1 });
    expect(sqlite.prepare('SELECT substrate_id FROM plants WHERE id = 1').get()).toEqual({
      substrate_id: 10,
    });
    await db.destroy();
  });
});

describe('image url index migration', () => {
  it('adds an index on images(image_url) that the upload lookup uses', async () => {
    const { sqlite, db } = open();
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await migrator.migrateToLatest();
    expect(error).toBeUndefined();

    const indexes = sqlite.prepare("PRAGMA index_list('images')").all() as { name: string }[];
    expect(indexes.map((index) => index.name)).toContain('idx_images_url');
    const plan = sqlite
      .prepare(
        "EXPLAIN QUERY PLAN SELECT entity_type FROM images WHERE image_url = '/uploads/plant/a.webp'",
      )
      .all() as { detail: string }[];
    expect(plan.map((row) => row.detail).join(' ')).toContain('idx_images_url');
    await db.destroy();
  });
});

describe('down migrations', () => {
  const describeSchema = (sqlite: BetterSqlite3.Database) =>
    (
      sqlite
        .prepare(
          "SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'kysely%' AND name NOT LIKE 'sqlite%' ORDER BY type, name",
        )
        .all() as { type: string; name: string }[]
    ).map((entry) => ({
      ...entry,
      columns: sqlite.pragma(`table_info('${entry.name}')`),
      foreignKeys: sqlite.pragma(`foreign_key_list('${entry.name}')`),
      keys: sqlite.pragma(`index_xinfo('${entry.name}')`),
    }));

  const migrate = async (db: Kysely<Database>, target?: string) => {
    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await (target ? migrator.migrateTo(target) : migrator.migrateToLatest());
    expect(error).toBeUndefined();
  };

  const migrateDownOnce = async (db: Kysely<Database>) => {
    const { error } = await new Migrator({ db, provider: migrationProvider }).migrateDown();
    expect(error).toBeUndefined();
  };

  const seed = (sqlite: BetterSqlite3.Database) =>
    sqlite.exec(`
      INSERT INTO users (id, username, password) VALUES (9, 'u', 'h'), (10, 'v', 'h');
      INSERT INTO species (id, name) VALUES (1, 'Kind');
      INSERT INTO components (id, name, fineness_id) VALUES (1, 'Bark', 1);
      INSERT INTO substrates (id, name, user_id, is_public) VALUES (10, 'Shared', 9, 1);
      INSERT INTO substrates (id, name, user_id, source_substrate_id) VALUES (11, 'Shared', 10, 10);
      INSERT INTO substrate_components (substrate_id, component_id, parts) VALUES (10, 1, 1);
      INSERT INTO plants (id, name, user_id, species_id, substrate_id) VALUES (1, 'p', 10, 1, 11);
      INSERT INTO images (id, image_url, entity_type, entity_id) VALUES (1, '/uploads/plant/a.webp', 'plant', 1);
      INSERT INTO watering_records (plant_id, fertilizer_type_id) VALUES (1, 1);
      INSERT INTO sessions (sid, user_id, expires_at, created_at) VALUES ('s', 9, 2, 1);
      INSERT INTO sales_items (sale_id, source_key, seller, name, link, new_price, first_seen_at, last_seen_at, scraped_at)
        VALUES ('i', 'k', 's', 'n', 'https://x.test', 5, 1, 1, 1);
      INSERT INTO sales_price_points (sale_id, observed_at, price) VALUES ('i', 1, 5);
    `);

  it('returns each step to the schema of the migration before it', async () => {
    const names = Object.keys(await migrationProvider.getMigrations()).sort();
    const { sqlite, db } = open();
    sqlite.pragma('foreign_keys = ON');
    await migrate(db);
    seed(sqlite);

    for (let i = names.length - 1; i > 0; i--) {
      await migrateDownOnce(db);
      const fresh = open();
      await migrate(fresh.db, names[i - 1]);
      expect(describeSchema(sqlite), `down of ${names[i]}`).toEqual(describeSchema(fresh.sqlite));
      await fresh.db.destroy();
    }
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(sqlite.prepare('SELECT substrate_id FROM plants').all()).toEqual([{ substrate_id: 11 }]);
    await db.destroy();
  });

  it('goes down to zero with data in every table and up again', async () => {
    const { sqlite, db } = open();
    sqlite.pragma('foreign_keys = ON');
    await migrate(db);
    const latest = describeSchema(sqlite);
    seed(sqlite);

    const migrator = new Migrator({ db, provider: migrationProvider });
    const { error } = await migrator.migrateTo(NO_MIGRATIONS);
    expect(error).toBeUndefined();
    expect(describeSchema(sqlite)).toEqual([]);

    await migrate(db);
    expect(describeSchema(sqlite)).toEqual(latest);
    await db.destroy();
  });
});
