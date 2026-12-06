import fs from 'fs';
import path from 'path';
import type { FastifyPluginAsync } from 'fastify';
import { authenticateToken, isAdmin } from '../middleware';
import { getConfig } from '../config';
import { getSqlite } from '../database/db';
import { logger } from '../logging';

const BYTES_PER_MB = 1024 * 1024;

export type RecognitionStatus = 'ready' | 'loading' | 'disabled' | 'failed';

export interface LoopDelay {
  p50_ms: number;
  p99_ms: number;
  max_ms: number;
}

export interface HealthDetailsDeps {
  version: string;
  loopDelay: () => LoopDelay;
  recognition: { readonly ready: boolean; readonly embedder: unknown };
}

export const recognitionStatus = (
  recognition: HealthDetailsDeps['recognition'],
  modelPath: string | null,
): RecognitionStatus => {
  if (!recognition.ready) return 'loading';
  if (recognition.embedder) return 'ready';
  return modelPath ? 'failed' : 'disabled';
};

const optional = <T>(read: () => T | Promise<T>, name: string): Promise<T | null> =>
  Promise.resolve()
    .then(read)
    .catch((err) => {
      logger.warn(`Health detail ${name} unavailable`, { err });
      return null;
    });

const lastMigration = (): string | null => {
  const row = getSqlite()
    .prepare('SELECT name FROM kysely_migration ORDER BY name DESC LIMIT 1')
    .get() as { name: string } | undefined;
  return row?.name ?? null;
};

const dataFreeMb = async (): Promise<number | null> => {
  const { dbPath } = getConfig();
  if (dbPath === ':memory:') return null;
  const stats = await fs.promises.statfs(path.dirname(dbPath));
  return Math.round((stats.bavail * stats.bsize) / BYTES_PER_MB);
};

const salesLastRefresh = (): number | null => {
  const row = getSqlite()
    .prepare('SELECT MAX(last_success_at) AS at FROM sales_source_state')
    .get() as { at: number | null } | undefined;
  return row?.at ?? null;
};

export const healthDetailsRoutes =
  (deps: HealthDetailsDeps): FastifyPluginAsync =>
  async (app) => {
    app.get('/details', { onRequest: [authenticateToken, isAdmin] }, async (_request, reply) => {
      let db: 'connected' | 'disconnected' = 'connected';
      try {
        getSqlite().prepare('SELECT 1').get();
      } catch (err) {
        logger.error('Health details check failed', { err });
        db = 'disconnected';
      }
      const [migration, dataFree, salesRefresh] = await Promise.all([
        optional(lastMigration, 'migration'),
        optional(dataFreeMb, 'data_free_mb'),
        optional(salesLastRefresh, 'sales_last_refresh'),
      ]);
      const recognition = await optional(
        () => recognitionStatus(deps.recognition, getConfig().recognitionModelPath),
        'recognition',
      );
      const loop = await optional(deps.loopDelay, 'event_loop_delay');
      const body = {
        data: {
          status: db === 'connected' ? 'ok' : 'error',
          db,
          uptime_s: Math.floor(process.uptime()),
          version: deps.version,
          rss_mb: Math.round((process.memoryUsage.rss() / BYTES_PER_MB) * 10) / 10,
          event_loop_delay: loop,
          migration,
          data_free_mb: dataFree,
          sales_last_refresh: salesRefresh,
          recognition,
        },
      };
      return db === 'connected' ? body : reply.code(503).send(body);
    });
  };
