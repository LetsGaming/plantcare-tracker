/**
 * Trigram indexes over the searched names, kept current by triggers. A table rebuild drops its
 * triggers, so a later migration that rebuilds one of these tables must create them again.
 */

import { sql, type Kysely } from 'kysely';

const TABLES = ['plants', 'species', 'substrates', 'components'];

const indexStatements = (table: string): string[] => {
  const index = `${table}_fts`;
  const add = `INSERT INTO ${index} (rowid, name) VALUES (new.id, new.name);`;
  const remove = `INSERT INTO ${index} (${index}, rowid, name) VALUES ('delete', old.id, old.name);`;
  return [
    `CREATE VIRTUAL TABLE ${index} USING fts5(name, content='${table}', content_rowid='id', tokenize='trigram')`,
    `CREATE TRIGGER ${index}_insert AFTER INSERT ON ${table} BEGIN ${add} END`,
    `CREATE TRIGGER ${index}_delete AFTER DELETE ON ${table} BEGIN ${remove} END`,
    `CREATE TRIGGER ${index}_update AFTER UPDATE OF id, name ON ${table} BEGIN ${remove} ${add} END`,
    `INSERT INTO ${index} (${index}) VALUES ('rebuild')`,
  ];
};

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    for (const statement of TABLES.flatMap(indexStatements)) {
      await sql.raw(statement).execute(trx);
    }
    await sql
      .raw('CREATE INDEX idx_plants_species ON plants(species_id) WHERE species_id IS NOT NULL')
      .execute(trx);
  });
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
  await db.transaction().execute(async (trx) => {
    for (const table of TABLES) {
      for (const event of ['insert', 'delete', 'update']) {
        await sql.raw(`DROP TRIGGER ${table}_fts_${event}`).execute(trx);
      }
      await sql.raw(`DROP TABLE ${table}_fts`).execute(trx);
    }
    await sql.raw('DROP INDEX idx_plants_species').execute(trx);
  });
};
