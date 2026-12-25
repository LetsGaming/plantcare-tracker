/**
 * stores/paged.ts
 *
 * Keyset-paged list state for Options API stores. A store spreads
 * `pagedState()` into its state (or nests it, e.g. `public: pagedState()`) and
 * calls the helpers from its actions with that state object as the target.
 *
 * Owned data (own plants, own substrates, the component catalogue) is small
 * and searched on the client: load it with `loadAll`. Foreign data (public
 * plants and substrates) is paged on the server: `loadFirst`, `loadMore`, and
 * `setQuery` for search and sort.
 *
 * Persistence: declare one entry with `pagedPersistEntry`. Mode "all" stores
 * the whole list (`version: s => s.items`, the copy-on-write list reference).
 * Mode "firstPage" stores only the first page of the default query
 * (`version: s => s.firstPage`, replaced only when such a page is committed),
 * so searching, sorting or scrolling never rewrites the snapshot.
 *
 *   persist: { entries: [pagedPersistEntry("plants_public", (s) => s.public, "firstPage")] }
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
  /** False once the session that started the request ended; the result is then dropped. */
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

/** Leaves the loading status of a request the session ended, unless a newer request owns it. */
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

/**
 * Loads the first page of the current query, replacing the list. Every call
 * starts a new request sequence, so a response to an earlier call is dropped.
 * The request is conditional only while a first page of this query is committed.
 */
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

/** Appends the next page; a no-op at the end of the list or while a first page loads. */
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

/**
 * Loads every page (100 per request) and commits the whole list once.
 * Concurrent callers share one run. Requests are never conditional.
 */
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

/**
 * Switches search or sort: resets paging and loads the first page. Asking for
 * the query that is already loading shares that request; a response to an
 * older query is dropped.
 */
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

/**
 * Drops every request in flight for this list without touching its items, so a
 * response that was started before a change cannot commit and mark old data fresh.
 * A loading status falls back to what the list holds.
 */
export const invalidateInFlight = <T extends object>(target: PagedState<T>): void => {
  nextSeq(target);
  target.loadingMore = false;
  if (target.status === "loading") target.status = target.items.length > 0 ? "ready" : "idle";
  inflight.delete(toRaw(target));
};

/** Back to the initial state; responses still in flight are dropped. */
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
