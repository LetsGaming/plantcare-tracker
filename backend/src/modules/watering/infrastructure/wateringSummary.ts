import { sql, type Kysely, type RawBuilder, type Transaction } from 'kysely';
import { getKysely } from '../../../core/database/db';
import type { Database } from '../../../core/database/schema';
import {
  TZ_OFFSET_MAX,
  TZ_OFFSET_MIN,
  toWateringSummary,
  type WateringAggregates,
  type WateringSummary,
} from '../domain/wateringSummary';
import type { TimeZoneRef } from '../../../core/utils/timeZone';

/** A NaN or fractional offset makes SQLite's date() return NULL and silently drops the average. */
const assertTzMinutes = (tzMinutes: number): void => {
  if (!Number.isInteger(tzMinutes) || tzMinutes < TZ_OFFSET_MIN || tzMinutes > TZ_OFFSET_MAX) {
    throw new Error(
      `tz minutes must be an integer between ${TZ_OFFSET_MIN} and ${TZ_OFFSET_MAX}, got ${tzMinutes}`,
    );
  }
};

export const tzModifier = (tzMinutes: number): string => {
  assertTzMinutes(tzMinutes);
  return `${tzMinutes < 0 ? '-' : '+'}${Math.abs(tzMinutes)} minutes`;
};

export interface SummaryColumns {
  last_watered_sec: RawBuilder<number | null>;
  last_fertilized_sec: RawBuilder<number | null>;
  first_watered_sec: RawBuilder<number | null>;
  distinct_local_days: RawBuilder<number>;
}

/** Each subquery is served by idx_watering_history without a full scan of the history. */
export const summaryColumns = (plantIdRef: string, tz: TimeZoneRef): SummaryColumns => {
  if (typeof tz === 'number') assertTzMinutes(tz);
  const plantId = sql.ref(plantIdRef);
  // A named zone has no single offset, so SQLite's date() cannot be used for it.
  const localDay =
    typeof tz === 'number'
      ? sql`date(wh.date, 'unixepoch', ${tzModifier(tz)})`
      : sql`local_day(wh.date, ${tz})`;
  return {
    last_watered_sec: sql<
      number | null
    >`(SELECT MAX(wh.date) FROM watering_records wh WHERE wh.plant_id = ${plantId})`,
    last_fertilized_sec: sql<
      number | null
    >`(SELECT MAX(wh.date) FROM watering_records wh WHERE wh.plant_id = ${plantId} AND wh.used_fertilizer = 1)`,
    first_watered_sec: sql<
      number | null
    >`(SELECT MIN(wh.date) FROM watering_records wh WHERE wh.plant_id = ${plantId})`,
    distinct_local_days: sql<number>`(SELECT COUNT(DISTINCT ${localDay}) FROM watering_records wh WHERE wh.plant_id = ${plantId})`,
  };
};

export interface SummaryRow {
  last_watered_sec: number | null;
  last_fertilized_sec: number | null;
  first_watered_sec: number | null;
  distinct_local_days: number;
}

export const summaryFromRow = (row: SummaryRow, tz: TimeZoneRef): WateringSummary => {
  const aggregates: WateringAggregates = {
    lastWateredSec: row.last_watered_sec,
    lastFertilizedSec: row.last_fertilized_sec,
    firstWateredSec: row.first_watered_sec,
    distinctLocalDays: row.distinct_local_days,
  };
  return toWateringSummary(aggregates, tz);
};

/** Inside a transaction, pass it as `db`: it holds the only connection, so getKysely() would deadlock. */
export const loadSummaries = async (
  plantIds: readonly number[],
  tz: TimeZoneRef,
  db: Kysely<Database> | Transaction<Database> = getKysely(),
): Promise<Map<number, WateringSummary>> => {
  if (typeof tz === 'number') assertTzMinutes(tz);
  const result = new Map<number, WateringSummary>();
  if (plantIds.length === 0) return result;
  const cols = summaryColumns('p.id', tz);
  const rows = await db
    .selectFrom('plants as p')
    .select([
      'p.id as plant_id',
      cols.last_watered_sec.as('last_watered_sec'),
      cols.last_fertilized_sec.as('last_fertilized_sec'),
      cols.first_watered_sec.as('first_watered_sec'),
      cols.distinct_local_days.as('distinct_local_days'),
    ])
    .where('p.id', 'in', [...plantIds])
    .execute();
  for (const row of rows) result.set(row.plant_id, summaryFromRow(row, tz));
  return result;
};
