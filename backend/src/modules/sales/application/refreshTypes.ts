import type { Sale } from '../domain/Sale';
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
/** A snapshot under half of a stored count this large counts as a collapsed scan. */
export const COLLAPSE_MIN_STORED_ITEMS = 20;
export const COLLAPSED_RUNS_BEFORE_APPLY = 2;

/**
 * - `success`: a complete run with items, written as a snapshot.
 * - `empty`: a complete run without items; nothing written.
 * - `failed`: page 1 failed; stored items stay active until the source is stale
 *   (`FAILURES_BEFORE_STALE` failures in a row and no success for `SOURCE_STALE_MS`).
 * - `partial`: page 1 worked but a later page failed; no snapshot written.
 * - `skipped`: the refresher was stopped before or during the run.
 */
export type RefreshStatus = 'success' | 'empty' | 'failed' | 'partial' | 'skipped';

export interface RefreshOutcome {
  sourceKey: string;
  status: RefreshStatus;
  /** Distinct valid sales collected. */
  items: number;
  /** Pages that returned, including the empty page that ended the run. */
  pages: number;
  runAt: number | null;
  nextDueAt: number | null;
}

/** Health lookup used to tell a failed page 1 (every strategy failed) from an empty sale. */
export interface SourceHealthLookup {
  get(key: string): { status: HealthStatus } | null;
}

export interface SalesRefresherOptions {
  intervalMs: number;
  warmDelayMs: number;
  warmStaggerMs?: number;
  health?: SourceHealthLookup;
  limiters?: ScrapeLimiters;
  now?: () => number;
  /** Returns a number in [0, 1), like Math.random. */
  random?: () => number;
}

export interface PageScan {
  sales: Sale[];
  pages: number;
  failedPage: number | null;
}
