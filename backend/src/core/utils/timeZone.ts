const SECONDS_PER_DAY = 86400;
const SECONDS_PER_MINUTE = 60;
const MAX_ZONE_NAME_LENGTH = 64;
const MAX_CACHED_OFFSETS = 20_000;
/** Newer runtimes also accept "+01:00", which is an offset and not a zone name. */
const ZONE_NAME = /^[A-Za-z]/;

const formatters = new Map<string, Intl.DateTimeFormat>();
const wholeDayOffsets = new Map<string, number>();

/** The canonical IANA name, or null when the value is no known zone. */
export const resolveTimeZone = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || raw.length > MAX_ZONE_NAME_LENGTH || !ZONE_NAME.test(raw)) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: raw }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

const formatterFor = (zone: string): Intl.DateTimeFormat => {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  return formatter;
};

const computeOffset = (epochSec: number, zone: string): number => {
  const whole = Math.floor(epochSec);
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {};
  for (const { type, value } of formatterFor(zone).formatToParts(whole * 1000)) {
    parts[type] = Number(value);
  }
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second) / 1000 - whole;
};

/** Seconds east of UTC at that moment. Formatting is slow, so days without a change are cached. */
export const zoneOffsetSeconds = (epochSec: number, zone: string): number => {
  const dayStart = Math.floor(epochSec / SECONDS_PER_DAY) * SECONDS_PER_DAY;
  const key = `${zone}|${dayStart}`;
  const cached = wholeDayOffsets.get(key);
  if (cached !== undefined) return cached;

  const atStart = computeOffset(dayStart, zone);
  if (atStart !== computeOffset(dayStart + SECONDS_PER_DAY - 1, zone)) {
    return computeOffset(epochSec, zone);
  }
  if (wholeDayOffsets.size >= MAX_CACHED_OFFSETS) wholeDayOffsets.clear();
  wholeDayOffsets.set(key, atStart);
  return atStart;
};

/** A fixed offset in minutes east of UTC, or an IANA zone name whose offset depends on the date. */
export type TimeZoneRef = number | string;

export const localDayNumber = (epochSec: number, tz: TimeZoneRef): number => {
  const offset = typeof tz === 'number' ? tz * SECONDS_PER_MINUTE : zoneOffsetSeconds(epochSec, tz);
  return Math.floor((epochSec + offset) / SECONDS_PER_DAY);
};
