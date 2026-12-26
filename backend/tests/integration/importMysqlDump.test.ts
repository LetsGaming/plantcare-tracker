import { describe, it, expect, afterEach } from 'vitest';
import BetterSqlite3 from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { importMysqlDump, sanitizeDump } from '../../src/tools/importMysqlDump';
import { migrationProvider } from '../../src/core/database/migrations';

const dump = fs.readFileSync(path.join(__dirname, '../fixtures/mysql-dump.sql'), 'utf-8');

let dir: string | null = null;
const targetPath = () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plantcare-import-test-'));
  return path.join(dir, 'imported.db');
};

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = null;
});

const rows = <T>(file: string, sql: string): T[] => {
  const db = new BetterSqlite3(file, { readonly: true });
  try {
    return db.prepare(sql).all() as T[];
  } finally {
    db.close();
  }
};

describe('importMysqlDump', () => {
  it('imports a dump whose roles and guest user collide with the seed rows', async () => {
    const file = targetPath();
    const { foreignKeyViolations } = await importMysqlDump(dump, file);
    expect(foreignKeyViolations).toEqual([]);

    expect(rows(file, 'SELECT id, name FROM roles ORDER BY id')).toEqual([
      { id: 1, name: 'admin' },
      { id: 2, name: 'user' },
      { id: 3, name: 'guest' },
    ]);
    expect(rows(file, 'SELECT id, username, role_id FROM users ORDER BY id')).toEqual([
      { id: 1, username: 'owner', role_id: 1 },
      { id: 2, username: 'guest', role_id: 3 },
    ]);
  });

  it('copies domain data, converting timestamps and folding species case', async () => {
    const file = targetPath();
    await importMysqlDump(dump, file);

    expect(rows(file, 'SELECT name FROM species')).toEqual([{ name: 'Monstera deliciosa' }]);
    expect(rows(file, 'SELECT id, species_id FROM plants ORDER BY id')).toEqual([
      { id: 1, species_id: 1 },
      { id: 2, species_id: 1 },
      { id: 3, species_id: null },
    ]);
    expect(rows(file, 'SELECT created_at FROM users WHERE id = 1')).toEqual([
      { created_at: Date.UTC(2024, 0, 2, 3, 4, 5) / 1000 },
    ]);
    expect(rows(file, 'SELECT name FROM components ORDER BY id')).toEqual([
      { name: 'Perlite' },
      { name: "Owner's mix" },
    ]);
    expect(rows(file, 'SELECT parts FROM substrate_components ORDER BY component_id')).toEqual([
      { parts: 2.5 },
      { parts: 1 },
    ]);
    expect(rows(file, 'SELECT used_fertilizer, fertilizer_type_id FROM watering_records')).toEqual([
      { used_fertilizer: 1, fertilizer_type_id: 2 },
    ]);
  });

  it('keeps string values that look like SQL syntax intact', async () => {
    const file = targetPath();
    await importMysqlDump(dump, file);
    expect(rows(file, 'SELECT id, name FROM fertilizer_types WHERE id > 2 ORDER BY id')).toEqual([
      { id: 3, name: 'dash -- not a comment' },
      { id: 4, name: 'semi;\nnext line' },
      { id: 5, name: 'a `tick` KEY name' },
      { id: 6, name: 'ends with slash\\' },
      { id: 7, name: "it's \\ both\n" },
    ]);
  });

  it('leaves the search index matching the rows, also on a second import', async () => {
    const file = targetPath();
    await importMysqlDump(dump, file);
    await importMysqlDump(dump, file);

    const db = new BetterSqlite3(file);
    for (const table of ['plants', 'species', 'substrates', 'components']) {
      expect(() =>
        db.exec(`INSERT INTO ${table}_fts (${table}_fts, rank) VALUES ('integrity-check', 1)`),
      ).not.toThrow();
    }
    db.close();
  });

  it('maps images to their entities', async () => {
    const file = targetPath();
    await importMysqlDump(dump, file);
    expect(rows(file, 'SELECT id, entity_type, entity_id FROM images ORDER BY id')).toEqual([
      { id: 1, entity_type: 'plant', entity_id: 1 },
      { id: 2, entity_type: 'substrate', entity_id: 1 },
    ]);
  });

  it('records the baseline migration so the app can start on the result', async () => {
    const file = targetPath();
    await importMysqlDump(dump, file);
    expect(rows(file, 'SELECT name FROM kysely_migration')).toEqual(
      Object.keys(await migrationProvider.getMigrations())
        .sort()
        .map((name) => ({ name })),
    );
  });

  it('names the failing statement when the dump cannot be loaded', async () => {
    const file = targetPath();
    await expect(importMysqlDump('CREATE TABLE broken (;\n', file)).rejects.toThrow(
      /statement #1 failed/,
    );
  });
});

describe('sanitizeDump', () => {
  it('leaves literals alone while rewriting the structure around them', () => {
    const out = sanitizeDump(
      [
        'CREATE TABLE `t` (',
        '  `a` int(11) NOT NULL AUTO_INCREMENT,',
        "  `b` varchar(9) DEFAULT 'x -- y',",
        '  KEY `k` (`a`)',
        ') ENGINE=InnoDB;',
        "INSERT INTO `t` VALUES (1,'AUTO_INCREMENT `k` ENGINE=x;');",
        '',
      ].join('\n'),
    );
    expect(out).toContain('a int NOT NULL');
    expect(out).toContain("DEFAULT 'x -- y'");
    expect(out).toContain("'AUTO_INCREMENT `k` ENGINE=x;'");
    expect(out).not.toMatch(/ENGINE=InnoDB|KEY k/);
  });

  it('converts MySQL escapes inside literals', () => {
    expect(sanitizeDump(String.raw`INSERT INTO t VALUES ('it\'s','a\\','x\ny','q''q');`)).toBe(
      String.raw`INSERT INTO t VALUES ('it''s','a\','x` + '\ny' + String.raw`','q''q');`,
    );
  });

  it('does not end a literal at an escaped backslash followed by a quote', () => {
    const out = sanitizeDump(
      String.raw`INSERT INTO t VALUES ('end\\'),('--next');` + '\n-- trailing comment\n',
    );
    expect(out).toContain(String.raw`('end\'),('--next');`);
    expect(out).not.toContain('trailing comment');
  });

  it('keeps numbers, digits inside literals and literal order intact', () => {
    const out = sanitizeDump(
      "INSERT INTO t VALUES (12,'a',345,'0','b1',6.5,NULL,'2');\nINSERT INTO t VALUES (7,'c');\n",
    );
    expect(out).toBe(
      "INSERT INTO t VALUES (12,'a',345,'0','b1',6.5,NULL,'2');\nINSERT INTO t VALUES (7,'c');\n",
    );
  });

  it('drops comments outside literals only', () => {
    const out = sanitizeDump("/*!40101 SET x=1 */;\n-- note\nINSERT INTO t VALUES ('/* keep */');");
    expect(out).toContain("'/* keep */'");
    expect(out).not.toContain('40101');
    expect(out).not.toContain('note');
  });
});
