import { markRaw, toRaw } from "vue";
import { isTimeout } from "@/shared/utils/requestErrors";

type WithId = { id: number | string };

/** Arrays are never mutated, so a reference taken earlier stays valid. */
export interface ListAccess<T> {
  get: () => readonly T[];
  set: (next: T[]) => void;
}

/** Raw, so Vue wraps neither the list nor its items. */
export const commitList = <T extends object>(items: T[]): T[] => {
  for (const item of items) if (!Object.isFrozen(item)) Object.freeze(item);
  return markRaw(items);
};

interface IdIndex<T> {
  length: number;
  byId: Map<number | string, T>;
}

const indexes = new WeakMap<object, IdIndex<unknown>>();

/** Cached by array reference; the length check guards against a list edited in place. */
export const idIndexOf = <T extends WithId>(list: readonly T[]): Map<number | string, T> => {
  const raw = toRaw(list) as readonly T[];
  const cached = indexes.get(raw) as IdIndex<T> | undefined;
  if (cached && cached.length === raw.length) return cached.byId;
  const byId = new Map<number | string, T>();
  for (const item of raw) if (!byId.has(item.id)) byId.set(item.id, item);
  indexes.set(raw, { length: raw.length, byId });
  return byId;
};

const findPosition = <T extends WithId>(list: readonly T[], id: number | string): number =>
  list.findIndex((item) => item.id === id);

export const upsertItem = <T extends WithId>(list: readonly T[], item: T): T[] => {
  const raw = toRaw(list) as readonly T[];
  const index = findPosition(raw, item.id);
  const next = raw.slice();
  if (index === -1) next.push(item);
  else next[index] = item;
  return next;
};

export const removeItem = <T extends WithId>(list: readonly T[], id: number | string): T[] => {
  const raw = toRaw(list) as T[];
  const index = findPosition(raw, id);
  if (index === -1) return raw;
  const next = raw.slice();
  next.splice(index, 1);
  return next;
};

/** Drops a duplicate that already carries the new id, for example from a refetch that landed first. */
export const replaceItem = <T extends WithId>(
  list: readonly T[],
  oldId: number | string,
  item: T,
): T[] => {
  const raw = toRaw(list) as readonly T[];
  const index = findPosition(raw, oldId);
  const next = raw.slice();
  if (index === -1) next.push(item);
  else next[index] = item;
  if (item.id === oldId) return next;
  return next.filter((entry) => entry === item || entry.id !== item.id);
};

export interface OptimisticWrite<R> {
  isCurrent?: () => boolean;
  paint: () => void;
  request: () => Promise<R>;
  commit: (response: R) => void;
  rollback: () => void;
  onIndeterminate?: () => Promise<unknown>;
}

/** A failure rolls the paint back and rethrows. A timeout with `onIndeterminate` keeps it and refetches. */
export const optimisticWrite = async <R>({
  isCurrent = () => true,
  paint,
  request,
  commit,
  rollback,
  onIndeterminate,
}: OptimisticWrite<R>): Promise<R> => {
  paint();
  try {
    const response = await request();
    if (isCurrent()) commit(response);
    return response;
  } catch (error) {
    if (!isCurrent()) throw error;
    if (onIndeterminate && isTimeout(error)) {
      try {
        await onIndeterminate();
      } catch {
        rollback();
      }
    } else {
      rollback();
    }
    throw error;
  }
};

export interface OptimisticOptions {
  onIndeterminate?: () => Promise<unknown>;
}

/**
 * On failure only this item is restored, so concurrent changes to other items survive. Creates need a
 * temporary negative id.
 */
export function optimisticUpsert<T extends WithId, R>(
  list: ListAccess<T>,
  optimisticItem: T,
  request: () => Promise<R>,
  reconcile: (response: R) => T,
  options: OptimisticOptions = {},
): Promise<R> {
  const before = list.get();
  const existing = idIndexOf(before).get(optimisticItem.id);
  let painted: readonly T[];
  return optimisticWrite({
    paint: () => {
      list.set(upsertItem(before, optimisticItem));
      painted = list.get();
    },
    request,
    commit: (response) => list.set(replaceItem(list.get(), optimisticItem.id, reconcile(response))),
    rollback: () => {
      if (list.get() === painted) {
        list.set(before as T[]);
      } else if (existing) {
        list.set(upsertItem(list.get(), existing));
      } else {
        list.set(removeItem(list.get(), optimisticItem.id));
      }
    },
    onIndeterminate: options.onIndeterminate,
  });
}

export function optimisticRemove<T extends WithId, R>(
  list: ListAccess<T>,
  itemId: number | string,
  request: () => Promise<R>,
  options: OptimisticOptions = {},
): Promise<R> {
  const before = list.get();
  const item = idIndexOf(before).get(itemId);
  if (item === undefined) return request();
  const index = (toRaw(before) as readonly T[]).indexOf(item);
  const removed = removeItem(before, itemId);
  return optimisticWrite({
    paint: () => list.set(removed),
    request,
    commit: () => undefined,
    rollback: () => {
      if (list.get() === removed) {
        list.set(before as T[]);
      } else if (!idIndexOf(list.get()).has(itemId)) {
        const next = (toRaw(list.get()) as readonly T[]).slice();
        next.splice(Math.min(index, next.length), 0, item);
        list.set(next);
      }
    },
    onIndeterminate: options.onIndeterminate,
  });
}
