/**
 * stores/sales.ts
 *
 * The sales the server stored, replayed over SSE from its database, plus what
 * the user has seen of them. Sales, the seen record and the badge summary
 * survive logout (keepOnClear): they are not account data.
 *
 * A replay collects its sales outside the store and replaces `items` once,
 * when it completes, so a failed or aborted replay never leaves partial data
 * behind (or persists it as if it were complete). Only a store with nothing
 * to show publishes the running replay, at most every 250 ms, so the first
 * screen fills.
 *
 * NEW is a watermark plus a few ids: a sale is new when the server first saw
 * it after the watermark and the user has not opened it since.
 */

import { defineStore } from "pinia";
import { markRaw } from "vue";
import ApiUtils from "@/shared/utils/apiUtils";
import SaleMapper from "@/features/sales/mapping/SaleMapping";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { coalesced, epoch, resourceState } from "@/shared/stores/resource";
import {
  emptySummary,
  freshSeen,
  idSet,
  indexOf,
  isNewIn,
  latestFirstSeen,
  NEW_WINDOW_DAYS,
  NO_IDS,
  saleList,
  type SalesSeen,
  type SalesState,
  type SalesSummary,
} from "@/features/sales/stores/salesState";
import {
  LIST_KEYS,
  SALES_BOOT_KEYS,
  SALES_SEEN_KEY,
  SALES_SUMMARY_KEY,
  salesPersistEntries,
} from "@/features/sales/stores/salesPersistence";
import { replaySales } from "@/features/sales/stores/salesReplay";
import {
  applySalesQuery,
  defaultSalesQuery,
  type SalesQuery,
} from "@/features/sales/utils/salesQuery";
import { compareText } from "@/shared/utils/intlCache";
import localizationService from "@/shared/services/general/LocalizationService";

const ENDPOINT = "/sales";
const RESOURCE_KEY = "sales.title";
/** ensureFresh asks the server for the summary at most this often; pull to refresh always does. */
export const SUMMARY_MIN_INTERVAL_MS = 30_000;

export { NEW_WINDOW_DAYS, SALES_BOOT_KEYS, SALES_SEEN_KEY, SALES_SUMMARY_KEY };
export type { SalesSeen, SalesSummary };

export const useSalesStore = defineStore("sales", {
  state: (): SalesState => ({
    items: saleList([]),
    streaming: false,
    seen: freshSeen(),
    summary: emptySummary(),
    query: defaultSalesQuery(),
    restored: false,
    bootRead: false,
    summaryAt: 0,
    session: markRaw({}) as object,
    activeRun: null,
    ...resourceState(),
  }),

  persist: { entries: salesPersistEntries },

  getters: {
    isNew: (state): ((id: string) => boolean) => {
      const index = indexOf(state.items);
      const ids = idSet(state.seen.ids);
      const seen = state.seen;
      return (id) => {
        const sale = index.get(id);
        return !!sale && isNewIn(sale, seen, ids);
      };
    },
    /** Sales after the user's filters, in the user's order. */
    filteredSales(): Sale[] {
      // Reading `isNew` only when the query asks keeps markSeen from rebuilding other orders.
      const asksNew = this.query.sort === "new" || this.query.onlyNew;
      return applySalesQuery(this.items, this.query, {
        locale: localizationService.getLocale(),
        isNew: asksNew ? this.isNew : () => false,
      });
    },
    sellers(): string[] {
      return [...new Set(this.items.map((sale) => sale.seller))].sort(
        compareText(localizationService.getLocale()),
      );
    },
    newCount: (state): number => state.summary.newCount,
    byId: (state): ((id: string) => Sale | undefined) => {
      const index = indexOf(state.items);
      return (id) => index.get(id);
    },
  },

  actions: {
    /** Reads the badge entries once per session; later calls and concurrent callers share that read. */
    async hydrateBoot(): Promise<void> {
      if (this.bootRead) return;
      const session = this.session;
      await coalesced(session, "boot", async () => {
        await this.$hydrate(SALES_BOOT_KEYS);
        if (this.session !== session) return;
        this.bootRead = true;
      });
    },

    /** Loads the stored sales into memory without touching the network; concurrent callers share one read. */
    restore(): Promise<void> {
      if (this.restored) return Promise.resolve();
      const session = this.session;
      return coalesced(session, "restore", async () => {
        await Promise.all([this.hydrateBoot(), this.$hydrate(LIST_KEYS)]);
        if (this.session !== session) return;
        this.restored = true;
      });
    },

    /** Reads the server's counts for the badge; null when the account ended meanwhile. */
    async loadSummary(): Promise<APISalesSummary | null> {
      const session = this.session;
      const isCurrent = epoch.guard();
      await this.hydrateBoot();
      if (!isCurrent() || this.session !== session) return null;
      const dto = await ApiUtils.get<APISalesSummary>(
        `${ENDPOINT}/summary?since=${this.seen.watermark}`,
      );
      if (!isCurrent() || this.session !== session) return null;
      this.summaryAt = Date.now();
      this.summary = Object.freeze({
        ...this.summary,
        total: dto.total,
        newCount: Math.max(0, dto.new_since - this.seen.ids.length),
        refreshedAt: dto.refreshed_at,
        latestFirstSeenAt: dto.latest_first_seen_at ?? this.summary.latestFirstSeenAt,
      });
      return dto;
    },

    /**
     * Replays the sales when none are stored or the server refreshed since the stored ones were
     * replayed. A failing summary keeps a stored list as it is.
     */
    async ensureFresh(): Promise<void> {
      const isCurrent = epoch.guard();
      await this.restore();
      if (!isCurrent()) return;
      if (this.items.length > 0 && Date.now() - this.summaryAt < SUMMARY_MIN_INTERVAL_MS) return;
      let summary: APISalesSummary | null = null;
      try {
        summary = await this.loadSummary();
      } catch (error) {
        if (!isCurrent()) return;
        if (this.items.length > 0) {
          console.error("Loading the sales summary failed:", error);
          return;
        }
      }
      if (!isCurrent()) return;
      const refreshedAt = summary?.refreshed_at ?? null;
      const listRefreshedAt = this.summary.listRefreshedAt;
      const newer =
        refreshedAt !== null && (listRefreshedAt === null || refreshedAt > listRefreshedAt);
      if (this.items.length === 0 || newer) await this.runReplay(false);
    },

    /** Replays the sales now; concurrent callers share one stream. */
    replay(): Promise<void> {
      return this.runReplay(true);
    },

    /** `loadFirst` reads the server summary so the replay is stamped with its `refreshed_at`. */
    runReplay(loadFirst: boolean): Promise<void> {
      const session = this.session;
      return coalesced(session, "stream", async (isCurrent) => {
        await this.restore();
        if (this.session !== session || !isCurrent()) return;
        if (loadFirst) {
          try {
            await this.loadSummary();
          } catch (error) {
            console.error("Loading the sales summary failed:", error);
          }
          if (this.session !== session || !isCurrent()) return;
        }
        await handleRequest(this.runStream(), RESOURCE_KEY);
      });
    },

    runStream(): Promise<void> {
      return replaySales(this, ENDPOINT);
    },

    /** The sale and its price history from the server, for the details page; null after logout. */
    async loadDetail(
      id: string,
    ): Promise<{ sale: Sale; history: readonly SalePricePoint[] } | null> {
      const session = this.session;
      const isCurrent = epoch.guard();
      const dto = await ApiUtils.get<APISaleDetail>(`${ENDPOINT}/${encodeURIComponent(id)}`);
      if (!isCurrent() || this.session !== session) return null;
      return SaleMapper.mapDetail(dto);
    },

    setQuery(query: Partial<SalesQuery>): void {
      this.query = { ...this.query, ...query };
    },

    resetQuery(): void {
      this.query = { ...defaultSalesQuery(), sort: this.query.sort };
    },

    /** One sale opened; `firstSeenAt` covers a sale the stored list does not have. */
    markSeen(id: string, firstSeenAt?: number): void {
      const first = this.byId(id)?.firstSeenAt ?? firstSeenAt;
      if (first === undefined || first <= this.seen.watermark) return;
      if (idSet(this.seen.ids).has(id)) return;
      this.seen = Object.freeze({
        watermark: this.seen.watermark,
        ids: Object.freeze([...this.seen.ids, id]),
      });
      if (this.summary.newCount > 0) {
        this.summary = Object.freeze({ ...this.summary, newCount: this.summary.newCount - 1 });
      }
    },

    markAllSeen(): void {
      const latest = Math.max(
        this.seen.watermark,
        this.summary.latestFirstSeenAt ?? 0,
        latestFirstSeen(this.items) ?? 0,
      );
      if (latest === this.seen.watermark && this.seen.ids.length === 0) return;
      this.seen = Object.freeze({ watermark: latest, ids: NO_IDS });
      this.summary = Object.freeze({ ...this.summary, newCount: 0 });
    },
  },
});
