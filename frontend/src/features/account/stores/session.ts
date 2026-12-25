import { defineStore, type Pinia } from "pinia";
import ApiUtils from "@/shared/utils/apiUtils";
import TokenUtils, { decodeJwtPayload } from "@/shared/utils/tokenUtils";
import storageService from "@/shared/services/general/StorageService";
import ToastService from "@/shared/services/general/ToastService";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { clearRuntimeCaches } from "@/pwa";
import { pinia as appPinia, resetAllStores } from "@/shared/stores/pinia";
import { epoch } from "@/shared/stores/resource";
import { requestAccessToken } from "@/features/account/stores/refreshRequest";

const ROLE = { admin: "admin", guest: "guest" } as const satisfies Record<string, UserRole>;
const BASE_ENDPOINT = "/auth";
const LOGGED_OUT_KEY = "logged_out";
const RESOURCE_KEY = "auth.title";
const SESSION_SIGNAL_KEY = "plantcare.session";

const decodeToken = (token: string | null): AuthToken | null => {
  if (!token) return null;
  try {
    const payload = decodeJwtPayload(token);
    return { id: payload.id, username: payload.username, role: payload.role } as AuthToken;
  } catch (error) {
    console.error("Error decoding token:", error);
    return null;
  }
};

/**
 * One refresh at a time per session epoch: concurrent callers share the
 * in-flight promise, but a caller of a newer epoch never joins an older one.
 */
let inflightRefresh: { promise: Promise<string>; epoch: number } | null = null;

/**
 * Synchronous first step of every local session end: no request, stream or
 * token of the old account survives past this call, even before its storage
 * writes settle.
 */
const endSessionLocally = (): Promise<void> => {
  epoch.abortAll();
  resetAllStores();
  return TokenUtils.clearToken();
};

/**
 * Tells the other tabs of this browser that the session ended. The timestamp
 * makes every write a new value, so the `storage` event fires each time.
 */
const signalLogout = (): void => {
  try {
    localStorage.setItem(SESSION_SIGNAL_KEY, JSON.stringify({ event: "logout", at: Date.now() }));
  } catch {
    // Storage blocked or full: the other tabs keep their session until their own 401.
  }
};

/** Where to send the user once the local session is gone; set by the app shell. */
let redirectToLogin: (() => Promise<void>) | null = null;

export const setLoginRedirect = (redirect: (() => Promise<void>) | null): void => {
  redirectToLogin = redirect;
};

export const useSessionStore = defineStore("session", {
  state: () => ({
    token: null as string | null,
    hydrated: false,
  }),

  getters: {
    identity: (state): AuthToken | null => decodeToken(state.token),
    isAuthenticated: (state): boolean => !!state.token,
    username(): string {
      return this.identity?.username ?? "";
    },
    role(): UserRole | null {
      return this.identity?.role ?? null;
    },
    userId(): number {
      return this.identity?.id ?? -1;
    },
    isAdmin(): boolean {
      return this.role === ROLE.admin;
    },
    isGuest(): boolean {
      return this.role === ROLE.guest;
    },
  },

  actions: {
    /** Loads the persisted token once. */
    async hydrate(): Promise<void> {
      if (this.hydrated) return;
      this.token = await TokenUtils.load();
      this.hydrated = true;
    },

    async storeToken(token: string): Promise<void> {
      this.token = token;
      this.hydrated = true;
      await TokenUtils.setToken(token);
    },

    async register(data: RegisterData) {
      return handleRequest(
        ApiUtils.post(`${BASE_ENDPOINT}/register`, data),
        RESOURCE_KEY,
        "auth.registration_failed",
      );
    },

    async login(data: LoginData): Promise<LoginResponse> {
      const response = (await handleRequest(
        ApiUtils.post(`${BASE_ENDPOINT}/login`, data),
        RESOURCE_KEY,
        "auth.login_failed",
      )) as LoginResponse;
      await this.storeToken(response.accessToken);
      await storageService.remove(LOGGED_OUT_KEY);
      return response;
    },

    async guestLogin(): Promise<LoginResponse> {
      const response = (await handleRequest(
        ApiUtils.post(`${BASE_ENDPOINT}/login/guest`, null),
        RESOURCE_KEY,
        "auth.failed_guest",
      )) as LoginResponse;
      await this.storeToken(response.accessToken);
      await storageService.remove(LOGGED_OUT_KEY);
      return response;
    },

    /** Ends the session on the server (best effort), then locally. */
    async logout(): Promise<void> {
      try {
        await ApiUtils.post(`${BASE_ENDPOINT}/logout`, null);
      } catch (error) {
        console.error("Server logout error:", error);
        ToastService.showError({
          key: "auth.logout_failed",
          fallback: "Could not reach the server. You are logged out on this device only.",
        });
      } finally {
        await this.localLogout();
      }
    },

    /** Drops every trace of the account from memory and storage and leaves the app. */
    async localLogout(): Promise<void> {
      signalLogout();
      try {
        await endSessionLocally();
        await storageService.clear();
        await storageService.set(LOGGED_OUT_KEY, true);
        await clearRuntimeCaches();
      } catch (error) {
        console.error("Local logout did not finish:", error);
      } finally {
        this.token = null;
        this.hydrated = true;
        await redirectToLogin?.();
      }
    },

    /**
     * Ends this tab's session after another tab logged out. Storage is shared
     * and the other tab already cleared it, so nothing is written or sent.
     */
    async endSessionFromOtherTab(): Promise<void> {
      if (!this.token) return;
      try {
        epoch.abortAll();
        resetAllStores();
        TokenUtils.forget();
      } catch (error) {
        console.error("Ending the session after another tab logged out failed:", error);
      } finally {
        this.token = null;
        this.hydrated = true;
        await redirectToLogin?.();
      }
    },

    /**
     * Exchanges the refresh cookie for a new access token. Concurrent calls
     * share one request. A rejected refresh token (401) is final; other
     * failures are retried.
     */
    refresh(retryCount = 3): Promise<string> {
      const current = epoch.current();
      if (inflightRefresh?.epoch === current) return inflightRefresh.promise;
      const promise: Promise<string> = this.requestNewToken(retryCount).finally(() => {
        if (inflightRefresh?.promise === promise) inflightRefresh = null;
      });
      inflightRefresh = { promise, epoch: current };
      return promise;
    },

    requestNewToken(retryCount: number): Promise<string> {
      return requestAccessToken(`${BASE_ENDPOINT}/refresh-token`, retryCount, (token) =>
        this.storeToken(token),
      );
    },

    /** True when a token exists or one can be obtained from the refresh cookie. */
    async ensureAuthenticated(): Promise<boolean> {
      await this.hydrate();
      if (!this.token && !(await storageService.get(LOGGED_OUT_KEY))) {
        await this.refresh(1).catch(() => null);
      }
      return this.isAuthenticated;
    },

    async editProfile(data: EditProfile) {
      return handleRequest(
        ApiUtils.patch(`${BASE_ENDPOINT}/me`, data),
        "profile.title",
        "profile.update_failed",
      );
    },

    async deleteProfile(currentPassword: string) {
      const response = await handleRequest(
        ApiUtils.delete(`${BASE_ENDPOINT}/me`, { currentPassword }),
        "profile.title",
        "profile.delete_failed",
      );
      try {
        // Stop and reset everything first so no late action re-persists into the wipe.
        const tokenCleared = endSessionLocally();
        // Full wipe including keepOnClear data: the account is gone.
        await Promise.all([tokenCleared, storageService.clearAll()]);
      } catch (error) {
        console.error("Wiping local data after deleting the account failed:", error);
      } finally {
        await this.localLogout();
      }
      return response;
    },
  },
});

let resumeListenersAttached = false;
let listenerPinia: Pinia | null = null;
let lastSignalAt = 0;

const onVisibilityChange = (): void => {
  if (document.visibilityState === "visible") void ApiUtils.ensureFresh();
};

const onOnline = (): void => {
  void ApiUtils.ensureFresh();
};

const onStorage = (event: StorageEvent): void => {
  if (event.key !== SESSION_SIGNAL_KEY || !event.newValue || !listenerPinia) return;
  let signal: { event?: unknown; at?: unknown };
  try {
    signal = JSON.parse(event.newValue);
  } catch {
    return;
  }
  if (signal.event !== "logout" || typeof signal.at !== "number" || signal.at <= lastSignalAt) {
    return;
  }
  lastSignalAt = signal.at;
  void useSessionStore(listenerPinia).endSessionFromOtherTab();
};

/** Lets the transport renew and tear down the session without importing the store. */
export const connectSessionToTransport = (pinia: Pinia): void => {
  ApiUtils.configureAuth({
    refresh: (retryCount?: number) => useSessionStore(pinia).refresh(retryCount),
    onAuthFailure: () => useSessionStore(pinia).localLogout(),
  });
  listenerPinia = pinia;
  if (resumeListenersAttached || typeof document === "undefined") return;
  resumeListenersAttached = true;
  lastSignalAt = Date.now();
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("online", onOnline);
  window.addEventListener("storage", onStorage);
};

import.meta.hot?.dispose(() => {
  if (!resumeListenersAttached) return;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  window.removeEventListener("online", onOnline);
  window.removeEventListener("storage", onStorage);
  resumeListenersAttached = false;
  listenerPinia = null;
});

/** The signed-in user's id for code that has no component context; -1 when signed out. */
export const currentUserId = (): number => useSessionStore(appPinia).userId;
