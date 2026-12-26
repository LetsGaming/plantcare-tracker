/** All times are epoch milliseconds. */

import type { Cursor, CursorTypes, Page } from '../../../core/pagination';
import type { Sale, SaleRow } from './Sale';

export const SALES_SORT = 'first_seen';

export const SALES_CURSOR_TYPES: CursorTypes = { valueType: 'number', idType: 'string' };

export interface PricePoint {
  price: number;
  observed_at: number;
}

export interface SalesSummary {
  total: number;
  new_since: number;
  refreshed_at: number | null;
  latest_first_seen_at: number | null;
}

export interface SalesSourceState {
  source_key: string;
  last_attempt_at: number | null;
  last_success_at: number | null;
  consecutive_failures: number;
  next_due_at: number | null;
}

export type SalesSourceStatePatch = Partial<Omit<SalesSourceState, 'source_key'>>;

export interface SnapshotResult {
  upserted: number;
  pricePointsAdded: number;
  deactivated: number;
}

export interface RetentionResult {
  items: number;
  pricePoints: number;
}

export interface SalesPageRequest {
  limit: number;
  cursor: Cursor | null;
}

export interface SalesRepository {
  /**
   * One transaction. An empty snapshot deactivates nothing and the `seller` argument is unused.
   * Price points are unique per `(sale_id, runAt)`: pass a strictly increasing `runAt` per source.
   */
  applySourceSnapshot(
    sourceKey: string,
    seller: string,
    sales: readonly Sale[],
    runAt: number,
  ): Promise<SnapshotResult>;

  pageActive(request: SalesPageRequest): Promise<Page<SaleRow>>;

  /** Active items whose name contains `term`, ignoring case. */
  findActiveByName(term: string): Promise<SaleRow[]>;

  findById(saleId: string): Promise<SaleRow | null>;

  history(saleId: string): Promise<PricePoint[]>;

  summary(since: number): Promise<SalesSummary>;

  /** Always keeps each item's newest price point. */
  pruneRetention(now: number): Promise<RetentionResult>;

  /** Source URLs of the photos of every stored item, also of inactive ones. */
  imageUrls(): Promise<string[]>;

  countActive(sourceKey: string): Promise<number>;

  deactivateSource(sourceKey: string): Promise<number>;

  getSourceState(sourceKey: string): Promise<SalesSourceState | null>;

  setSourceState(sourceKey: string, patch: SalesSourceStatePatch): Promise<void>;
}
