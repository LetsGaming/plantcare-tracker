import { epoch } from "./epoch";
import { RequestTimeoutError } from "./requestErrors";

const STREAM_IDLE_TIMEOUT_MS = 60_000;

export type StreamDone = { total?: number; status?: string };

/** Why a stream ended: its `done` event, an error, the caller's cleanup, or the session ending. */
type StreamCloseReason = "done" | "error" | "closed" | "aborted";

export interface StreamOptions {
  /** Silence after which the stream fails (default 60 s). */
  idleTimeoutMs?: number;
  /** Treat a `done` event without a JSON `status` as a failed stream. */
  requireDoneStatus?: boolean;
  /** Called once when the stream closes for any reason, after `onDone` or `onError`. */
  onClose?: (reason: StreamCloseReason) => void;
}

interface StreamHandlers<T> {
  onMessage: (data: { data: T }) => void;
  onError?: (err: unknown) => void;
  onDone?: (doneData?: StreamDone) => void;
}

/** Fetches a ticket, opens an EventSource on `url` with it and returns the cleanup function. */
export const openStream = async <T>(
  url: string,
  requestTicket: () => Promise<{ ticket: string }>,
  { onMessage, onError, onDone }: StreamHandlers<T>,
  options: StreamOptions,
): Promise<() => void> => {
  const idleTimeoutMs = options.idleTimeoutMs ?? STREAM_IDLE_TIMEOUT_MS;
  const startEpoch = epoch.current();
  try {
    const { ticket } = await requestTicket();

    if (!ticket) throw new Error("SSE Ticket Missing");
    if (epoch.isStale(startEpoch)) {
      options.onClose?.("aborted");
      return () => {};
    }

    const separator = url.includes("?") ? "&" : "?";
    const ticketUrl = `${url}${separator}ticket=${encodeURIComponent(ticket)}`;

    const eventSource = new EventSource(ticketUrl, { withCredentials: true });
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const cleanup = (reason: StreamCloseReason) => {
      if (closed) return;
      closed = true;
      clearTimeout(idleTimer);
      stopListening?.();
      if (eventSource.readyState !== eventSource.CLOSED) {
        eventSource.close();
      }
      options.onClose?.(reason);
    };

    // Server heartbeats are comment lines the EventSource never surfaces, so
    // only real frames count as activity.
    const armIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        onError?.(new RequestTimeoutError());
        cleanup("error");
      }, idleTimeoutMs);
    };
    const stopListening = epoch.onAbortAll(() => cleanup("aborted"));
    armIdleTimer();

    eventSource.onmessage = (e) => {
      if (closed) return;
      armIdleTimer();
      try {
        if (!e.data) return;
        onMessage({ data: JSON.parse(e.data) });
      } catch (err) {
        console.error("SSE Parse Error:", err);
        onError?.(err);
      }
    };

    // V2 "done" event carries { total: number } (sales) or { status: "completed" } (more-info)
    eventSource.addEventListener("done", (e: MessageEvent) => {
      if (closed) return;
      let doneData: StreamDone | undefined;
      try {
        doneData = e.data ? JSON.parse(e.data) : undefined;
      } catch {
        doneData = undefined;
      }
      if (options.requireDoneStatus && typeof doneData?.status !== "string") {
        onError?.(new Error("The stream ended with an invalid completion payload."));
        cleanup("error");
        return;
      }
      onDone?.(doneData);
      cleanup("done");
    });

    // Single "error" listener that handles both server-sent "error" events
    // (MessageEvent with data) and connection-level transport errors (Event).
    // Using one handler prevents double-invocation since EventSource.onerror
    // and addEventListener("error") both fire for the same connection failure.
    eventSource.addEventListener("error", (e: Event) => {
      if (closed) return;
      if (e instanceof MessageEvent && e.data) {
        // Server-sent named "error" event carrying a payload
        try {
          const errData = JSON.parse(e.data);
          onError?.(errData);
        } catch {
          onError?.(e);
        }
      } else {
        // Connection-level transport error (network drop, server closed),
        // reported at once whether or not the browser already gave up.
        onError?.(e);
      }
      cleanup("error");
    });

    return () => cleanup("closed");
  } catch (err) {
    if (epoch.isStale(startEpoch)) return () => {};
    console.error("SSE Initialization Error:", err);
    onError?.(err);
    options.onClose?.("error");
    return () => {};
  }
};
