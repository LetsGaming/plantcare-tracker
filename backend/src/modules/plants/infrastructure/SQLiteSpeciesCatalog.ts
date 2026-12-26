import { sql, type Kysely } from 'kysely';
import { getKysely } from '../../../core/database/db';
import type { Database } from '../../../core/database/schema';
import type { SpeciesCatalog, SpeciesEntry } from '../domain/SpeciesResolver';

export interface SpeciesCache {
  entries: SpeciesEntry[] | null;
  /** SQLite's data_version at the time of the read: it changes when another connection commits. */
  version: number | null;
}

export const createSpeciesCache = (): SpeciesCache => ({ entries: null, version: null });

export class SQLiteSpeciesCatalog implements SpeciesCatalog {
  private hasInserted = false;

  constructor(
    private readonly db: Kysely<Database> = getKysely(),
    private readonly cache: SpeciesCache = createSpeciesCache(),
  ) {}

  async all(): Promise<SpeciesEntry[]> {
    const pragma = await sql<{ data_version: number }>`PRAGMA data_version`.execute(this.db);
    const version = pragma.rows[0].data_version;
    if (this.cache.entries && this.cache.version === version) return this.cache.entries;
    const entries = await this.db
      .selectFrom('species')
      .select(['id', 'name'])
      .orderBy('id')
      .execute();
    // Rows read after an insert of the surrounding transaction can still be rolled back.
    if (!this.hasInserted) Object.assign(this.cache, { entries, version });
    return entries;
  }

  async add(name: string): Promise<number> {
    const result = await this.db.insertInto('species').values({ name }).executeTakeFirstOrThrow();
    this.hasInserted = true;
    this.cache.entries = null;
    return Number(result.insertId);
  }
}
