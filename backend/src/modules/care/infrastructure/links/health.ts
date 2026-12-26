import type { ReportedStrategy, SourceHealthReporter } from '../../../../core/scrapeHealth';

export interface SearchOutcome {
  key: string;
  name: string;
}

export const reportSearch = (
  health: SourceHealthReporter | undefined,
  source: SearchOutcome,
  outcome: {
    strategy: ReportedStrategy | null;
    itemCount?: number;
    usedFallback?: boolean;
    error?: string;
  },
): void => {
  health?.record({
    // Apart from the sale source of the same shop.
    key: `search:${source.key}`,
    seller: source.name,
    kind: 'search',
    strategy: outcome.strategy,
    usedFallback: outcome.usedFallback ?? false,
    itemCount: outcome.itemCount ?? 0,
    error: outcome.error ?? null,
    issues: [],
  });
};

export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);
