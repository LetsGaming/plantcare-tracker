import { getKysely } from '../database/db';
import type { SourceHealth, SourceHealthRepository, SourceIssue } from './SourceHealth';

type StoredHealth = Omit<SourceHealth, 'issues'> & { issues: string };

const parseIssues = (json: string): SourceIssue[] => {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as SourceIssue[]) : [];
  } catch {
    return [];
  }
};

const fromRow = (row: StoredHealth): SourceHealth => ({ ...row, issues: parseIssues(row.issues) });

export class SQLiteSourceHealthRepository implements SourceHealthRepository {
  async findAll(): Promise<SourceHealth[]> {
    const rows = await getKysely()
      .selectFrom('scrape_source_health')
      .selectAll()
      .orderBy('source_key')
      .execute();
    return rows.map(fromRow);
  }

  async findByKey(key: string): Promise<SourceHealth | null> {
    const row = await getKysely()
      .selectFrom('scrape_source_health')
      .selectAll()
      .where('source_key', '=', key)
      .executeTakeFirst();
    return row ? fromRow(row) : null;
  }

  async upsert(row: SourceHealth): Promise<void> {
    const stored: StoredHealth = { ...row, issues: JSON.stringify(row.issues) };
    await getKysely()
      .insertInto('scrape_source_health')
      .values(stored)
      .onConflict((oc) => oc.column('source_key').doUpdateSet(stored))
      .execute();
  }
}
