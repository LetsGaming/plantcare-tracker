import { describe, it, expect, vi } from 'vitest';

import { isLogToStdoutEnv, loadConfig } from '../../../src/core/config/env';

const base = { JWT_SECRET: 's', JWT_REFRESH_SECRET: 'r' };
const load = (extra: Record<string, string> = {}) => loadConfig({ ...base, ...extra });

describe('loadConfig defaults', () => {
  it('uses the documented defaults when nothing is set', () => {
    const config = load();
    expect(config.trustProxyHops).toBe(1);
    expect(config.sales).toEqual({
      refreshEnabled: true,
      refreshIntervalMin: 120,
      refreshWarmDelayMs: 5000,
      retentionDays: 30,
      pricePointsMax: 30,
    });
    expect(config.imageBackfillOnStart).toBe(false);
    expect(config.uploadMaxPixels).toBe(40_000_000);
  });

  it('keeps the low-memory mode off unless it is set', () => {
    const config = load({ RECOGNITION_MODEL_PATH: './model.onnx' });
    expect(config.lowMemory).toBe(false);
    expect(config.recognitionModelPath).toBe('./model.onnx');
  });

  it('turns plant recognition off in low-memory mode', () => {
    const config = load({ LOW_MEMORY: 'true', RECOGNITION_MODEL_PATH: './model.onnx' });
    expect(config.lowMemory).toBe(true);
    expect(config.recognitionModelPath).toBeNull();
  });

  it('treats blank values as unset', () => {
    expect(load({ SALES_RETENTION_DAYS: '  ' }).sales.retentionDays).toBe(30);
  });
});

describe('environment mode', () => {
  it('treats an unset NODE_ENV like production for development-only behavior', () => {
    expect(load().isDevelopment).toBe(false);
    expect(load({ NODE_ENV: 'test' }).isDevelopment).toBe(false);
  });

  it('enables development behavior only for NODE_ENV=development', () => {
    expect(load({ NODE_ENV: 'development' }).isDevelopment).toBe(true);
  });
});

describe('production secrets', () => {
  const long = 'a'.repeat(32);
  const other = 'b'.repeat(32);
  const prod = (extra: Record<string, string> = {}) =>
    loadConfig({ NODE_ENV: 'production', JWT_SECRET: long, JWT_REFRESH_SECRET: other, ...extra });

  it('accepts two distinct secrets of 32 characters', () => {
    expect(prod().isProduction).toBe(true);
  });

  it('rejects a secret shorter than 32 characters and names the variable', () => {
    expect(() => prod({ JWT_SECRET: 'short' })).toThrow(/JWT_SECRET must be at least 32/);
    expect(() => prod({ JWT_REFRESH_SECRET: 'short' })).toThrow(
      /JWT_REFRESH_SECRET must be at least 32/,
    );
  });

  it('rejects equal secrets', () => {
    expect(() => prod({ JWT_REFRESH_SECRET: long })).toThrow(/must differ/);
  });

  it('does not enforce secret strength outside production', () => {
    expect(() => load({ NODE_ENV: 'development' })).not.toThrow();
  });
});

describe('token lifetimes', () => {
  it('defaults to 15 minutes and 7 days', () => {
    const { jwt } = load();
    expect(jwt.expiration).toBe('15m');
    expect(jwt.refreshExpiration).toBe('7d');
    expect(jwt.refreshTtlMs).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it.each([
    ['30m', 30 * 60_000],
    ['12h', 12 * 3_600_000],
    ['2 d', 2 * 86_400_000],
    ['90s', 90_000],
    ['500', 500],
  ])('parses the refresh lifetime "%s"', (value, ms) => {
    expect(load({ JWT_REFRESH_EXPIRATION: value }).jwt.refreshTtlMs).toBe(ms);
  });

  it.each(['abc', '0', '-5m', '1.5h', '7 days', '5x'])('rejects the bad duration "%s"', (value) => {
    expect(() => load({ JWT_REFRESH_EXPIRATION: value })).toThrow(/JWT_REFRESH_EXPIRATION/);
    expect(() => load({ JWT_EXPIRATION: value })).toThrow(/JWT_EXPIRATION/);
  });
});

describe('integer parsing', () => {
  it('accepts plain decimal integers at the bounds', () => {
    expect(load({ TRUST_PROXY_HOPS: '0' }).trustProxyHops).toBe(0);
    expect(load({ TRUST_PROXY_HOPS: '10' }).trustProxyHops).toBe(10);
    expect(load({ SALES_REFRESH_INTERVAL_MIN: ' 10080 ' }).sales.refreshIntervalMin).toBe(10_080);
    expect(load({ SALES_REFRESH_WARM_DELAY_MS: '600000' }).sales.refreshWarmDelayMs).toBe(600_000);
    expect(load({ SALES_RETENTION_DAYS: '3650' }).sales.retentionDays).toBe(3650);
    expect(load({ SALES_PRICE_POINTS_MAX: '1000' }).sales.pricePointsMax).toBe(1000);
    expect(load({ UPLOAD_MAX_PIXELS: '400000000' }).uploadMaxPixels).toBe(400_000_000);
  });

  it.each(['abc', '1e3', '0x10', '0b1', '0o7', '-1', '+1', '1.5', '1_000', 'Infinity'])(
    'rejects the non-decimal form "%s"',
    (value) => {
      expect(() => load({ SALES_REFRESH_INTERVAL_MIN: value })).toThrow(
        /SALES_REFRESH_INTERVAL_MIN must be a plain integer/,
      );
    },
  );

  it('rejects values below the minimum', () => {
    expect(() => load({ SALES_REFRESH_INTERVAL_MIN: '0' })).toThrow(/between 1 and 10080/);
    expect(() => load({ SALES_RETENTION_DAYS: '0' })).toThrow(/SALES_RETENTION_DAYS/);
    expect(() => load({ SALES_PRICE_POINTS_MAX: '0' })).toThrow(/SALES_PRICE_POINTS_MAX/);
    expect(() => load({ UPLOAD_MAX_PIXELS: '0' })).toThrow(/UPLOAD_MAX_PIXELS/);
  });

  it('rejects values above the maximum so no timer can overflow', () => {
    expect(() => load({ TRUST_PROXY_HOPS: '11' })).toThrow(/TRUST_PROXY_HOPS.*between 0 and 10/);
    expect(() => load({ SALES_REFRESH_INTERVAL_MIN: '10081' })).toThrow(
      /SALES_REFRESH_INTERVAL_MIN/,
    );
    expect(() => load({ SALES_REFRESH_INTERVAL_MIN: '99999999999' })).toThrow(
      /SALES_REFRESH_INTERVAL_MIN/,
    );
    expect(() => load({ SALES_REFRESH_WARM_DELAY_MS: '600001' })).toThrow(
      /SALES_REFRESH_WARM_DELAY_MS/,
    );
    expect(() => load({ SALES_RETENTION_DAYS: '3651' })).toThrow(/SALES_RETENTION_DAYS/);
    expect(() => load({ SALES_PRICE_POINTS_MAX: '1001' })).toThrow(/SALES_PRICE_POINTS_MAX/);
    expect(() => load({ UPLOAD_MAX_PIXELS: '400000001' })).toThrow(/UPLOAD_MAX_PIXELS/);
  });
});

describe('boolean parsing', () => {
  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    [' True ', true],
    ['false', false],
    ['False', false],
    ['0', false],
  ])('accepts "%s"', (value, expected) => {
    expect(load({ SALES_REFRESH_ENABLED: value }).sales.refreshEnabled).toBe(expected);
    expect(load({ IMAGE_BACKFILL_ON_START: value }).imageBackfillOnStart).toBe(expected);
  });

  it.each(['yes', 'no', 'on', '2', 'tru', 'enabled'])('rejects "%s"', (value) => {
    expect(() => load({ SALES_REFRESH_ENABLED: value })).toThrow(
      /SALES_REFRESH_ENABLED must be true, false, 1 or 0/,
    );
    expect(() => load({ IMAGE_BACKFILL_ON_START: value })).toThrow(/IMAGE_BACKFILL_ON_START/);
  });
});

describe('PORT and LOG_TO_STDOUT', () => {
  it.each(['abc', '0', '70000', '-1'])('rejects PORT "%s"', (value) => {
    expect(() => load({ PORT: value })).toThrow(/PORT must be a plain integer/);
  });

  it('reads PORT and defaults to 5000', () => {
    expect(load().port).toBe(5000);
    expect(load({ PORT: '8080' }).port).toBe(8080);
  });

  it('falls back to false with a warning for an invalid LOG_TO_STDOUT in the logger check', () => {
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    expect(isLogToStdoutEnv({ LOG_TO_STDOUT: 'maybe' })).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('LOG_TO_STDOUT'));
    warn.mockRestore();
  });
});
