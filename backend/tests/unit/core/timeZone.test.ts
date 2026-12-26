import { describe, it, expect } from 'vitest';
import { resolveTimeZone, zoneOffsetSeconds } from '../../../src/core/utils/timeZone';

const at = (iso: string) => Date.parse(iso) / 1000;

describe('resolveTimeZone', () => {
  it('answers the canonical name of a known zone', () => {
    expect(resolveTimeZone('europe/berlin')).toBe('Europe/Berlin');
  });

  it.each(['Mars/Olympus', '+01:00', '', ' ', 'x'.repeat(65), 5, null, undefined, ['UTC']])(
    'rejects %j',
    (raw) => {
      expect(resolveTimeZone(raw)).toBeNull();
    },
  );
});

describe('zoneOffsetSeconds', () => {
  it('follows summer time, also on the day of the change', () => {
    const offset = (iso: string) => zoneOffsetSeconds(at(iso), 'Europe/Berlin');
    expect(offset('2026-01-15T12:00:00Z')).toBe(3600);
    expect(offset('2026-03-29T00:59:59Z')).toBe(3600);
    expect(offset('2026-03-29T01:00:00Z')).toBe(7200);
    expect(offset('2026-07-15T12:00:00Z')).toBe(7200);
    expect(offset('2026-10-25T01:00:00Z')).toBe(3600);
  });

  it('handles zones west of UTC and with a quarter hour', () => {
    expect(zoneOffsetSeconds(at('2026-01-15T12:00:00Z'), 'America/New_York')).toBe(-18000);
    expect(zoneOffsetSeconds(at('2026-01-15T12:00:00Z'), 'Asia/Kathmandu')).toBe(20700);
  });
});
