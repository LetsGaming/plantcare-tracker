import { relativeTimeFormat } from "./intlCache";
import { calendarDaysBetween, toDayKey } from "./localDate";

export type IntervalUnit = "days" | "weeks" | "months" | "years";

type WateringRecords = readonly { date_millis: number }[];

export const latestWateringMillis = (records: WateringRecords): number | null =>
  records.length === 0 ? null : Math.max(...records.map((record) => record.date_millis));

export const averageIntervalDays = (records: WateringRecords): number | null => {
  const days = [...new Set(records.map((record) => toDayKey(record.date_millis)))].sort();
  if (days.length < 2) return null;
  const millis = days.map((key) => new Date(`${key}T12:00:00`).getTime());
  const total = calendarDaysBetween(millis[0], millis[millis.length - 1]);
  return total / (days.length - 1);
};

export const describeInterval = (avgDays: number): { unit: IntervalUnit; count: number } => {
  if (avgDays < 7) return { unit: "days", count: Math.max(1, Math.round(avgDays)) };
  if (avgDays < 30) return { unit: "weeks", count: Math.max(1, Math.round(avgDays / 7)) };
  if (avgDays < 90) return { unit: "months", count: Math.max(1, Math.round(avgDays / 30)) };
  return { unit: "years", count: Math.max(1, Math.round(avgDays / 365)) };
};

export const relativeDaysText = (daysAgo: number, locale: string): string => {
  const formatter = relativeTimeFormat(locale, { numeric: "auto" });
  if (daysAgo < 14) return formatter.format(-daysAgo, "day");
  if (daysAgo < 60) return formatter.format(-Math.round(daysAgo / 7), "week");
  if (daysAgo < 365) return formatter.format(-Math.round(daysAgo / 30), "month");
  return formatter.format(-Math.round(daysAgo / 365), "year");
};

export const DEFAULT_WATERING_INTERVAL_DAYS = 7;

export type WateringTone = "due" | "overdue" | "ok" | "new";

/** Sits between default-interval overdue plants (rank <= -9) and due plants (rank >= -8). */
export const NEW_PLANT_RANK = -(DEFAULT_WATERING_INTERVAL_DAYS + 1.5);

export interface WateringStatus {
  daysSince: number | null;
  intervalDays: number;
  tone: WateringTone;
  rank: number;
}

const isRecordList = (
  source: WateringRecords | WateringSummary | null | undefined,
): source is WateringRecords => Array.isArray(source);

const statusFrom = (
  latest: number | null,
  average: number | null,
  nowMillis: number,
): WateringStatus => {
  const intervalDays = average ?? DEFAULT_WATERING_INTERVAL_DAYS;
  if (latest === null) return { daysSince: null, intervalDays, tone: "new", rank: NEW_PLANT_RANK };

  const daysSince = Math.max(0, calendarDaysBetween(latest, nowMillis));
  const isDue = average === null ? daysSince > intervalDays : daysSince >= intervalDays;
  if (!isDue) return { daysSince, intervalDays, tone: "ok", rank: 0 };

  const lateBy = daysSince - intervalDays;
  return {
    daysSince,
    intervalDays,
    tone: lateBy > intervalDays ? "overdue" : "due",
    rank: -(lateBy + 1),
  };
};

/**
 * The server computes `avgIntervalDays` with one UTC offset and the records path uses each record's
 * own, so the two can differ by a day around a DST change.
 */
export function wateringStatus(
  source: WateringSummary | null | undefined,
  nowMillis?: number,
): WateringStatus;
export function wateringStatus(records: WateringRecords, nowMillis?: number): WateringStatus;
export function wateringStatus(
  source: WateringRecords | WateringSummary | null | undefined,
  nowMillis: number = Date.now(),
): WateringStatus {
  if (isRecordList(source)) {
    return statusFrom(latestWateringMillis(source), averageIntervalDays(source), nowMillis);
  }
  return statusFrom(source?.lastWateredAt ?? null, source?.avgIntervalDays ?? null, nowMillis);
}
