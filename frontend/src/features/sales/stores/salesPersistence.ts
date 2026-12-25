import SaleMapper from "@/features/sales/mapping/SaleMapping";
import {
  saleList,
  type SalesSeen,
  type SalesState,
  type SalesSummary,
} from "@/features/sales/stores/salesState";
import { defaultSalesQuery, type SalesQuery } from "@/features/sales/utils/salesQuery";
import type { PersistEntry } from "@/shared/stores/persistence";

/** Storage keys of the badge: all the tab bar needs at boot. */
export const SALES_SUMMARY_KEY = "sales_summary";
export const SALES_SEEN_KEY = "sales_seen";
export const SALES_BOOT_KEYS = [SALES_SUMMARY_KEY, SALES_SEEN_KEY] as const;
export const LIST_KEYS = ["sales_data", "sales_query"] as const;
const REPLAY_ACTIONS = ["replay", "runStream"] as const;

/** A sale as written to storage: the search key is derived again on restore. */
type StoredSale = Omit<Sale, "searchKey">;

const fingerprints = new WeakMap<readonly Sale[], string>();
/** Count and newest scrape: a replay of an unchanged list leaves both as they were. */
const fingerprintOf = (items: readonly Sale[]): string => {
  let fingerprint = fingerprints.get(items);
  if (fingerprint === undefined) {
    let newest = 0;
    for (const sale of items) if (sale.scrapedAt > newest) newest = sale.scrapedAt;
    fingerprint = `${items.length}:${newest}`;
    fingerprints.set(items, fingerprint);
  }
  return fingerprint;
};

const isStoredSale = (value: unknown): value is StoredSale => {
  const sale = value as Partial<Record<keyof StoredSale, unknown>> | null;
  return (
    !!sale &&
    typeof sale.id === "string" &&
    typeof sale.name === "string" &&
    typeof sale.nameFull === "string" &&
    typeof sale.seller === "string" &&
    typeof sale.price === "number" &&
    typeof sale.link === "string" &&
    typeof sale.firstSeenAt === "number" &&
    typeof sale.scrapedAt === "number"
  );
};

const restoreSale = (stored: StoredSale): Sale =>
  Object.freeze({
    ...stored,
    searchKey: SaleMapper.searchKeyOf(stored.nameFull, stored.seller),
  });

const storedSale = ({ searchKey: _searchKey, ...sale }: Sale): StoredSale => sale;

const isNumberOrNull = (value: unknown): value is number | null =>
  value === null || typeof value === "number";

export const salesPersistEntries: PersistEntry<SalesState>[] = [
  {
    key: SALES_SEEN_KEY,
    keepOnClear: true,
    allowExpired: true,
    dirtyOn: [...REPLAY_ACTIONS, "restore", "loadSummary", "markSeen", "markAllSeen"],
    version: (state) => state.seen,
    pick: (state) => state.seen,
    apply: (state, data: Partial<SalesSeen> | null) => {
      if (
        !data ||
        typeof data.watermark !== "number" ||
        !Array.isArray(data.ids) ||
        !data.ids.every((id) => typeof id === "string")
      ) {
        return;
      }
      state.seen = Object.freeze({
        watermark: data.watermark,
        ids: Object.freeze([...data.ids]),
      });
    },
  },
  {
    key: SALES_SUMMARY_KEY,
    keepOnClear: true,
    allowExpired: true,
    dirtyOn: [...REPLAY_ACTIONS, "restore", "loadSummary", "markSeen", "markAllSeen"],
    version: (state) => state.summary,
    pick: (state) => state.summary,
    apply: (state, data: Partial<SalesSummary> | null) => {
      if (
        !data ||
        typeof data.total !== "number" ||
        typeof data.newCount !== "number" ||
        !isNumberOrNull(data.refreshedAt ?? null)
      ) {
        return;
      }
      state.summary = Object.freeze({
        total: data.total,
        newCount: data.newCount,
        refreshedAt: data.refreshedAt ?? null,
        listRefreshedAt: isNumberOrNull(data.listRefreshedAt ?? null)
          ? (data.listRefreshedAt ?? null)
          : null,
        latestFirstSeenAt: isNumberOrNull(data.latestFirstSeenAt ?? null)
          ? (data.latestFirstSeenAt ?? null)
          : null,
      });
    },
  },
  {
    key: "sales_data",
    keepOnClear: true,
    allowExpired: true,
    dirtyOn: [...REPLAY_ACTIONS, "restore"],
    version: (state) => fingerprintOf(state.items),
    pick: (state) => state.items.map(storedSale),
    // A running replay's partial list is never stored: the entry stays dirty until it settles.
    timestamp: (state) => (state.streaming ? null : state.fetchedAt),
    // A list of an older release lacks fields the new model needs: it is ignored, not migrated.
    apply: (state, data: unknown[], timestamp) => {
      if (!Array.isArray(data) || !data.every(isStoredSale)) return;
      state.items = saleList(data.map(restoreSale));
      state.fetchedAt = timestamp;
      state.status = "ready";
    },
  },
  {
    key: "sales_query",
    keepOnClear: true,
    allowExpired: true,
    dirtyOn: ["setQuery", "resetQuery"],
    version: (state) => state.query,
    pick: (state) => state.query,
    apply: (state, data: Partial<SalesQuery>) => {
      state.query = { ...defaultSalesQuery(), ...data };
    },
  },
];
