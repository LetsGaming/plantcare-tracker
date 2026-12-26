import { getKysely } from '../../../core/database/db';
import { LINK_TTL_MS } from '../application/findCareLinks';
import type { FoundLink, LinkStore } from '../domain/links';

export class SQLitePlantLinkRepository implements LinkStore {
  async get(
    speciesKey: string,
    source: string,
    since: number,
  ): Promise<FoundLink | null | undefined> {
    const row = await getKysely()
      .selectFrom('plant_links')
      .select(['url', 'title'])
      .where('species_key', '=', speciesKey)
      .where('source', '=', source)
      .where('fetched_at', '>=', since)
      .executeTakeFirst();
    if (!row) return undefined;
    return row.url === null ? null : { url: row.url, title: row.title ?? row.url };
  }

  async save(
    speciesKey: string,
    source: string,
    link: FoundLink | null,
    at: number,
  ): Promise<void> {
    const values = { url: link?.url ?? null, title: link?.title ?? null, fetched_at: at };
    await getKysely()
      .insertInto('plant_links')
      .values({ species_key: speciesKey, source, ...values })
      .onConflict((conflict) => conflict.columns(['species_key', 'source']).doUpdateSet(values))
      .execute();
    await getKysely()
      .deleteFrom('plant_links')
      .where('fetched_at', '<', at - LINK_TTL_MS)
      .execute();
  }
}
