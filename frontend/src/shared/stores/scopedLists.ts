import ApiUtils from "@/shared/utils/apiUtils";
import { useSessionStore } from "@/features/account/stores/session";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { commitList, idIndexOf, removeItem, upsertItem, type ListAccess } from "./optimistic";
import { commitTracked, journaled, replaying, type Journal, type ListEdit } from "./journal";
import {
  isNotModified,
  loadAll,
  loadFirst,
  loadMore,
  mapPage,
  pageSearchParams,
  setQuery,
  type ApiPage,
  type FetchPage,
  type PagedState,
} from "./paged";
import { coalesced, epoch, isStale, type ResourceStatus } from "./resource";

type Item = { id: number } & object;

export interface PagedFetcherConfig<D, T extends object> {
  endpoint: string;
  resourceKey: string;
  map: (raw: D) => T;
  extra?: () => Record<string, string | number>;
  finish?: (items: T[]) => T[];
}

export const pagedFetcher =
  <D, T extends object>(config: PagedFetcherConfig<D, T>): FetchPage<T> =>
  async (params) => {
    const path = `${config.endpoint}?${pageSearchParams(params, config.extra?.())}`;
    const request = params.conditional
      ? ApiUtils.get<ApiPage<D>>(path, undefined, { conditional: true })
      : ApiUtils.get<ApiPage<D>>(path);
    const page = await handleRequest(request, config.resourceKey);
    if (isNotModified(page)) return page;
    const mapped = mapPage(page, config.map);
    return config.finish ? { ...mapped, items: config.finish(mapped.items) } : mapped;
  };

/** Created per action: once the session ends, a late rollback must not write the old account's item back. */
export const trackedAccess = <T extends Item>(target: PagedState<T>): ListAccess<T> => {
  const isCurrent = epoch.guard();
  return {
    get: () => target.items,
    set: (next) => {
      if (isCurrent()) commitTracked(target, next);
    },
  };
};

export const replacing =
  <T extends Item>(item: T): ListEdit<T> =>
  (list) =>
    idIndexOf(list).has(item.id) ? upsertItem(list, item) : null;

export const removing =
  <T extends Item>(id: number): ListEdit<T> =>
  (list) =>
    idIndexOf(list).has(id) ? removeItem(list, id) : null;

export const editPublic = <T extends Item>(target: PagedState<T>, edit: ListEdit<T>): void => {
  const before = target.items;
  const next = edit(before);
  if (next) commitTracked(target, next);
  const first = target.firstPage;
  if (!first) return;
  const sharesItems = first.items === before;
  const firstNext = sharesItems ? next : edit(first.items);
  if (!firstNext) return;
  target.firstPage = Object.freeze({
    ...first,
    items: sharesItems ? target.items : commitList(firstNext),
  });
};

export const editMine = <T extends Item>(target: PagedState<T>, edit: ListEdit<T>): void => {
  const next = edit(target.items);
  if (next) commitTracked(target, next);
};

export const leavePublic = <T extends Item>(target: PagedState<T>, id: number): void => {
  const inList = idIndexOf(target.items).has(id);
  const first = target.firstPage;
  const inFirst = first !== null && idIndexOf(first.items).has(id);
  editPublic(target, removing<T>(id));
  if (inList && target.total !== null) target.total = Math.max(0, target.total - 1);
  const after = target.firstPage;
  if (inFirst && after && after.total !== null) {
    target.firstPage = Object.freeze({ ...after, total: Math.max(0, after.total - 1) });
  }
};

export const syncPublicMembership = <T extends Item & { isPublic: boolean }>(
  target: PagedState<T>,
  item: T,
): void => {
  if (!item.isPublic) {
    leavePublic(target, item.id);
  } else if (!idIndexOf(target.items).has(item.id)) {
    target.fetchedAt = 0;
  }
};

export const replayOwned =
  <T extends Item>(target: PagedState<T>) =>
  (journal: Journal<T>): void =>
    editMine(target, replaying(journal, true));

export const replayPublic =
  <T extends Item>(target: PagedState<T>) =>
  (journal: Journal<T>): void =>
    editPublic(target, replaying(journal, false));

const MAX_LOAD_ATTEMPTS = 2;

export interface EnsureListConfig<T extends Item> {
  owner: object;
  key: string;
  target: PagedState<T>;
  force: boolean;
  hydrate: () => Promise<boolean>;
  load: (isCurrent: () => boolean) => Promise<void>;
  replay: (journal: Journal<T>) => void;
}

const isFresh = (target: { status: ResourceStatus; fetchedAt: number | null }): boolean =>
  target.status === "ready" && !isStale(target.fetchedAt);

/** A load dropped because the list was invalidated meanwhile runs once more. */
export const ensureList = <T extends Item>(config: EnsureListConfig<T>): Promise<void> => {
  const { owner, key, target, force } = config;
  if (!force && isFresh(target)) return Promise.resolve();
  return coalesced(owner, key, async (isCurrent) => {
    if (
      !force &&
      target.status === "idle" &&
      target.fetchedAt === null &&
      (await config.hydrate()) &&
      !isStale(target.fetchedAt)
    ) {
      return;
    }
    for (let attempt = 0; attempt < MAX_LOAD_ATTEMPTS; attempt += 1) {
      if (!isCurrent()) return;
      await journaled(target, isCurrent, () => config.load(isCurrent), config.replay);
      if (!isStale(target.fetchedAt) || target.status === "loading") return;
    }
  });
};

export type ListScope = "mine" | "public";

interface ScopedStore<T extends Item> {
  mine: PagedState<T>;
  public: PagedState<T>;
  $hydrate: (keys: string[]) => Promise<boolean>;
}

export interface ScopedListConfig<T extends Item> {
  mineKey: string;
  publicKey: string;
  fetch: (scope: ListScope, target: PagedState<T>) => FetchPage<T>;
}

/** Declared without `this`, so components can take these actions through `mapActions`. */
export interface ScopedListActions {
  ensureMine(options?: { force?: boolean }): Promise<void>;
  ensurePublic(options?: { force?: boolean }): Promise<void>;
  ensureLoaded(options?: { force?: boolean }): Promise<void>;
  setPublicQuery(q: string): Promise<void>;
  loadMorePublic(): Promise<void>;
}

export const scopedListActions = <T extends Item>({
  mineKey,
  publicKey,
  fetch,
}: ScopedListConfig<T>): ScopedListActions => ({
  ensureMine(this: ScopedStore<T>, { force = false }: { force?: boolean } = {}): Promise<void> {
    if (useSessionStore().isGuest) return Promise.resolve();
    return ensureList({
      owner: this,
      key: mineKey,
      target: this.mine,
      force,
      hydrate: () => this.$hydrate([mineKey]),
      load: (isCurrent) => loadAll(this.mine, fetch("mine", this.mine), { isCurrent }),
      replay: replayOwned(this.mine),
    });
  },

  ensurePublic(this: ScopedStore<T>, { force = false }: { force?: boolean } = {}): Promise<void> {
    return ensureList({
      owner: this,
      key: publicKey,
      target: this.public,
      force,
      hydrate: () => this.$hydrate([publicKey]),
      load: (isCurrent) => loadFirst(this.public, fetch("public", this.public), { isCurrent }),
      replay: replayPublic(this.public),
    });
  },

  ensureLoaded(
    this: { ensureMine: (options: { force?: boolean }) => Promise<void> },
    options: { force?: boolean } = {},
  ): Promise<void> {
    return this.ensureMine(options);
  },

  setPublicQuery(this: ScopedStore<T>, q: string): Promise<void> {
    const isCurrent = epoch.guard();
    return journaled(
      this.public,
      isCurrent,
      () => setQuery(this.public, { q }, fetch("public", this.public), { isCurrent }),
      replayPublic(this.public),
    );
  },

  loadMorePublic(this: ScopedStore<T>): Promise<void> {
    return loadMore(this.public, fetch("public", this.public), { isCurrent: epoch.guard() });
  },
});
