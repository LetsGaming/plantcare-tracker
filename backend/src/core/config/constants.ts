export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
} as const;

export const AUTH = {
  MAX_SESSIONS_PER_USER: 3,
  /** The guest account is shared by all visitors. */
  MAX_GUEST_SESSIONS: 1000,
  SSE_TICKET_TTL_MS: 60_000,
  /** Part of the frontend contract. */
  REFRESH_TOKEN_COOKIE: 'refreshToken',
  GUEST_REFRESH_COOKIE_MAX_AGE_MS: 60 * 60 * 1000,
} as const;

export const AUTH_RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  MAX_PER_IP: 50,
  MAX_PER_ACCOUNT: 10,
  /** Higher than MAX_PER_IP so that one address cannot lock the account. */
  MAX_PER_ACCOUNT_ANY_IP: 100,
  MAX_CREDENTIAL_CHANGES_PER_USER: 10,
} as const;

/** Endpoints that cost money or start outbound work. */
export const USER_RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  MAX_TICKETS: 60,
  MAX_AI_STREAMS: 20,
  MAX_RECOGNITION: 60,
  MAX_CARE_LINKS: 60,
} as const;

export const LIST = {
  DEFAULT_LIMIT: 30,
  MAX_LIMIT: 100,
  MAX_QUERY_LENGTH: 100,
  MAX_CURSOR_LENGTH: 512,
} as const;

export const NAME_MAX_LENGTH = 100;

export const SSE = {
  /** Heartbeats keep proxies from closing idle streams. */
  HEARTBEAT_INTERVAL_MS: 20_000,
  MAX_CHUNK_BYTES: 16_384,
  EVENT: {
    DONE: 'done',
    ERROR: 'error',
  },
} as const;
