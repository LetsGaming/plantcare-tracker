import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";
import { abortError } from "./apiError";
import type { RequestScope } from "./epoch";
import { RefreshError } from "./requestErrors";
import TokenUtils from "./tokenUtils";

const REFRESH_MARGIN_MS = 60_000;
const PROACTIVE_REFRESH_SPACING_MS = 10_000;

/** Settles like `promise`, or rejects with an AbortError as soon as `signal` aborts. */
export const untilAborted = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
};

/** What the transport needs from the session; registered once at startup. */
export interface AuthBridge {
  /** Gets a new access token in up to `retryCount` attempts; rejects when the session cannot be renewed. */
  refresh(retryCount?: number): Promise<unknown>;
  /** Tears the local session down after a failed refresh. */
  onAuthFailure(): Promise<void>;
}

let authBridge: AuthBridge | null = null;

export const setAuthBridge = (bridge: AuthBridge | null): void => {
  authBridge = bridge;
};

const requireAuthBridge = (): AuthBridge => {
  if (!authBridge) throw new Error("ApiUtils: no auth bridge configured");
  return authBridge;
};

let freshInflight: Promise<void> | null = null;
let lastProactiveRefreshAt = 0;

/**
 * Renews the access token when under a minute remains, in a single attempt.
 * Concurrent callers share one refresh; a failure is left to the 401 path of
 * the request.
 */
export const ensureFresh = (): Promise<void> => {
  if (freshInflight) return freshInflight;
  const expiresAt = TokenUtils.expiresAt();
  const now = Date.now();
  if (
    !authBridge ||
    !TokenUtils.getTokenSync() ||
    expiresAt === null ||
    expiresAt - now > REFRESH_MARGIN_MS ||
    now - lastProactiveRefreshAt < PROACTIVE_REFRESH_SPACING_MS
  ) {
    return Promise.resolve();
  }
  lastProactiveRefreshAt = now;
  freshInflight = authBridge
    .refresh(1)
    .then(
      () => undefined,
      () => undefined,
    )
    .finally(() => {
      freshInflight = null;
    });
  return freshInflight;
};

/** The epoch whose session was already torn down after a failed refresh. */
let tornDownEpoch = -1;

export const handleNoAuth = async (
  requestFn: () => Promise<Response>,
  scope: RequestScope,
  startEpoch: number,
): Promise<Response> => {
  const bridge = requireAuthBridge();
  try {
    await untilAborted(bridge.refresh(), scope.signal);
  } catch (error) {
    // A timeout, a caller abort or a logout ended the request: the session is fine.
    if (scope.signal.aborted) throw error;
    // Only a rejected refresh token proves the session is dead. A network
    // failure or a server error keeps the session for the next attempt.
    if (!(error instanceof RefreshError && error.rejected)) throw error;
    const msg = localizationService.t(
      "auth.session_expired",
      undefined,
      "Session expired. Please log in again.",
    );
    // Concurrent 401s of one session share a single teardown and toast.
    if (tornDownEpoch === startEpoch) throw new Error(msg);
    tornDownEpoch = startEpoch;
    // Local teardown only: the refresh just failed, so the session is
    // already dead server-side; a POST /logout would be a no-op. The
    // full logout() here used to clear a token that a parallel login had
    // just stored and then reloaded the page mid-login.
    await bridge.onAuthFailure();
    ToastService.showError(msg);
    throw new Error(msg);
  }
  return requestFn();
};
