import { Sale, type RawSaleItem } from '../domain/Sale';
import type { SalesSource } from '../domain/SalesSource';
import { createModuleLogger } from '../../../core/logging';
import type { ScrapeLimiters } from './limiter';
import type { PageScan, SourceHealthLookup } from './refreshTypes';

const log = createModuleLogger('SalesRefresher');

export interface ScanContext {
  limiters: ScrapeLimiters;
  now: () => number;
  health?: SourceHealthLookup;
  isStopped: () => boolean;
}

/** Fetches pages in order until the first empty page; stops at the first failed page. */
export const scanSource = async (
  source: SalesSource,
  { limiters, now, health, isStopped }: ScanContext,
): Promise<PageScan> => {
  const limit = source.useChromium ? limiters.chromium : limiters.http;
  const sales: Sale[] = [];
  const seen = new Set<string>();
  let pages = 0;

  for (let page = 1; page <= source.maxPages; page++) {
    if (isStopped()) break;
    let raw: RawSaleItem[];
    try {
      raw = await limit(() => source.fetchPage(page, { bypassCache: true }));
    } catch (err: unknown) {
      log.warn(`[${source.key}] Page ${page} failed`, { err });
      return { sales, pages, failedPage: page };
    }
    const fetchedAt = now();
    pages++;

    if (raw.length === 0) {
      // A source whose strategies all failed on page 1 reports that to health.
      if (page === 1 && health?.get(source.key)?.status === 'failing') {
        return { sales, pages, failedPage: 1 };
      }
      break;
    }

    try {
      for (const item of raw) {
        const sale = Sale.fromRaw(item, source.seller, fetchedAt);
        if (!sale || seen.has(sale.sale_id)) continue;
        seen.add(sale.sale_id);
        sales.push(sale);
      }
    } catch (err: unknown) {
      log.warn(`[${source.key}] Page ${page} held an unreadable item`, { err });
      return { sales, pages, failedPage: page };
    }
  }
  return { sales, pages, failedPage: null };
};
