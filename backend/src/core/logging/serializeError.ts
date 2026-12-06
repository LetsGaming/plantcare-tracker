/** Pull every useful field out of an unknown thrown value into a plain object. */
export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const out: Record<string, unknown> = {
      errorType: err.constructor.name,
      message: err.message,
      stack: err.stack,
    };
    // better-sqlite3 / SQLite-specific fields
    const e = err as Error & { code?: string; offset?: number };
    if (e.code) out['sqliteCode'] = e.code;
    if (e.offset) out['sqliteOffset'] = e.offset;
    return out;
  }
  // Thrown non-Error values (rare, but defensible)
  return { thrownValue: String(err) };
}
