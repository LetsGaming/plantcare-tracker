import storageService from "@/shared/services/general/StorageService";

const TOKEN_KEY = "authToken";

let token: string | null = null;
let expiresAtMs: number | null = null;
let userId: number | null = null;
let loaded = false;
let loading: Promise<string | null> | null = null;

export const decodeJwtPayload = (token: string): Record<string, unknown> => {
  const bytes = Uint8Array.from(
    atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    (c) => c.charCodeAt(0),
  );
  return JSON.parse(new TextDecoder().decode(bytes));
};

const decodeClaims = (value: string | null): Record<string, unknown> | null => {
  if (!value) return null;
  try {
    return decodeJwtPayload(value);
  } catch {
    return null;
  }
};

/**
 * A new token is anchored to receipt time plus lifetime, so a skewed device clock cannot misjudge it.
 * A stored token has no receipt time and uses `exp`.
 */
const expiryOf = (claims: Record<string, unknown> | null, receivedNow: boolean): number | null => {
  if (!claims) return null;
  const { exp, iat } = claims;
  if (typeof exp !== "number") return null;
  if (receivedNow && typeof iat === "number") return Date.now() + (exp - iat) * 1000;
  return exp * 1000;
};

const remember = (value: string | null, receivedNow: boolean): void => {
  const claims = decodeClaims(value);
  token = value;
  expiresAtMs = expiryOf(claims, receivedNow);
  userId = typeof claims?.id === "number" ? claims.id : null;
  loaded = true;
};

/** Storage is touched only on hydrate, set and clear, never per request. */
const TokenUtils = {
  isLoaded(): boolean {
    return loaded;
  },

  getTokenSync(): string | null {
    return token;
  },

  expiresAt(): number | null {
    return expiresAtMs;
  },

  userIdSync(): number | null {
    return userId;
  },

  load(): Promise<string | null> {
    if (loaded) return Promise.resolve(token);
    loading ??= storageService
      .get<string>(TOKEN_KEY)
      .then((stored) => {
        if (!loaded) remember(stored, false);
        return token;
      })
      .finally(() => {
        loading = null;
      });
    return loading;
  },

  async setToken(value: string): Promise<void> {
    remember(value, true);
    await storageService.set(TOKEN_KEY, value);
  },

  async clearToken(): Promise<void> {
    remember(null, false);
    await storageService.remove(TOKEN_KEY);
  },

  forget(): void {
    token = null;
    expiresAtMs = null;
    userId = null;
    loaded = false;
    loading = null;
  },
};

export default TokenUtils;
