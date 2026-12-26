/**
 * Plant link search results, a null url meaning "the source has none". The old search health rows
 * of one shop used another key than its sale source.
 */

import { sql, type Kysely } from 'kysely';

export const up = async (db: Kysely<unknown>): Promise<void> => {
  await sql
    .raw(
      `CREATE TABLE plant_links (
        species_key TEXT NOT NULL,
        source TEXT NOT NULL,
        url TEXT,
        title TEXT,
        fetched_at INTEGER NOT NULL,
        PRIMARY KEY (species_key, source)
      ) WITHOUT ROWID`,
    )
    .execute(db);
  await sql
    .raw("DELETE FROM scrape_source_health WHERE source_key = 'search:whiteLeafPlants'")
    .execute(db);
};

export const down = async (db: Kysely<unknown>): Promise<void> => {
  await sql.raw('DROP TABLE plant_links').execute(db);
};
