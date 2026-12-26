export const LOOKUP_TTL_MS = 3_600_000;

/** Keeps one loaded value, such as a lookup table, for a lifetime. A failed load is not kept. */
export const cachedLookup = <T>(
  load: () => Promise<T>,
  ttlMs: number = LOOKUP_TTL_MS,
  now: () => number = Date.now,
): (() => Promise<T>) => {
  let entry: { value: T; expiresAt: number } | null = null;

  return async () => {
    const time = now();
    if (entry && entry.expiresAt > time) return entry.value;
    const value = await load();
    entry = { value, expiresAt: time + ttlMs };
    return value;
  };
};
