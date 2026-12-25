/**
 * Keyset-paged list state. Small owned lists load completely (`loadAll`); public lists page on the
 * server (`loadFirst`, `loadMore`, `setQuery`). Persist each list with `pagedPersistEntry`.
 */

import { toRaw } from "vue";
import { commitList } from "./optimistic";
import {
  LOAD_ALL_PAGE_SIZE,
  PAGE_SIZE,
  collectPages,
  isNotModified,
  type FetchPage,
  type FetchedPage,
  type PageQuery,
} from "./pageRequest";
import { commitFirstPage, type PagedState } from "./pagedState";

export * from "./pageRequest";
export { pagedPersistEntry, pagedState, type PagedState, type PersistedPage } from "./pagedState";

const UNCONDITIONAL_NOT_MODIFIED = "Not Modified answered an unconditional request.";

export interface PagedOptions {
  isCurrent?: () => boolean;
}

const isCurrent = (options?: PagedOptions): boolean => options?.isCurrent?.() ?? true;

const sameQuery = (a: PageQuery, b: PageQuery): boolean => a.q === b.q && a.sort === b.sort;

interface Inflight {
  first?: { seq: number; promise: Promise<void> };
  more?: { seq: number; promise: Promise<void> };
  all?: { seq: number; promise: Promise<void>; live: () => boolean };
}

const inflight = new WeakMap<object, Inflight>();

// Pinia's `$reset` merges a fresh state into the existing object and sets `requestSeq` back to 0,
// so sequences come from one counter: a number is never reused by a later request.
let lastSeq = 0;
const nextSeq = (target: PagedState<object>): number => (target.requestSeq = ++lastSeq);

const inflightOf = (target: object): Inflight => {
  const key = toRaw(target);
  let entry = inflight.get(key);
  if (!entry) inflight.set(key, (entry = {}));
  return entry;
};

const settleDropped = <T extends object>(target: PagedState<T>, seq: number): void => {
  if (target.requestSeq !== seq) return;
  target.status = target.items.length > 0 ? "ready" : "idle";
  target.loadingMore = false;
  const running = inflightOf(target);
  if (running.first?.seq === seq) running.first = undefined;
};

const runFirst = async <T extends object>(
  target: PagedState<T>,
  fetchPage: FetchPage<T>,
  seq: number,
  options?: PagedOptions,
): Promise<void> => {
  const stillCurrent = () => target.requestSeq === seq && isCurrent(options);
  const request = (conditional: boolean) =>
    fetchPage({
      limit: PAGE_SIZE,
      cursor: null,
      q: target.query.q,
      sort: target.query.sort,
      conditional,
    });
  target.status = "loading";
  target.loadingMore = false;
  try {
    let page = await request(target.fetchedAt !== null);
    if (!stillCurrent()) return settleDropped(target, seq);
    if (isNotModified(page) && target.fetchedAt === null) {
      page = await request(false);
      if (!stillCurrent()) return settleDropped(target, seq);
      if (isNotModified(page)) throw new Error(UNCONDITIONAL_NOT_MODIFIED);
    }
    if (isNotModified(page)) {
      target.fetchedAt = Date.now();
      target.status = "ready";
      target.refreshFailed = false;
      return;
    }
    commitFirstPage(target, page);
  } catch (error) {
    if (!stillCurrent()) return settleDropped(target, seq);
    target.status = target.items.length > 0 ? "ready" : "error";
    target.refreshFailed = target.items.length > 0;
    throw error;
  }
};

export const loadFirst = <T extends object>(
  target: PagedState<T>,
  fetchPage: FetchPage<T>,
  options?: PagedOptions,
): Promise<void> => {
  const seq = nextSeq(target);
  const promise = runFirst(target, fetchPage, seq, options);
  inflightOf(target).first = { seq, promise };
  return promise;
};

export const loadMore = <T extends object>(
  target: PagedState<T>,
  fetchPage: FetchPage<T>,
  options?: PagedOptions,
): Promise<void> => {
  const running = inflightOf(target);
  if (running.more && running.more.seq === target.requestSeq) return running.more.promise;
  const cursor = target.nextCursor;
  if (cursor === null || target.status === "loading") return Promise.resolve();

  const seq = target.requestSeq;
  const stillCurrent = () =>
    target.requestSeq === seq && target.nextCursor === cursor && isCurrent(options);

  target.loadingMore = true;
  const promise = (async () => {
    try {
      const page = await fetchPage({
        limit: PAGE_SIZE,
        cursor,
        q: target.query.q,
        sort: target.query.sort,
        conditional: false,
      });
      if (!stillCurrent() || isNotModified(page)) return;
      target.items = commitList([...target.items, ...page.items]);
      target.nextCursor = page.next_cursor;
    } catch (error) {
      if (stillCurrent()) throw error;
    } finally {
      if (target.requestSeq === seq) target.loadingMore = false;
      if (running.more?.seq === seq) running.more = undefined;
    }
  })();
  running.more = { seq, promise };
  return promise;
};

export const loadAll = <T extends object>(
  target: PagedState<T>,
  fetchPage: FetchPage<T>,
  options?: PagedOptions,
): Promise<void> => {
  const running = inflightOf(target);
  if (running.all && running.all.seq === target.requestSeq && running.all.live()) {
    return running.all.promise;
  }

  const seq = nextSeq(target);
  const stillCurrent = () => target.requestSeq === seq && isCurrent(options);

  target.status = "loading";
  const promise = (async () => {
    try {
      let unchanged = false;
      const collected = await collectPages<T, FetchedPage<T>>(async (cursor) => {
        const page = await fetchPage({
          limit: LOAD_ALL_PAGE_SIZE,
          cursor,
          q: "",
          sort: target.defaultSort,
          conditional: false,
        });
        if (!stillCurrent()) return null;
        if (!isNotModified(page)) return page;
        if (cursor === null && target.fetchedAt !== null) {
          unchanged = true;
          return null;
        }
        throw new Error(UNCONDITIONAL_NOT_MODIFIED);
      });
      if (!collected) {
        if (unchanged) {
          target.status = "ready";
          target.refreshFailed = false;
        } else settleDropped(target, seq);
        return;
      }

      target.query = { q: "", sort: target.defaultSort };
      commitFirstPage(target, {
        items: collected.items,
        next_cursor: null,
        total: collected.first.total ?? collected.items.length,
      });
    } catch (error) {
      if (!stillCurrent()) return settleDropped(target, seq);
      target.status = target.items.length > 0 ? "ready" : "error";
      target.refreshFailed = target.items.length > 0;
      throw error;
    } finally {
      if (running.all?.seq === seq) running.all = undefined;
    }
  })();
  running.all = { seq, promise, live: stillCurrent };
  return promise;
};

export const setQuery = <T extends object>(
  target: PagedState<T>,
  query: Partial<PageQuery>,
  fetchPage: FetchPage<T>,
  options?: PagedOptions,
): Promise<void> => {
  const next: PageQuery = {
    q: (query.q ?? target.query.q).trim(),
    sort: query.sort === undefined ? target.query.sort : query.sort,
  };
  const pending = inflightOf(target).first;
  if (sameQuery(next, target.query)) {
    if (target.status === "loading" && pending?.seq === target.requestSeq) return pending.promise;
    if (target.status === "ready") return Promise.resolve();
  }
  target.query = next;
  target.items = commitList([]);
  target.nextCursor = null;
  target.total = null;
  target.fetchedAt = null;
  return loadFirst(target, fetchPage, options);
};

/** A response started before a change must not commit and mark old data fresh. */
export const invalidateInFlight = <T extends object>(target: PagedState<T>): void => {
  nextSeq(target);
  target.loadingMore = false;
  if (target.status === "loading") target.status = target.items.length > 0 ? "ready" : "idle";
  inflight.delete(toRaw(target));
};

export const reset = <T extends object>(target: PagedState<T>): void => {
  nextSeq(target);
  target.items = commitList([]);
  target.nextCursor = null;
  target.total = null;
  target.query = { q: "", sort: target.defaultSort };
  target.status = "idle";
  target.loadingMore = false;
  target.fetchedAt = null;
  target.refreshFailed = false;
  target.firstPage = null;
  inflight.delete(toRaw(target));
};
