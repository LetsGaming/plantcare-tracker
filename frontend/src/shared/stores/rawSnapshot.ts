import { toRaw } from "vue";

const isPlainObject = (value: object): boolean => {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** A structured-cloneable copy without reactive proxies, at any depth. */
export const rawSnapshot = (value: unknown): unknown => {
  if (value === null || typeof value !== "object") return value;
  const raw = toRaw(value);
  if (Array.isArray(raw)) return raw.map(rawSnapshot);
  if (import.meta.env.DEV && (raw instanceof Map || raw instanceof Set)) {
    throw new Error("Persisted state must not contain a Map or Set");
  }
  if (!isPlainObject(raw)) return raw;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    copy[key] = rawSnapshot((raw as Record<string, unknown>)[key]);
  }
  return copy;
};
