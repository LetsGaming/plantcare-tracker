import { markRaw } from "vue";
import type { SalesQuery } from "@/features/sales/utils/salesQuery";
import type { ResourceStatus } from "@/shared/stores/resource";

const DAY_MS = 24 * 60 * 60 * 1000;
export const NEW_WINDOW_DAYS = 7;

/** What the user has seen: sales first seen at or before `watermark`, and the listed ids opened since. */
export interface SalesSeen {
  readonly watermark: number;
  readonly ids: readonly string[];
}

/** The badge: counts as of the last server summary or completed replay. */
export interface SalesSummary {
  readonly total: number;
  readonly newCount: number;
  /** The server's `refreshed_at` last seen, null until it has refreshed any source. */
  readonly refreshedAt: number | null;
  /** The server's `refreshed_at` the stored list was replayed at. */
  readonly listRefreshedAt: number | null;
  readonly latestFirstSeenAt: number | null;
}

export interface SalesState {
  items: Sale[];
  streaming: boolean;
  seen: SalesSeen;
  summary: SalesSummary;
  /** How the list is ordered and narrowed; a browser preference, not account data. */
  query: SalesQuery;
  /** Every persisted entry was read (or tried) since the store was created or reset. */
  restored: boolean;
  /** The badge entries were read once; reading them again would overwrite newer in-memory state. */
  bootRead: boolean;
  /** When the server summary was last read in this session; 0 before the first read. */
  summaryAt: number;
  /**
   * Replaced by `$reset`: reads and streams begun before a logout check it
   * and leave the state alone once it changed.
   */
  session: object;
  /** Token of the stream allowed to commit; any other stream is stale. */
  activeRun: object | null;
  status: ResourceStatus;
  fetchedAt: number | null;
}

export const NO_IDS: readonly string[] = Object.freeze([]);

export const freshSeen = (): SalesSeen =>
  Object.freeze({ watermark: Date.now() - NEW_WINDOW_DAYS * DAY_MS, ids: NO_IDS });

export const emptySummary = (): SalesSummary =>
  Object.freeze({
    total: 0,
    newCount: 0,
    refreshedAt: null,
    listRefreshedAt: null,
    latestFirstSeenAt: null,
  });

const idSets = new WeakMap<readonly string[], Set<string>>();
export const idSet = (ids: readonly string[]): Set<string> => {
  let set = idSets.get(ids);
  if (!set) {
    set = new Set(ids);
    idSets.set(ids, set);
  }
  return set;
};

const indexes = new WeakMap<readonly Sale[], Map<string, Sale>>();
export const indexOf = (items: readonly Sale[]): Map<string, Sale> => {
  let index = indexes.get(items);
  if (!index) {
    index = new Map(items.map((sale) => [sale.id, sale]));
    indexes.set(items, index);
  }
  return index;
};

/** Sales are replaced wholesale and never edited, so neither they nor the list get proxies. */
export const saleList = (sales: Iterable<Sale>): Sale[] => markRaw(Array.from(sales));

export const isNewIn = (sale: Sale, seen: SalesSeen, ids: Set<string>): boolean =>
  sale.firstSeenAt > seen.watermark && !ids.has(sale.id);

export const countNew = (items: readonly Sale[], seen: SalesSeen): number => {
  const ids = idSet(seen.ids);
  let count = 0;
  for (const sale of items) if (isNewIn(sale, seen, ids)) count += 1;
  return count;
};

export const latestFirstSeen = (items: readonly Sale[]): number | null => {
  let latest: number | null = null;
  for (const sale of items)
    if (latest === null || sale.firstSeenAt > latest) latest = sale.firstSeenAt;
  return latest;
};

/** Drops ids at or below the watermark or no longer listed; returns `prev` itself when nothing goes. */
export const prunedSeen = (prev: SalesSeen, items: readonly Sale[]): SalesSeen => {
  if (prev.ids.length === 0) return prev;
  const index = indexOf(items);
  const kept = prev.ids.filter((id) => {
    const sale = index.get(id);
    return !!sale && sale.firstSeenAt > prev.watermark;
  });
  return kept.length === prev.ids.length
    ? prev
    : Object.freeze({ watermark: prev.watermark, ids: Object.freeze(kept) });
};
