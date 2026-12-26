import type { FastifyPluginAsync } from 'fastify';
import { NodeCacheAdapter } from '../../../core/cache';
import type { CacheService } from '../../../core/cache/CacheService';
import { getConfig } from '../../../core/config';
import { authenticateToken, isAdmin, makeAuthenticateSSE } from '../../../core/middleware';
import { SourceHealthTracker, SQLiteSourceHealthRepository } from '../../../core/scrapeHealth';
import { createAllScrapers } from '../infrastructure/scrapers';
import { downloadPhoto } from '../infrastructure/HttpFetcher';
import { SalesPhotoCache } from '../infrastructure/SalesPhotoCache';
import { SQLiteSalesRepository } from '../infrastructure/SQLiteSalesRepository';
import { SalesRefresher } from '../application/SalesRefresher';
import { sourcesForHost, type SalesSource } from '../domain/SalesSource';
import { createSalesController } from './salesController';
import { createSourceHealthController } from './sourceHealthController';

const MINUTE_MS = 60 * 1000;

export interface SalesRouterDeps {
  createSources?: (cache: CacheService, tracker: SourceHealthTracker) => SalesSource[];
  autoRefresh?: boolean;
  onRefresher?: (refresher: SalesRefresher) => void;
  warmDelayMs?: number;
  downloadPhoto?: (url: string) => Promise<Buffer>;
}

export const salesRoutes =
  (deps: SalesRouterDeps = {}): FastifyPluginAsync =>
  async (app) => {
    const { sales: config, lowMemory, uploadsDir, uploadMaxPixels } = getConfig();
    const photos = lowMemory
      ? undefined
      : new SalesPhotoCache({
          uploadsDir,
          download: deps.downloadPhoto ?? downloadPhoto,
          maxPixels: uploadMaxPixels,
        });
    const cache = new NodeCacheAdapter();
    const tracker = new SourceHealthTracker(new SQLiteSourceHealthRepository());
    const sources = sourcesForHost(
      (deps.createSources ?? createAllScrapers)(cache, tracker),
      lowMemory,
    );
    const repo = new SQLiteSalesRepository();
    const refresher = new SalesRefresher(sources, repo, {
      intervalMs: config.refreshIntervalMin * MINUTE_MS,
      warmDelayMs: deps.warmDelayMs ?? config.refreshWarmDelayMs,
      health: tracker,
      photos,
    });
    deps.onRefresher?.(refresher);

    // onListen, not onReady: `app.inject` tests are ready without listening and must not scrape.
    if (config.refreshEnabled && deps.autoRefresh !== false) {
      app.addHook('onListen', async () => {
        await refresher.start();
      });
    }
    app.addHook('onClose', async () => {
      await refresher.stop();
    });

    const sales = createSalesController(repo, photos);
    const health = createSourceHealthController(sources, tracker, refresher);

    app.get('/', { onRequest: makeAuthenticateSSE() }, sales.stream);
    app.get('/health', { onRequest: [authenticateToken, isAdmin] }, health.listHealth);
    app.post(
      '/health/:key/check',
      { onRequest: [authenticateToken, isAdmin] },
      health.recheckSource,
    );
    app.get('/summary', { onRequest: authenticateToken }, sales.summary);
    app.get('/:id', { onRequest: authenticateToken }, sales.detail);
  };
