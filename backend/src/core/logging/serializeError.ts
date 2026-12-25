export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const out: Record<string, unknown> = {
      errorType: err.constructor.name,
      message: err.message,
      stack: err.stack,
    };
    const e = err as Error & { code?: string; offset?: number };
    if (e.code) out['sqliteCode'] = e.code;
    if (e.offset) out['sqliteOffset'] = e.offset;
    return out;
  }
  return { thrownValue: String(err) };
}
