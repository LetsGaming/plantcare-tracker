import { markRaw, toRaw } from "vue";
import { isTimeout } from "@/shared/utils/requestErrors";

type WithId = { id: number | string };

/**
 * A copy-on-write list: `get` returns the current array, `set` commits a new
 * one. Arrays are never mutated, so a reference taken earlier stays valid.
 */
export interface ListAccess<T> {
  get: () => readonly T[];
  set: (next: T[]) => void;
}

/**
 * Freezes the items and marks the array raw so Vue neither wraps the list nor
 * its items. Lists are replaced wholesale, never edited in place.
 */
export const commitList = <T extends object>(items: T[]): T[] => {
  for (const item of items) if (!Object.isFrozen(item)) Object.freeze(item);
  return markRaw(items);
};

interface IdIndex<T> {
  length: number;
  byId: Map<number | string, T>;
}

const indexes = new WeakMap<object, IdIndex<unknown>>();

/**
 * Id to item map for one list identity, built on first use and cached by the
 * array reference (the length check only guards against a list edited in place).
 * The first item wins on duplicate ids, like `Array.find`.
 */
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

/** A new array with the item with the same id replaced, or appended when missing. */
export const upsertItem = <T extends WithId>(list: readonly T[], item: T): T[] => {
  const raw = toRaw(list) as readonly T[];
  const index = findPosition(raw, item.id);
  const next = raw.slice();
  if (index === -1) next.push(item);
  else next[index] = item;
  return next;
};

/** A new array without the item with this id; the same array when it is missing. */
export const removeItem = <T extends WithId>(list: readonly T[], id: number | string): T[] => {
  const raw = toRaw(list) as T[];
  const index = findPosition(raw, id);
  if (index === -1) return raw;
  const next = raw.slice();
  next.splice(index, 1);
  return next;
};

/**
 * A new array with the entry with `oldId` replaced by `item` (appended when
 * missing). When the id changed and another entry already carries the new id,
 * for example a refetch that landed first, that duplicate is dropped.
 */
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
  /** False once the session ended; a stale write neither commits nor rolls back. */
  isCurrent?: () => boolean;
  paint: () => void;
  request: () => Promise<R>;
  commit: (response: R) => void;
  rollback: () => void;
  /**
   * Runs when the request timed out, so the server may or may not have applied
   * it. It should refetch the truth; if it rejects, the write is rolled back.
   */
  onIndeterminate?: () => Promise<unknown>;
}

/**
 * Paints the expected state, sends the request and commits the response. A
 * failure rolls the paint back and rethrows; a timeout with `onIndeterminate`
 * keeps the paint and refetches instead.
 */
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
 * Optimistic upsert on a list. The expected item is painted immediately (give
 * creates a temporary negative id), the request runs, and `reconcile` swaps the
 * item for the server's version. On failure only this item is restored (or
 * removed), so concurrent changes to other items survive. Returns the raw
 * response.
 *
 * Every step commits a new array and a failure with no other change in between
 * puts the previous array reference back.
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

/**
 * Optimistic removal from a list; the item returns to its original position if
 * the request fails (the previous array reference itself when nothing else
 * changed meanwhile).
 */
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
