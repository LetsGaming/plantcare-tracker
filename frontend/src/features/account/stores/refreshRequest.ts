import Utils from "@/shared/utils/utils";
import { RefreshError } from "@/shared/utils/requestErrors";
import { epoch, requestScope } from "@/shared/stores/resource";

const REFRESH_RETRY_DELAY_MS = 1000;
const REFRESH_TIMEOUT_MS = 20_000;

/** Asks `endpoint` for a new access token and hands it to `storeToken`, retrying all but a 401. */
export const requestAccessToken = async (
  endpoint: string,
  retryCount: number,
  storeToken: (token: string) => Promise<void>,
): Promise<string> => {
  const url = `${Utils.getApiBaseUrl()}${endpoint}`;
  const startEpoch = epoch.current();

  for (let attempt = 1; attempt <= retryCount; attempt++) {
    const scope = requestScope(REFRESH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        signal: scope.signal,
      });

      if (response.status === 401) throw new RefreshError("Refresh token expired", true);

      if (!response.ok) {
        let message = `HTTP ${response.status}`;
        try {
          const body = await response.json();
          message =
            body?.error?.message ||
            (typeof body?.error === "string" ? body.error : undefined) ||
            body?.message ||
            message;
        } catch {
          // Non-JSON body: keep the HTTP status message
        }
        throw new RefreshError(message);
      }

      const accessToken = (await response.json()).data?.accessToken;
      if (!accessToken) throw new RefreshError("Invalid response structure");

      if (epoch.isStale(startEpoch)) throw new DOMException("Refresh superseded.", "AbortError");
      await storeToken(accessToken);
      return accessToken;
    } catch (error) {
      const final = attempt === retryCount || (error instanceof RefreshError && error.rejected);
      if (final || epoch.isStale(startEpoch)) throw error;
      await new Promise((resolve) => setTimeout(resolve, REFRESH_RETRY_DELAY_MS));
      if (epoch.isStale(startEpoch)) throw error;
    } finally {
      scope.dispose();
    }
  }
  throw new RefreshError("Refresh failed");
};
