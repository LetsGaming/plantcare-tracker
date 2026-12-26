import type { Handler } from '../../../core/middleware';
import type { SalesSource } from '../domain/SalesSource';
import type { SourceHealth, SourceHealthTracker } from '../../../core/scrapeHealth';
import { NotFoundError } from '../../../core/errors/AppError';
import { createModuleLogger } from '../../../core/logging';

const log = createModuleLogger('SourceHealthController');

export interface SourceHealthListResponse {
  data: (SourceHealth & { checking: boolean })[];
}
export interface SourceRecheckResponse {
  data: { key: string; checking: true };
}

export interface SourceHealthController {
  listHealth: Handler;
  recheckSource: Handler;
}

export interface SourceRefresh {
  refreshSource(key: string): Promise<unknown>;
  isRefreshing(key: string): boolean;
}

export const createSourceHealthController = (
  sources: SalesSource[],
  tracker: SourceHealthTracker,
  refresher: SourceRefresh,
): SourceHealthController => ({
  listHealth: async () => {
    const rows = await tracker.list(
      sources.map((s) => ({ key: s.key, seller: s.seller, kind: 'sales' as const })),
    );
    const body: SourceHealthListResponse = {
      data: rows.map((row) => ({ ...row, checking: refresher.isRefreshing(row.source_key) })),
    };
    return body;
  },

  recheckSource: async (req, reply) => {
    const source = sources.find((s) => s.key === (req.params as { key: string }).key);
    if (!source) throw new NotFoundError('Source');

    // A scrape can outlast the request timeouts of proxies, so clients poll the health list.
    void refresher.refreshSource(source.key).catch((err: unknown) => {
      log.error(`[${source.key}] Recheck failed`, { err });
    });

    reply.code(202);
    const body: SourceRecheckResponse = { data: { key: source.key, checking: true } };
    return body;
  },
});
