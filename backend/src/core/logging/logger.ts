import path from 'path';
import fs from 'fs';
import { createLogger, format, transports, Logger } from 'winston';
import { AsyncLocalStorage } from 'async_hooks';
import { isLogToStdoutEnv, isProductionEnv } from '../config/env';
import { serializeError } from './serializeError';

export interface RequestContext {
  requestId: string;
  method?: string;
  path?: string;
  origin?: string;
  viewerId?: number;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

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
          level: 'info',
          maxsize: LOG_FILE_MAX_BYTES,
          maxFiles: LOG_FILE_MAX_COUNT,
        }),
      ];

const injectRequestId = format((info) => {
  const ctx = requestContext.getStore();
  if (ctx) {
    info['requestId'] = ctx.requestId;
  }
  return info;
});

// Errors in `err` or `error` meta would serialize to `{}`. Must run after splat, which copies the
// original meta over the info object.
const serializeErrorMeta = format((info) => {
  for (const key of ['err', 'error']) {
    if (info[key] instanceof Error) info[key] = serializeError(info[key]);
  }
  return info;
});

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

    if (stack && typeof stack === 'string') {
      const frames = stack
        .split('\n')
        .slice(1) // drop the redundant "ErrorType: message" first line
        .map((f) => `    ${f.trim()}`)
        .join('\n');
      line += `\n${frames}`;
    }

    const skip = new Set(['splat']);
    const remaining = Object.entries(meta).filter(([k]) => !skip.has(k));
    if (remaining.length > 0) {
      line += `\n  ${JSON.stringify(Object.fromEntries(remaining), null, 2).replace(/\n/g, '\n  ')}`;
    }

    if (body !== undefined) {
      line += `\n  body: ${JSON.stringify(body)}`;
    }

    return line;
  },
);

// No request bodies or stacks on stdout: bodies must never leave the server.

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

const isDev = !isProductionEnv();

export const logger: Logger = createLogger({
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

export const createModuleLogger = (moduleName: string) => logger.child({ module: moduleName });
