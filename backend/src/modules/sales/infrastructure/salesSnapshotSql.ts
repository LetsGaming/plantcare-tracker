import { sql, type Transaction } from 'kysely';
import type { Database } from '../../../core/database/schema';

/** `WHERE true` keeps SQLite from parsing ON CONFLICT as a join constraint of the SELECT. */
export const upsertItems = async (
  trx: Transaction<Database>,
  sourceKey: string,
  rows: string,
  runAt: number,
): Promise<void> => {
  await sql`
    INSERT INTO sales_items (sale_id, source_key, seller, name, link, image_url, old_price,
      new_price, discount_pct, first_seen_at, last_seen_at, scraped_at, active)
    SELECT j.value ->> '$.sale_id', ${sourceKey}, j.value ->> '$.seller', j.value ->> '$.name',
      j.value ->> '$.link', j.value ->> '$.image_url', j.value ->> '$.old_price',
      j.value ->> '$.new_price', j.value ->> '$.discount_pct', ${runAt}, ${runAt},
      j.value ->> '$.scraped_at', 1
    FROM json_each(${rows}) AS j
    WHERE true
    ON CONFLICT (sale_id) DO UPDATE SET
      source_key = excluded.source_key,
      seller = excluded.seller,
      name = excluded.name,
      link = excluded.link,
      image_url = excluded.image_url,
      old_price = excluded.old_price,
      new_price = excluded.new_price,
      discount_pct = excluded.discount_pct,
      last_seen_at = excluded.last_seen_at,
      scraped_at = excluded.scraped_at,
      active = 1`.execute(trx);
};

/** Adds a point for every sale whose price differs from its latest point; returns how many. */
export const recordPrices = async (
  trx: Transaction<Database>,
  rows: string,
  observedAt: number,
): Promise<number> => {
  const inserted = await sql`
    INSERT OR IGNORE INTO sales_price_points (sale_id, observed_at, price)
    SELECT j.value ->> '$.sale_id', ${observedAt}, j.value ->> '$.new_price'
    FROM json_each(${rows}) AS j
    WHERE (j.value ->> '$.new_price') IS NOT (
      SELECT p.price FROM sales_price_points AS p
      WHERE p.sale_id = j.value ->> '$.sale_id'
      ORDER BY p.observed_at DESC
      LIMIT 1
    )`.execute(trx);
  return Number(inserted.numAffectedRows ?? 0);
};

export const trimPrices = async (
  trx: Transaction<Database>,
  ids: string,
  maxPoints: number,
): Promise<void> => {
  await sql`
    DELETE FROM sales_price_points
    WHERE (sale_id, observed_at) IN (
      SELECT sale_id, observed_at FROM (
        SELECT p.sale_id, p.observed_at,
          row_number() OVER (PARTITION BY p.sale_id ORDER BY p.observed_at DESC) AS newest_rank
        FROM sales_price_points AS p
        WHERE p.sale_id IN (SELECT value FROM json_each(${ids}))
      )
      WHERE newest_rank > ${maxPoints}
    )`.execute(trx);
};
