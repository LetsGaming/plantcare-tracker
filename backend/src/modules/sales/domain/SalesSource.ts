import type { RawSaleItem } from './Sale';

export interface ScraperOptions {
  useChromium?: boolean;
  method?: string;
  payload?: unknown;
}

export interface SalesSource {
  readonly key: string;

  readonly seller: string;

  /** Lower numbers are scraped first. */
  readonly priority: number;

  readonly maxPages: number;

  readonly useChromium: boolean;

  fetchPage(page: number, options?: FetchOptions): Promise<RawSaleItem[]>;
}

export const sourcesForHost = (sources: SalesSource[], lowMemory: boolean): SalesSource[] =>
  lowMemory ? sources.filter((source) => !source.useChromium) : sources;

export interface FetchOptions {
  bypassCache?: boolean;
}
