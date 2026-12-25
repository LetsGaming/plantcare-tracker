import { ApiError, abortError, handleResponse } from "./apiError";
import { openStream, type StreamDone, type StreamOptions } from "./apiStream";
import {
  ensureFresh,
  handleNoAuth,
  setAuthBridge,
  untilAborted,
  type AuthBridge,
} from "./authRefresh";
import { RequestTimeoutError } from "./requestErrors";
import TokenUtils from "./tokenUtils";
import Utils from "./utils";
import { epoch, requestScope } from "./epoch";

/** Pre-computed API URL to eliminate repeated string concatenation logic */
const API_BASE_URL = Utils.getApiBaseUrl();

const GET_TIMEOUT_MS = 20_000;
const WRITE_TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;
const ETAG_CAPACITY = 200;

/** Result of a conditional GET whose ETag still matches: keep the data you have. */
export interface NotModified {
  readonly notModified: true;
}

const NOT_MODIFIED: NotModified = Object.freeze({ notModified: true as const });

interface GetOptions {
  /**
   * Sends If-None-Match from the last response for this exact URL (path plus
   * query) and resolves `NotModified` on 304. Opt in only when the caller
   * keeps its own copy of the last 200 body for that URL: the transport stores
   * the ETag, never the body.
   */
  conditional?: boolean;
}

/** Last ETag per URL, least recently used first. */
const etags = new Map<string, string>();

const rememberEtag = (url: string, etag: string): void => {
  etags.delete(url);
  etags.set(url, etag);
  if (etags.size > ETAG_CAPACITY) etags.delete(etags.keys().next().value as string);
};

epoch.onAbortAll(() => etags.clear());

const NO_REFRESH_ENDPOINTS = ["/auth/refresh-token", "/auth/login", "/auth/logout"];

// ── Headers ───────────────────────────────────────────────────────────────────

const getHeaders = (isFileUpload: boolean = false): Record<string, string> => {
  const token = TokenUtils.getTokenSync();
  const headers: Record<string, string> = {};

  if (!isFileUpload) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  return headers;
};

// ── Request engine ────────────────────────────────────────────────────────────

interface RequestConfig {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  endpoint: string;
  data?: unknown;
  isFileUpload?: boolean;
  signal?: AbortSignal;
  conditional?: boolean;
}

const timeoutFor = ({ method, isFileUpload }: RequestConfig): number => {
  if (isFileUpload) return UPLOAD_TIMEOUT_MS;
  return method === "GET" ? GET_TIMEOUT_MS : WRITE_TIMEOUT_MS;
};

const performRequest = async <T>(config: RequestConfig): Promise<T> => {
  const { method, endpoint, data, isFileUpload, signal, conditional } = config;
  const startEpoch = epoch.current();
  const scope = requestScope(timeoutFor(config), signal);
  const shouldSkipRefresh = NO_REFRESH_ENDPOINTS.some((e) => endpoint.startsWith(e));

  const requestFn = async (): Promise<Response> => {
    const headers = getHeaders(isFileUpload);
    const knownEtag = conditional ? etags.get(endpoint) : undefined;
    if (knownEtag) headers["If-None-Match"] = knownEtag;

    return fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      signal: scope.signal,
      credentials: "include",
      body: isFileUpload
        ? (data as FormData)
        : data !== undefined
          ? JSON.stringify(data)
          : undefined,
    });
  };

  try {
    if (!TokenUtils.isLoaded()) await TokenUtils.load();
    if (!shouldSkipRefresh) await untilAborted(ensureFresh(), scope.signal);

    let response = await requestFn();

    if (response.status === 401 && !shouldSkipRefresh) {
      // Only enter the refresh/teardown cycle if the request was actually
      // made while signed in. A 401 on an unauthenticated call (anything
      // fired while the user is still on the login screen) must never
      // trigger the token-clearing logout path: it would race and undo a
      // login happening at the same moment.
      if (TokenUtils.getTokenSync()) {
        response = await handleNoAuth(requestFn, scope, startEpoch);
      }
    }

    if (epoch.isStale(startEpoch)) throw abortError();
    if (conditional && response.status === 304) return NOT_MODIFIED as T;

    const result = (await handleResponse(response, scope.signal)) as T;
    if (epoch.isStale(startEpoch)) throw abortError();

    if (conditional) {
      const etag = response.headers?.get?.("etag");
      if (etag) rememberEtag(endpoint, etag);
    }
    return result;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (epoch.isStale(startEpoch)) throw abortError();
    if (scope.timedOut) throw new RequestTimeoutError();
    throw error;
  } finally {
    scope.dispose();
  }
};

// ── Public API ────────────────────────────────────────────────────────────────

function get<T>(endpoint: string, signal?: AbortSignal): Promise<T>;
function get<T>(
  endpoint: string,
  signal: AbortSignal | undefined,
  options: GetOptions & { conditional: true },
): Promise<T | NotModified>;
function get<T>(
  endpoint: string,
  signal?: AbortSignal,
  options?: GetOptions,
): Promise<T | NotModified> {
  return performRequest<T>({ method: "GET", endpoint, signal, conditional: options?.conditional });
}

/**
 * Global API Utility Service.
 * Provides a type-safe interface for RESTful communication and SSE streaming.
 */
const ApiUtils = {
  configureAuth(bridge: AuthBridge | null): void {
    setAuthBridge(bridge);
  },

  isApiError(error: unknown): error is ApiError {
    return error instanceof ApiError;
  },

  ensureFresh,
  get,

  post<T, R>(endpoint: string, data?: T): Promise<R> {
    return performRequest<R>({ method: "POST", endpoint, data });
  },

  upload<R>(endpoint: string, data: FormData): Promise<R> {
    return performRequest<R>({
      method: "POST",
      endpoint,
      data,
      isFileUpload: true,
    });
  },

  patchFile<R>(endpoint: string, data: FormData): Promise<R> {
    return performRequest<R>({
      method: "PATCH",
      endpoint,
      data,
      isFileUpload: true,
    });
  },

  put<T, R>(endpoint: string, data: T): Promise<R> {
    return performRequest<R>({ method: "PUT", endpoint, data });
  },

  patch<T, R>(endpoint: string, data: T): Promise<R> {
    return performRequest<R>({ method: "PATCH", endpoint, data });
  },

  delete<R>(endpoint: string, data?: unknown): Promise<R> {
    return performRequest<R>({ method: "DELETE", endpoint, data });
  },

  /**
   * Initializes a Server-Sent Events (SSE) stream.
   * Obtains a one-time ticket via POST /auth/ticket (no body required in V2),
   * then opens an EventSource with the ticket as a query parameter.
   *
   * @param endpoint     The streaming endpoint path (e.g. "/sales")
   * @param onMessage    Called for every default `message` event
   * @param onError      Called on stream errors
   * @param onDone       Called when the server emits the "done" event
   * @param options      See `StreamOptions`
   * @returns            A cleanup function that closes the EventSource
   *
   * A stream closed by its cleanup function or by the session epoch ending
   * calls neither `onDone` nor `onError`, only `options.onClose`.
   */
  async stream<T = unknown>(
    endpoint: string,
    onMessage: (data: { data: T }) => void,
    onError?: (err: unknown) => void,
    onDone?: (doneData?: StreamDone) => void,
    options: StreamOptions = {},
  ): Promise<() => void> {
    return openStream<T>(
      `${API_BASE_URL}${endpoint}`,
      // V2: POST /auth/ticket requires no request body
      () => this.post<null, { ticket: string }>("/auth/ticket"),
      { onMessage, onError, onDone },
      options,
    );
  },
};

export default ApiUtils;
export { ApiError };
export type { AuthBridge, StreamDone, StreamOptions };
