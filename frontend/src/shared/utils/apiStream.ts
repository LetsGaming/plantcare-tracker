import { epoch } from "./epoch";
import { RequestTimeoutError } from "./requestErrors";

const STREAM_IDLE_TIMEOUT_MS = 60_000;

export type StreamDone = { total?: number; status?: string };

type StreamCloseReason = "done" | "error" | "closed" | "aborted";

export interface StreamOptions {
  idleTimeoutMs?: number;
  requireDoneStatus?: boolean;
  onClose?: (reason: StreamCloseReason) => void;
}

interface StreamHandlers<T> {
  onMessage: (data: { data: T }) => void;
  onError?: (err: unknown) => void;
  onDone?: (doneData?: StreamDone) => void;
}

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

    // One listener for server `error` events and transport errors: `onerror` and
    // `addEventListener("error")` would both fire for the same failure.
    eventSource.addEventListener("error", (e: Event) => {
      if (closed) return;
      if (e instanceof MessageEvent && e.data) {
        try {
          const errData = JSON.parse(e.data);
          onError?.(errData);
        } catch {
          onError?.(e);
        }
      } else {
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
