/**
 * core/config/env.ts
 *
 * The only module that reads process.env. `loadConfig` turns the raw
 * environment into a typed, validated object; `getConfig` memoizes it for
 * the process. Call `getConfig()` once at startup so missing required
 * variables fail the boot with a clear message.
 */

import path from 'path';

export interface JwtSettings {
  secret: string;
  refreshSecret: string;
  expiration: string;
  refreshExpiration: string;
  /** `refreshExpiration` in milliseconds; sessions and the cookie follow it. */
  refreshTtlMs: number;
}

export interface AppConfig {
  isProduction: boolean;
  isDevelopment: boolean;
  port: number;
  allowedOrigins: string[];
  /** Explicit API version path segment; null defers to package.json. */
  apiVersionPath: string | null;
  dbPath: string;
  uploadsDir: string;
  /** Public origin for image URLs; null derives it from each request. */
  publicBaseUrl: string | null;
  jwt: JwtSettings;
  openAiApiKey: string | null;
  recognitionModelPath: string | null;
  /** Run the scraping browser without a window. Always true in production. */
  headlessBrowser: boolean;
  /** Number of reverse proxies in front of the server whose X-Forwarded-For is trusted. */
  trustProxyHops: number;
  sales: SalesSettings;
  /** Generate missing image variants in the background after the server listens. */
  imageBackfillOnStart: boolean;
  /** Decoder pixel limit for uploaded images (width x height). */
  uploadMaxPixels: number;
  /** Log to stdout only, without rotating files in ./logs. */
  logToStdout: boolean;
  /** For hosts with little RAM: no plant recognition model and no sales source that needs a browser. */
  lowMemory: boolean;
}

export interface SalesSettings {
  /** Refresh sale sources on a timer instead of only on demand. */
  refreshEnabled: boolean;
  refreshIntervalMin: number;
  /** Delay after listen before stale sources are refreshed. */
  refreshWarmDelayMs: number;
  /** Days an inactive sale item is kept before it is pruned. */
  retentionDays: number;
  /** Price points kept per sale item. */
  pricePointsMax: number;
}

/** Cheap check that does not require the rest of the configuration to be valid. */
export const isProductionEnv = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.NODE_ENV === 'production';

/** Verbose errors and localhost CORS are opt-in: an unset NODE_ENV behaves like production. */
export const isDevelopmentEnv = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.NODE_ENV === 'development';

const DURATION_UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
  y: 31_557_600_000,
};

/** Parses the short jsonwebtoken duration forms ("15m", "7d"); a bare number is milliseconds. */
const parseDurationMs = (key: string, raw: string): number => {
  const match = /^(\d+)\s*(ms|s|m|h|d|w|y)?$/i.exec(raw.trim());
  const ms = match
    ? Number(match[1]) * DURATION_UNIT_MS[match[2]?.toLowerCase() ?? 'ms']!
    : Number.NaN;
  if (!Number.isSafeInteger(ms) || ms <= 0) {
    throw new Error(
      `Environment variable ${key} must be a positive duration such as "15m" or "7d", got "${raw}".`,
    );
  }
  return ms;
};

const MIN_PRODUCTION_SECRET_LENGTH = 32;

const assertProductionSecrets = (secret: string, refreshSecret: string): void => {
  const short = [
    ['JWT_SECRET', secret],
    ['JWT_REFRESH_SECRET', refreshSecret],
  ]
    .filter(([, value]) => (value as string).length < MIN_PRODUCTION_SECRET_LENGTH)
    .map(([key]) => key);
  if (short.length) {
    throw new Error(
      `${short.join(' and ')} must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`,
    );
  }
  if (secret === refreshSecret) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must differ in production.');
  }
};

const IN_MEMORY_DB = ':memory:';

const resolveDbPath = (configured: string | undefined): string => {
  if (configured === IN_MEMORY_DB) return configured;
  return configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), 'data', 'plantcare.db');
};

const readInt = (
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number => {
  const raw = env[key]?.trim();
  if (!raw) return fallback;
  const value = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(
      `Environment variable ${key} must be a plain integer between ${min} and ${max}, got "${raw}".`,
    );
  }
  return value;
};

const readBool = (env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean => {
  const raw = env[key]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  throw new Error(`Environment variable ${key} must be true, false, 1 or 0, got "${env[key]}".`);
};

/** Cheap check for the logger, which loads before the rest of the configuration is valid. */
export const isLogToStdoutEnv = (env: NodeJS.ProcessEnv = process.env): boolean => {
  try {
    return readBool(env, 'LOG_TO_STDOUT', false);
  } catch (err) {
    process.emitWarning(`${(err as Error).message} Falling back to false.`);
    return false;
  }
};

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): AppConfig => {
  const missing = ['JWT_SECRET', 'JWT_REFRESH_SECRET'].filter((key) => !env[key]);
  if (missing.length) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'The server cannot start without them.',
    );
  }

  const isProduction = isProductionEnv(env);
  if (isProduction) {
    assertProductionSecrets(env.JWT_SECRET as string, env.JWT_REFRESH_SECRET as string);
  }
  const expiration = env.JWT_EXPIRATION?.trim() || '15m';
  const refreshExpiration = env.JWT_REFRESH_EXPIRATION?.trim() || '7d';
  const lowMemory = readBool(env, 'LOW_MEMORY', false);
  parseDurationMs('JWT_EXPIRATION', expiration);
  const refreshTtlMs = parseDurationMs('JWT_REFRESH_EXPIRATION', refreshExpiration);
  return {
    isProduction,
    isDevelopment: isDevelopmentEnv(env),
    port: readInt(env, 'PORT', 5000, 1, 65535),
    allowedOrigins: env.ALLOWED_ORIGINS
      ? env.ALLOWED_ORIGINS.split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      : [],
    apiVersionPath: env.API_VERSION_PATH || null,
    dbPath: resolveDbPath(env.DB_PATH),
    uploadsDir: env.NAS_PATH ? path.resolve(env.NAS_PATH) : path.resolve(process.cwd(), 'uploads'),
    publicBaseUrl: env.PUBLIC_BASE_URL?.replace(/\/+$/, '') || null,
    jwt: {
      secret: env.JWT_SECRET as string,
      refreshSecret: env.JWT_REFRESH_SECRET as string,
      expiration,
      refreshExpiration,
      refreshTtlMs,
    },
    openAiApiKey: env.OPENAI_API_KEY || null,
    recognitionModelPath: lowMemory ? null : env.RECOGNITION_MODEL_PATH || null,
    headlessBrowser: env.headless_browser === 'true' || isProduction,
    trustProxyHops: readInt(env, 'TRUST_PROXY_HOPS', 1, 0, 10),
    sales: {
      refreshEnabled: readBool(env, 'SALES_REFRESH_ENABLED', true),
      refreshIntervalMin: readInt(env, 'SALES_REFRESH_INTERVAL_MIN', 120, 1, 10_080),
      refreshWarmDelayMs: readInt(env, 'SALES_REFRESH_WARM_DELAY_MS', 5000, 0, 600_000),
      retentionDays: readInt(env, 'SALES_RETENTION_DAYS', 30, 1, 3650),
      pricePointsMax: readInt(env, 'SALES_PRICE_POINTS_MAX', 30, 1, 1000),
    },
    imageBackfillOnStart: readBool(env, 'IMAGE_BACKFILL_ON_START', false),
    uploadMaxPixels: readInt(env, 'UPLOAD_MAX_PIXELS', 40_000_000, 1, 400_000_000),
    logToStdout: readBool(env, 'LOG_TO_STDOUT', false),
    lowMemory,
  };
};

let cached: AppConfig | null = null;

export const getConfig = (): AppConfig => (cached ??= loadConfig());
