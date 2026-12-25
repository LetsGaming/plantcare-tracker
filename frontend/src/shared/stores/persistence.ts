import { toRaw } from "vue";
import type { PiniaPluginContext, StateTree } from "pinia";
import { rawSnapshot } from "./rawSnapshot";
import storageService, { type StorageArea } from "@/shared/services/general/StorageService";
import TokenUtils from "@/shared/utils/tokenUtils";
import Utils from "@/shared/utils/utils";

/** The stored envelope `{ data, timestamp, keepOnClear }` must not change, or existing caches are lost. */
export interface PersistEntry<S extends StateTree> {
  key: string;
  keepOnClear?: boolean;
  pick: (state: S) => unknown;
  apply(state: S, data: unknown, timestamp: number): void;
  allowExpired?: boolean;
  timestamp?: (state: S) => number | null;
  dirtyOn?: readonly string[];
  /** Compared with `Object.is`; an unchanged token skips the write. */
  version?: (state: S) => unknown;
}

export interface PersistOptions<S extends StateTree> {
  entries: PersistEntry<S>[];
  debounceMs?: number;
}

declare module "pinia" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  export interface DefineStoreOptionsBase<S extends StateTree, Store> {
    persist?: PersistOptions<S>;
  }

  export interface PiniaCustomProperties {
    $hydrate(keys?: readonly string[]): Promise<boolean>;
    $cancelPersist(): void;
    $persist(keys?: readonly string[]): void;
    $flushPersist(): void;
  }
}

type Entry = PersistEntry<StateTree>;

const DEFAULT_DEBOUNCE_MS = 250;

const areaOf = (entry: Entry): StorageArea => (entry.keepOnClear ? "kv" : "cache");

const flushers = new Set<() => void>();
let listeningForUnload = false;

const flushAll = (): void => {
  for (const flush of flushers) flush();
};

const listenForUnload = (): void => {
  if (listeningForUnload || typeof window === "undefined") return;
  listeningForUnload = true;
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
  });
};

const noPersistence = {
  $hydrate: async () => false,
  $cancelPersist: () => undefined,
  $persist: () => undefined,
  $flushPersist: () => undefined,
};

export const l2Persistence = ({ store, options }: PiniaPluginContext): void => {
  const persist = options.persist as PersistOptions<StateTree> | undefined;
  if (!persist) {
    Object.assign(store, noPersistence);
    return;
  }

  const entries: Entry[] = persist.entries;
  const debounceMs = persist.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const dirty = new Set<Entry>();
  const tokens = new Map<Entry, unknown>();
  // Entries without a timestamp hold settings: before storage is read the in-memory value is only a
  // default and must not overwrite a stored one.
  const hydrated = new Set<Entry>();
  const hydrating = new Map<string, Promise<boolean>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let suppressed = false;
  // Bumped by `$reset`, so work begun for the previous account writes nothing once it settles.
  let generation = 0;

  const rawState = (): StateTree => toRaw(store.$state);

  const select = (keys?: readonly string[]): Entry[] =>
    keys ? entries.filter((entry) => keys.includes(entry.key)) : entries;

  const rememberTokens = (): void => {
    const state = rawState();
    for (const entry of entries) if (entry.version) tokens.set(entry, entry.version(state));
  };
  rememberTokens();

  const cancelTimer = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const write = (entry: Entry, state: StateTree): void => {
    const userId = entry.keepOnClear ? undefined : TokenUtils.userIdSync();
    if (userId === null) return;
    const timestamp = entry.timestamp ? entry.timestamp(state) : Date.now();
    if (timestamp == null) return;
    if (!entry.timestamp && !hydrated.has(entry)) return;
    const token = entry.version?.(state);
    if (entry.version && tokens.has(entry) && Object.is(tokens.get(entry), token)) {
      dirty.delete(entry);
      return;
    }
    const data = rawSnapshot(entry.pick(state));
    dirty.delete(entry);
    if (entry.version) tokens.set(entry, token);
    storageService
      .set(
        entry.key,
        {
          data,
          keepOnClear: entry.keepOnClear ?? false,
          timestamp,
          ...(userId === undefined ? {} : { userId }),
        },
        areaOf(entry),
      )
      .catch((error: unknown) => {
        console.error(`Could not persist ${entry.key}`, error);
        if (entry.version && Object.is(tokens.get(entry), token)) tokens.delete(entry);
      });
  };

  const flush = (): void => {
    cancelTimer();
    if (dirty.size === 0) return;
    const state = rawState();
    for (const entry of [...dirty]) {
      try {
        write(entry, state);
      } catch (error) {
        console.error(`Could not persist ${entry.key}`, error);
      }
    }
  };

  const schedule = (): void => {
    cancelTimer();
    timer = setTimeout(flush, debounceMs);
  };

  const markEntries = (marked: Entry[]): void => {
    if (suppressed || marked.length === 0) return;
    for (const entry of marked) dirty.add(entry);
    schedule();
  };

  const markAfterAction = (name: string): void => {
    markEntries(entries.filter((entry) => !entry.dirtyOn || entry.dirtyOn.includes(name)));
  };

  store.$onAction(({ name, after, onError }) => {
    const started = generation;
    const settle = (): void => {
      if (started === generation) markAfterAction(name);
    };
    after(settle);
    onError(settle);
  }, true);

  const patch = store.$patch.bind(store) as (partialOrMutator: unknown) => void;
  store.$patch = ((partial: unknown) => {
    patch(partial);
    markEntries(entries);
  }) as typeof store.$patch;

  const hydrate = async (requested: Entry[]): Promise<boolean> => {
    const started = generation;
    const currentUser = TokenUtils.userIdSync();
    const stored = await Promise.all(
      requested.map(async (entry) => ({
        entry,
        value: await storageService.get<{ data: unknown; timestamp: number; userId?: number }>(
          entry.key,
          areaOf(entry),
        ),
      })),
    );
    if (started !== generation) return false;

    let applied = false;
    suppressed = true;
    try {
      for (const { entry, value } of stored) {
        hydrated.add(entry);
        if (!value || value.data == null) continue;
        if (!entry.keepOnClear && (currentUser === null || value.userId !== currentUser)) continue;
        if (!entry.allowExpired && Utils.isCacheExpired(value.timestamp)) continue;
        patch((state: StateTree) => entry.apply(state, value.data, value.timestamp));
        if (entry.version) tokens.set(entry, entry.version(rawState()));
        dirty.delete(entry);
        applied = true;
      }
    } finally {
      suppressed = false;
    }
    if (dirty.size > 0 && timer === undefined) schedule();
    return applied;
  };

  store.$hydrate = (keys?: readonly string[]) => {
    const requested = select(keys);
    const id = requested
      .map((entry) => entry.key)
      .sort()
      .join("\n");
    const joined = hydrating.get(id);
    if (joined) return joined;
    const running: Promise<boolean> = hydrate(requested).finally(() => {
      if (hydrating.get(id) === running) hydrating.delete(id);
    });
    hydrating.set(id, running);
    return running;
  };

  store.$cancelPersist = () => {
    cancelTimer();
    dirty.clear();
  };

  store.$persist = (keys?: readonly string[]) => markEntries(select(keys));

  store.$flushPersist = flush;

  // Nothing may be written back after a reset, or the next account finds an empty but "fresh" entry.
  const reset = store.$reset.bind(store);
  store.$reset = () => {
    generation++;
    store.$cancelPersist();
    hydrating.clear();
    suppressed = true;
    try {
      reset();
    } finally {
      suppressed = false;
    }
    hydrated.clear();
    rememberTokens();
  };

  const dispose = store.$dispose.bind(store);
  store.$dispose = () => {
    flushers.delete(flush);
    cancelTimer();
    dispose();
  };

  flushers.add(flush);
  listenForUnload();
};
