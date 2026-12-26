/**
 * "ok": the primary strategy works and the data is sound. "degraded": a fallback carries the
 * source or fields have problems. "failing": no strategy produced usable data.
 */

export type StrategyName = 'shopifyJson' | 'jsonLd' | 'selector' | 'heuristic';

export type ReportedStrategy = StrategyName | 'api';

export type HealthStatus = 'ok' | 'degraded' | 'failing' | 'unknown';

export type HealthKind = 'sales' | 'search';

export type SourceIssueCode =
  'images_missing' | 'images_unreachable' | 'old_price_missing' | 'names_missing';

export interface SourceIssue {
  code: SourceIssueCode;
  affected: number;
  total: number;
}

export interface SourceHealth {
  source_key: string;
  kind: HealthKind;
  seller: string;
  status: HealthStatus;
  active_strategy: ReportedStrategy | null;
  last_item_count: number | null;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
  /** Latest run only. */
  issues: SourceIssue[];
  updated_at: string;
}

export interface ScrapeOutcome {
  key: string;
  seller: string;
  kind: HealthKind;
  strategy: ReportedStrategy | null;
  usedFallback: boolean;
  itemCount: number;
  error?: string | null;
  issues: SourceIssue[];
}

export const statusFromOutcome = (outcome: ScrapeOutcome): HealthStatus => {
  if (!outcome.strategy) return 'failing';
  return outcome.usedFallback || outcome.issues.length > 0 ? 'degraded' : 'ok';
};

export interface SourceHealthReporter {
  /** May return a promise that settles once the outcome is stored. */
  record(outcome: ScrapeOutcome): unknown;
}

export interface SourceHealthRepository {
  findAll(): Promise<SourceHealth[]>;
  findByKey(key: string): Promise<SourceHealth | null>;
  upsert(row: SourceHealth): Promise<void>;
}
