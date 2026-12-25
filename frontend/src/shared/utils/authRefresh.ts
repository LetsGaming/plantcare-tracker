import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";
import { abortError } from "./apiError";
import type { RequestScope } from "./epoch";
import { RefreshError } from "./requestErrors";
import TokenUtils from "./tokenUtils";

const REFRESH_MARGIN_MS = 60_000;
const PROACTIVE_REFRESH_SPACING_MS = 10_000;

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

export interface AuthBridge {
  refresh(retryCount?: number): Promise<unknown>;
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
    if (scope.signal.aborted) throw error;
    // Only a rejected refresh token proves the session is dead. A network
    // failure or a server error keeps the session for the next attempt.
    if (!(error instanceof RefreshError && error.rejected)) throw error;
    const msg = localizationService.t(
      "auth.session_expired",
      undefined,
      "Session expired. Please log in again.",
    );
    if (tornDownEpoch === startEpoch) throw new Error(msg);
    tornDownEpoch = startEpoch;
    // Local teardown only: a full logout() can clear a token a parallel login just stored and reload the
    // page mid-login.
    await bridge.onAuthFailure();
    ToastService.showError(msg);
    throw new Error(msg);
  }
  return requestFn();
};
