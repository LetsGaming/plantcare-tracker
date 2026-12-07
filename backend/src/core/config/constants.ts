/**
 * core/config/constants.ts
 *
 * Cross-cutting configuration values that were previously inlined as
 * magic numbers and strings across the codebase. Module-specific
 * constants (image processing sizes, AI cache keys, etc.) live inside
 * their module — this file only holds values shared by more than one
 * layer or module.
 *
 * Error status codes intentionally do NOT live here: each AppError
 * subclass owns its own HTTP status (see core/errors/AppError.ts).
 * HTTP_STATUS below covers success codes only, which controllers
 * assign directly.
 */

// ── HTTP success codes (error codes live in the AppError hierarchy) ──────────

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
} as const;

// ── Authentication & sessions ─────────────────────────────────────────────────

export const AUTH = {
  /** Maximum concurrent sessions kept per regular user. */
  MAX_SESSIONS_PER_USER: 3,
  /** Upper bound for concurrent guest sessions (the guest account is shared). */
  MAX_GUEST_SESSIONS: 1000,
  /** Lifetime of a one-time SSE ticket. */
  SSE_TICKET_TTL_MS: 60_000,
  /** Cookie name used on the wire, shared with the frontend contract. */
  REFRESH_TOKEN_COOKIE: 'refreshToken',
  /** Guest sessions are short-lived by design. */
  GUEST_REFRESH_COOKIE_MAX_AGE_MS: 60 * 60 * 1000,
} as const;

export const AUTH_RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  /** Requests per window from a single IP across all auth endpoints. */
  MAX_PER_IP: 50,
  /** Requests per window against a single account from one IP. */
  MAX_PER_ACCOUNT: 10,
  /** Requests per window against a single account from all IPs. Above MAX_PER_IP so one address cannot lock the account. */
  MAX_PER_ACCOUNT_ANY_IP: 100,
  /** Profile changes and account deletions per user per window. */
  MAX_CREDENTIAL_CHANGES_PER_USER: 10,
} as const;

/** Per-user limits on endpoints that cost money or start outbound work. */
export const USER_RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  /** SSE tickets issued per user per window. */
  MAX_TICKETS: 60,
  /** AI care guide streams per user per window. */
  MAX_AI_STREAMS: 20,
  /** Snapshot matches, and separately confirms, per user per window. */
  MAX_RECOGNITION: 60,
} as const;

// ── List endpoints (keyset pagination) ────────────────────────────────────────

export const LIST = {
  DEFAULT_LIMIT: 30,
  MAX_LIMIT: 100,
  /** Longest accepted search term after trimming. */
  MAX_QUERY_LENGTH: 100,
  /** Longest accepted encoded cursor; real cursors are far shorter. */
  MAX_CURSOR_LENGTH: 512,
} as const;

/** Longest accepted name or species of a plant, substrate or component. */
export const NAME_MAX_LENGTH = 100;

// ── Server-Sent Events─────────────────────────────────────────────────────────

export const SSE = {
  /** Comment-line heartbeat interval keeping proxies from closing idle streams. */
  HEARTBEAT_INTERVAL_MS: 20_000,
  /** Upper bound for a single data frame before batches are split. */
  MAX_CHUNK_BYTES: 16_384,
  /** Named events of the shared stream lifecycle (see core/sse). */
  EVENT: {
    DONE: 'done',
    ERROR: 'error',
  },
} as const;
