import ExifParser from 'exif-parser';
import { toEpochMillis } from '../../../core/utils/time';
import { createModuleLogger } from '../../../core/logging';

const log = createModuleLogger('LocalImageStorage');

/** EXIF dates before this year are treated as camera-clock garbage. */
const MIN_PLAUSIBLE_EXIF_YEAR = 1990;
/** Tolerated clock skew for "date in the future" EXIF values. */
const FUTURE_SKEW_TOLERANCE_MS = 60_000;

const parseExifDate = (value: unknown): Date | null => {
  if (!value) return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number') {
    const ms = toEpochMillis(value);
    if (ms === null) return null;
    date = new Date(ms);
  } else if (typeof value === 'string') {
    // EXIF uses "YYYY:MM:DD hh:mm:ss": colons in the date part must
    // become dashes before Date can parse it.
    date = new Date(value.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3'));
  } else {
    return null;
  }
  if (isNaN(date.getTime())) return null;
  if (
    date.getFullYear() < MIN_PLAUSIBLE_EXIF_YEAR ||
    date.getTime() > Date.now() + FUTURE_SKEW_TOLERANCE_MS
  ) {
    return null;
  }
  return date;
};

export const extractImageDate = (buffer: Buffer): Date => {
  try {
    const result = ExifParser.create(buffer).parse();
    const tags = result?.tags ?? {};
    for (const key of ['DateTimeOriginal', 'CreateDate', 'ModifyDate', 'GPSDateStamp']) {
      const parsed = parseExifDate(tags[key as keyof typeof tags]);
      if (parsed) return parsed;
    }
  } catch (err) {
    log.warn('EXIF extraction failed', { reason: (err as Error).message });
  }
  return new Date();
};
