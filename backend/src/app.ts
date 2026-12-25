/** No I/O at import time and no listen, so tests can build the same app and drive it with `inject`. */

import fs from 'fs';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import compress from '@fastify/compress';
import cors from '@fastify/cors';
import etag from '@fastify/etag';

import { getSqlite } from './core/database/db';
import {
  generateRequestId,
  globalErrorHandler,
  makeGuestReadOnly,
  notFoundHandler,
  registerRateLimit,
  registerRequestContext,
} from './core/middleware';
import { ValidationError } from './core/errors';
import { logger } from './core/logging';
import { healthDetailsRoutes } from './core/middleware/healthRoutes';
import { getApiBasePath, getApiVersionPath, getConfig, getUploadsDirectory } from './core/config';

import { uploadRoutes } from './modules/images/presentation/uploadRoutes';
import { startVariantBackfill } from './tools/startVariantBackfill';
import { createRecognition } from './modules/recognition';
import { recognitionLogger } from './modules/recognition/infrastructure/recognitionLogger';
import { modules } from './modules';
import type { AppDeps } from './modules/manifest';

export type { AppDeps };

const JSON_BODY_LIMIT_BYTES = 100 * 1024;
const COMPRESS_THRESHOLD_BYTES = 1024;
const CORS_PREFLIGHT_MAX_AGE_S = 600;
const LOOP_DELAY_RESOLUTION_MS = 20;
const LOOP_DELAY_WINDOW_MS = 60_000;
const NS_PER_MS = 1e6;

const toMs = (ns: number): number => Math.round((ns / NS_PER_MS) * 100) / 100;

export const buildApp = async (deps: AppDeps = {}): Promise<FastifyInstance> => {
  const { isDevelopment, allowedOrigins, trustProxyHops } = getConfig();

  const app = Fastify({
    // `true` would trust every hop and let clients spoof X-Forwarded-For past the IP rate limits.
    // A plain number is not used: Fastify treats it as "trust nothing".
    trustProxy: trustProxyHops > 0 ? (_address, hop) => hop < trustProxyHops : false,
    genReqId: generateRequestId,
    routerOptions: { caseSensitive: false, ignoreTrailingSlash: true },
    bodyLimit: JSON_BODY_LIMIT_BYTES,
  });

  app.setErrorHandler(globalErrorHandler);
  app.setNotFoundHandler(notFoundHandler);

  // The UI declares application/json on bodyless POSTs, so an empty or `null` body counts as none.
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string', bodyLimit: JSON_BODY_LIMIT_BYTES },
    (_request, body, done) => {
      const text = typeof body === 'string' ? body.trim() : '';
      if (!text) return done(null, undefined);
      try {
        done(null, JSON.parse(text));
      } catch {
        done(new ValidationError('Request body is malformed.'), undefined);
      }
    },
  );
  app.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));

  await app.register(cors, {
    origin: (origin, cb) => {
      const isLocalhost =
        isDevelopment && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin ?? '');
      cb(null, !origin || isLocalhost || allowedOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: CORS_PREFLIGHT_MAX_AGE_S,
  });
  // Register etag before compress: it must hash the uncompressed body.
  await app.register(etag, { weak: true });
  await app.register(compress, {
    global: true,
    encodings: ['br', 'gzip'],
    threshold: COMPRESS_THRESHOLD_BYTES,
    globalDecompression: false,
  });
  await app.register(cookie);
  await registerRateLimit(app);
  registerRequestContext(app);

  fs.mkdirSync(getUploadsDirectory(), { recursive: true });
  await app.register(uploadRoutes);

  const versionPath = getApiVersionPath();
  const V = getApiBasePath();

  app.addHook('onRequest', makeGuestReadOnly(V));

  const recognition = createRecognition(deps.recognition ?? {}, recognitionLogger);

  for (const load of modules) {
    const { default: manifest } = await load();
    await app.register(manifest.plugin({ deps, recognition }), {
      prefix: `${V}${manifest.prefix}`,
    });
  }

  startVariantBackfill(app);

  app.addHook('onListen', async () => {
    void recognition.load();
  });

  const loopDelay = monitorEventLoopDelay({ resolution: LOOP_DELAY_RESOLUTION_MS });
  loopDelay.enable();
  const readLoopDelay = () => ({
    p50_ms: toMs(loopDelay.percentile(50)),
    p99_ms: toMs(loopDelay.percentile(99)),
    max_ms: toMs(loopDelay.max),
  });
  let lastWindow: ReturnType<typeof readLoopDelay> | null = null;
  const windowTimer = setInterval(() => {
    lastWindow = readLoopDelay();
    loopDelay.reset();
  }, LOOP_DELAY_WINDOW_MS);
  windowTimer.unref();
  app.addHook('onClose', async () => {
    clearInterval(windowTimer);
    loopDelay.disable();
  });

  app.get(`${V}/health`, async (_request, reply) => {
    try {
      getSqlite().prepare('SELECT 1').get();
      return { status: 'ok', db: 'connected' };
    } catch (err) {
      logger.error('Health check failed', { err });
      return reply.code(503).send({ status: 'error', db: 'disconnected' });
    }
  });

  await app.register(
    healthDetailsRoutes({
      version: versionPath,
      loopDelay: () => lastWindow ?? readLoopDelay(),
      recognition,
    }),
    { prefix: `${V}/health` },
  );

  app.get(`${V}/health/ready`, async (_request, reply) => {
    try {
      getSqlite().prepare('SELECT 1').get();
    } catch {
      return reply.code(503).send({ ready: false });
    }
    if (!recognition.ready) return reply.code(503).send({ ready: false });
    return { ready: true };
  });

  return app;
};
