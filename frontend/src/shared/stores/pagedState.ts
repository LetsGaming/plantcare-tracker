import { markRaw } from "vue";
import type { StateTree } from "pinia";
import { commitList } from "./optimistic";
import type { FetchedPage, PageQuery } from "./pageRequest";
import type { PersistEntry } from "./persistence";
import type { ResourceStatus } from "./resource";

export interface PersistedPage<T extends object> {
  items: T[];
  nextCursor: string | null;
  total: number | null;
  fetchedAt: number;
}

export interface PagedState<T extends object> {
  items: T[];
  nextCursor: string | null;
  total: number | null;
  query: PageQuery;
  defaultSort: string | null;
  status: ResourceStatus;
  loadingMore: boolean;
  fetchedAt: number | null;
  refreshFailed: boolean;
  /** Bumped by every first-page load and reset; a response from an older sequence is dropped. */
  requestSeq: number;
  firstPage: Readonly<PersistedPage<T>> | null;
}

export const pagedState = <T extends object>(defaultSort: string | null = null): PagedState<T> => ({
  items: markRaw([]) as T[],
  nextCursor: null,
  total: null,
  query: { q: "", sort: defaultSort },
  defaultSort,
  status: "idle",
  loadingMore: false,
  fetchedAt: null,
  refreshFailed: false,
  requestSeq: 0,
  firstPage: null,
});

const isDefaultQuery = (target: PagedState<object>): boolean =>
  target.query.q === "" && target.query.sort === target.defaultSort;

export const commitFirstPage = <T extends object>(
  target: PagedState<T>,
  page: FetchedPage<T>,
): void => {
  const fetchedAt = Date.now();
  target.items = commitList(page.items.slice());
  target.nextCursor = page.next_cursor;
  target.total = page.total ?? null;
  target.fetchedAt = fetchedAt;
  target.status = "ready";
  target.refreshFailed = false;
  if (isDefaultQuery(target)) {
    target.firstPage = Object.freeze({
      items: target.items,
      nextCursor: target.nextCursor,
      total: target.total,
      fetchedAt,
    });
  }
};

const applyPage = <T extends object>(
  target: PagedState<T>,
  data: PersistedPage<T>,
  timestamp: number,
): void => {
  if (!Array.isArray(data?.items)) return;
  if (target.fetchedAt !== null && target.fetchedAt >= timestamp) return;
  target.items = commitList(data.items);
  target.nextCursor = data.nextCursor;
  target.total = data.total;
  target.query = { q: "", sort: target.defaultSort };
  target.fetchedAt = timestamp;
  target.status = "ready";
  target.firstPage = Object.freeze({ ...data, items: target.items, fetchedAt: timestamp });
};

export const pagedPersistEntry = <S extends StateTree, T extends object>(
  key: string,
  select: (state: S) => PagedState<T>,
  mode: "all" | "firstPage",
  extra: Partial<Pick<PersistEntry<S>, "dirtyOn" | "keepOnClear">> = {},
): PersistEntry<S> =>
  mode === "all"
    ? {
        ...extra,
        key,
        version: (state) => select(state).items,
        timestamp: (state) => (select(state).status === "ready" ? select(state).fetchedAt : null),
        pick: (state): PersistedPage<T> => {
          const target = select(state);
          return {
            items: target.items,
            nextCursor: null,
            total: target.total,
            fetchedAt: target.fetchedAt ?? 0,
          };
        },
        apply: (state, data: PersistedPage<T>, timestamp) =>
          applyPage(select(state), data, timestamp),
      }
    : {
        ...extra,
        key,
        version: (state) => select(state).firstPage,
        timestamp: (state) => select(state).firstPage?.fetchedAt ?? null,
        pick: (state) => select(state).firstPage,
        apply: (state, data: PersistedPage<T>, timestamp) =>
          applyPage(select(state), data, timestamp),
      };
