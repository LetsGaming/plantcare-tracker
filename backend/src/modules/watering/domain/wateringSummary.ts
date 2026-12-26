import { ValidationError } from '../../../core/errors';
import { localDayNumber, resolveTimeZone, type TimeZoneRef } from '../../../core/utils/timeZone';

export interface WateringSummary {
  last_watered_at: number | null;
  last_fertilized_at: number | null;
  /** Mean gap in local calendar days between watering days; null with fewer than two. */
  avg_interval_days: number | null;
}

/** Dates are epoch seconds. */
export interface WateringAggregates {
  lastWateredSec: number | null;
  lastFertilizedSec: number | null;
  firstWateredSec: number | null;
  distinctLocalDays: number;
}

export const TZ_OFFSET_MIN = -840;
export const TZ_OFFSET_MAX = 840;

/** Minutes east of UTC (the negated Date#getTimezoneOffset). */
export const parseTzOffset = (raw: unknown): number => {
  if (raw === undefined || raw === '') return 0;
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    throw new ValidationError('tz_offset must be an integer.', { tz_offset: 'invalid' });
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < TZ_OFFSET_MIN || value > TZ_OFFSET_MAX) {
    throw new ValidationError(
      `tz_offset must be an integer between ${TZ_OFFSET_MIN} and ${TZ_OFFSET_MAX} minutes.`,
      { tz_offset: 'invalid' },
    );
  }
  return value;
};

/** A known zone name wins over the offset, which is still validated. */
export const parseTimeZone = (rawOffset: unknown, rawName: unknown): TimeZoneRef => {
  const minutes = parseTzOffset(rawOffset);
  return resolveTimeZone(rawName) ?? minutes;
};

const toMillis = (sec: number | null): number | null => (sec === null ? null : sec * 1000);

/** Must match averageIntervalDays in the frontend. */
export const toWateringSummary = (agg: WateringAggregates, tz: TimeZoneRef): WateringSummary => {
  let avg: number | null = null;
  if (agg.distinctLocalDays >= 2 && agg.firstWateredSec !== null && agg.lastWateredSec !== null) {
    const span = localDayNumber(agg.lastWateredSec, tz) - localDayNumber(agg.firstWateredSec, tz);
    avg = span / (agg.distinctLocalDays - 1);
  }
  return {
    last_watered_at: toMillis(agg.lastWateredSec),
    last_fertilized_at: toMillis(agg.lastFertilizedSec),
    avg_interval_days: avg,
  };
};
