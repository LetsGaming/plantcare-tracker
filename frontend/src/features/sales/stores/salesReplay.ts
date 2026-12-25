import { markRaw } from "vue";
import SaleMapper from "@/features/sales/mapping/SaleMapping";
import { countNew, prunedSeen, type SalesState } from "@/features/sales/stores/salesState";
import { epoch } from "@/shared/stores/resource";
import { startStream } from "@/shared/stores/streamRun";

const PROGRESSIVE_COMMIT_MS = 250;

/** One replay of the stored sales, committed into `store` while it is the active run. */
export const replaySales = (store: SalesState, endpoint: string): Promise<void> => {
  const before = store.items;
  const receivedIds = new Set<string>();
  const built: Sale[] = [];
  let latestFirst: number | null = null;
  const progressive = before.length === 0;
  const refreshedAt = store.summary.refreshedAt;
  const isCurrent = epoch.guard();
  let lastPublish = Number.NEGATIVE_INFINITY;
  let pending: ReturnType<typeof setTimeout> | undefined;
  const run = markRaw({});
  store.activeRun = run;
  store.streaming = true;

  const isActive = () => store.activeRun === run && isCurrent();
  const stopPublishing = () => {
    if (pending !== undefined) clearTimeout(pending);
    pending = undefined;
  };

  const publish = () => {
    pending = undefined;
    if (!isActive()) {
      streamRun.stop();
      return;
    }
    lastPublish = Date.now();
    store.items = markRaw(built.slice());
  };
  const publishSoon = () => {
    if (!progressive || pending !== undefined) return;
    const wait = lastPublish + PROGRESSIVE_COMMIT_MS - Date.now();
    if (wait <= 0) publish();
    else pending = setTimeout(publish, wait);
  };

  const streamRun = startStream<unknown>({
    endpoint,
    isActive,
    onMessage: (data) => {
      let added = false;
      for (const sale of SaleMapper.convertToSales(data as APISale[])) {
        if (receivedIds.has(sale.id)) continue;
        receivedIds.add(sale.id);
        built.push(sale);
        if (latestFirst === null || sale.firstSeenAt > latestFirst) latestFirst = sale.firstSeenAt;
        added = true;
      }
      if (added) publishSoon();
    },
    onDone: (done) => {
      if (typeof done?.total === "number" && done.total !== built.length) {
        console.warn(`Sales replay received ${built.length} of ${done.total} sales`);
      }
      const items = markRaw(built);
      const now = Date.now();
      const seen = prunedSeen(store.seen, items);
      if (seen !== store.seen) store.seen = seen;
      store.summary = Object.freeze({
        total: items.length,
        newCount: countNew(items, seen),
        refreshedAt: store.summary.refreshedAt,
        listRefreshedAt: refreshedAt,
        latestFirstSeenAt: latestFirst ?? store.summary.latestFirstSeenAt,
      });
      store.items = items;
      store.fetchedAt = now;
      store.status = "ready";
      store.activeRun = null;
      store.streaming = false;
    },
    onSettled: (outcome) => {
      stopPublishing();
      if (outcome === "done" || store.activeRun !== run) return;
      store.activeRun = null;
      store.streaming = false;
      store.items = before;
    },
  });
  return streamRun.promise;
};
