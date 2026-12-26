import type { Sale } from '../domain/Sale';
import type { SalesPhotos } from '../domain/SalesPhotos';
import type { HealthStatus } from '../../../core/scrapeHealth';
import type { ScrapeLimiters } from './limiter';

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const FAILURE_BACKOFF_BASE_MS = 5 * MINUTE_MS;
export const WARM_STAGGER_MS = 2000;
export const PRUNE_INTERVAL_MS = HOUR_MS;
export const SCHEDULE_JITTER = 0.1;
export const EMPTY_RUNS_BEFORE_DEACTIVATE = 3;
export const FAILURES_BEFORE_STALE = 3;
export const SOURCE_STALE_MS = 24 * HOUR_MS;
/** Server shutdown force-exits after 25 s, so stop() waits at most this long for writes. */
export const STOP_WRITE_WAIT_MS = 2000;
export const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;
export const COLLAPSE_MIN_STORED_ITEMS = 20;
export const COLLAPSED_RUNS_BEFORE_APPLY = 2;

/**
 * `failed`: page 1 failed; items stay active until the source is stale.
 * `partial`: a later page failed; no snapshot is written.
 */
export type RefreshStatus = 'success' | 'empty' | 'failed' | 'partial' | 'skipped';

export interface RefreshOutcome {
  sourceKey: string;
  status: RefreshStatus;
  items: number;
  pages: number;
  runAt: number | null;
  nextDueAt: number | null;
}

export interface SourceHealthLookup {
  get(key: string): Promise<{ status: HealthStatus } | null>;
}

export interface SalesRefresherOptions {
  intervalMs: number;
  warmDelayMs: number;
  warmStaggerMs?: number;
  health?: SourceHealthLookup;
  photos?: SalesPhotos;
  limiters?: ScrapeLimiters;
  now?: () => number;
  random?: () => number;
}

export interface PageScan {
  sales: Sale[];
  pages: number;
  failedPage: number | null;
}
