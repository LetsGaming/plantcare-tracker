/**
 * core/logging/logger.ts
 *
 * Structured Winston logger with AsyncLocalStorage-based request-ID
 * correlation. Every log line automatically includes the requestId of
 * the currently active HTTP request — no manual passing required.
 *
 * Log level strategy:
 *  - dev:  'debug' — log everything; maximum visibility for debugging.
 *  - prod: 'warn'  — only warnings and errors; keeps log files lean and
 *                    makes real problems immediately obvious.
 *
 * Console transport strategy:
 *  - dev:  verbose, human-readable, colourised, includes stack traces
 *          and request bodies so issues are easy to trace in the terminal.
 *  - prod: compact single-line JSON per entry — no stack traces, no bodies,
 *          easy to grep/pipe and safe to ingest into log aggregators.
 *          Always active so PM2 / systemd / Docker capture it via stdout.
 */

import path from 'path';
import fs from 'fs';
import { createLogger, format, transports, Logger } from 'winston';
import { AsyncLocalStorage } from 'async_hooks';
import { isLogToStdoutEnv, isProductionEnv } from '../config/env';
import { serializeError } from './serializeError';

// ── Request-ID store ──────────────────────────────────────────────────────────

export interface RequestContext {
  requestId: string;
  method?: string;
  path?: string;
  /** protocol://host of the current request. */
  origin?: string;
  /** Id of the authenticated user; set by the auth hook. */
  viewerId?: number;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

// ── Log directory ─────────────────────────────────────────────────────────────

const logDir = path.join(process.cwd(), 'logs');
const logToStdout = isLogToStdoutEnv();
if (!logToStdout && !fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

const LOG_FILE_MAX_BYTES = 10 * 1024 * 1024;
const LOG_FILE_MAX_COUNT = 5;

const fileTransports = (): transports.FileTransportInstance[] =>
  logToStdout
    ? []
    : [
        new transports.File({
          filename: path.join(logDir, 'error.log'),
          level: 'error',
          maxsize: LOG_FILE_MAX_BYTES,
          maxFiles: LOG_FILE_MAX_COUNT,
        }),
        new transports.File({
          filename: path.join(logDir, 'combined.log'),
          // persist info+ events so operational logs are always available on disk
          level: 'info',
          maxsize: LOG_FILE_MAX_BYTES,
          maxFiles: LOG_FILE_MAX_COUNT,
        }),
      ];

// ── Custom format: inject requestId from AsyncLocalStorage ───────────────────

const injectRequestId = format((info) => {
  const ctx = requestContext.getStore();
  if (ctx) {
    info['requestId'] = ctx.requestId;
  }
  return info;
});

// Errors passed as `err` or `error` meta would serialize to `{}` in JSON.
// Runs after splat, which copies the original meta over the info object.
const serializeErrorMeta = format((info) => {
  for (const key of ['err', 'error']) {
    if (info[key] instanceof Error) info[key] = serializeError(info[key]);
  }
  return info;
});

// ── Human-readable console format (dev only) ──────────────────────────────────

const devConsoleFormat = format.printf(
  ({
    level,
    message,
    timestamp,
    stack,
    requestId,
    module: mod,
    sqliteCode,
    sqliteOffset,
    method,
    path: routePath,
    body,
    ...meta
  }) => {
    const rid = requestId ? ` [${requestId}]` : '';
    const modLabel = mod ? ` {${mod}}` : '';
    const route = method && routePath ? ` ${method} ${routePath}` : '';
    const sqlite = sqliteCode
      ? ` [${sqliteCode}${sqliteOffset != null ? ` @${sqliteOffset}` : ''}]`
      : '';

    let line = `${timestamp} | [${level}]${rid}${modLabel}${route}${sqlite}: ${message}`;

    // Stack on its own indented lines — easier to read than embedded in JSON
    if (stack && typeof stack === 'string') {
      const frames = stack
        .split('\n')
        .slice(1) // drop the redundant "ErrorType: message" first line
        .map((f) => `    ${f.trim()}`)
        .join('\n');
      line += `\n${frames}`;
    }

    // Remaining metadata, excluding fields already rendered above
    const skip = new Set(['splat']);
    const remaining = Object.entries(meta).filter(([k]) => !skip.has(k));
    if (remaining.length > 0) {
      line += `\n  ${JSON.stringify(Object.fromEntries(remaining), null, 2).replace(/\n/g, '\n  ')}`;
    }

    // Request body — only present in dev (errorHandler guards the field)
    if (body !== undefined) {
      line += `\n  body: ${JSON.stringify(body)}`;
    }

    return line;
  },
);

// ── Minimal JSON console format (prod) ───────────────────────────────────────
// One compact JSON line per entry — easy to grep, pipe into jq, or ingest
// into a log aggregator. Intentionally omits stack traces and request bodies:
// stacks belong in error.log only, bodies must never leave the server.

const prodConsoleFormat = format.printf(
  ({
    level,
    message,
    timestamp,
    requestId,
    module: mod,
    method,
    path: routePath,
    sqliteCode,
    err,
    error,
  }) => {
    const entry: Record<string, unknown> = { timestamp, level, message };
    const cause = (err ?? error) as { message?: unknown } | undefined;
    if (typeof cause?.message === 'string') entry['err'] = cause.message;
    if (requestId) entry['requestId'] = requestId;
    if (mod) entry['module'] = mod;
    if (method) entry['method'] = method;
    if (routePath) entry['path'] = routePath;
    if (sqliteCode) entry['sqliteCode'] = sqliteCode;
    return JSON.stringify(entry);
  },
);

// ── Logger instance ───────────────────────────────────────────────────────────

const isDev = !isProductionEnv();

export const logger: Logger = createLogger({
  // Always log at 'info' or above; control verbosity per-transport below.
  level: isDev ? 'debug' : 'info',
  format: format.combine(
    injectRequestId(),
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    format.splat(),
    serializeErrorMeta(),
    format.json(),
  ),
  transports: [
    ...fileTransports(),
    // Console transport is always active so PM2 / systemd / Docker can
    // capture logs via stdout regardless of environment.
    // In production, only surface warn+ to stdout to keep it lean while
    // the combined.log file captures all info-level events. Without files
    // (LOG_TO_STDOUT) stdout carries info too.
    new transports.Console({
      level: isDev ? 'debug' : logToStdout ? 'info' : 'warn',
      format: isDev
        ? format.combine(
            injectRequestId(),
            format.colorize({ all: true }),
            format.timestamp({ format: 'HH:mm:ss' }),
            devConsoleFormat,
          )
        : format.combine(
            injectRequestId(),
            format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
            prodConsoleFormat,
          ),
    }),
  ],
});

// ── Module-scoped child logger factory ───────────────────────────────────────

/**
 * Returns a child logger that automatically tags every line with the
 * module name, e.g. `createModuleLogger('SalesController')`.
 */
export const createModuleLogger = (moduleName: string) => logger.child({ module: moduleName });
