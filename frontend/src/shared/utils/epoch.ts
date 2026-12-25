let epochValue = 0;
let epochController = new AbortController();
const abortListeners = new Set<() => void>();

/** Bumped when an account ends. Work started in an older epoch must not commit its result. */
export const epoch = {
  current: (): number => epochValue,
  isStale: (captured: number): boolean => captured !== epochValue,
  guard(): () => boolean {
    const started = epochValue;
    return () => started === epochValue;
  },
  signal: (): AbortSignal => epochController.signal,
  abortAll(): number {
    epochValue += 1;
    const ended = epochController;
    epochController = new AbortController();
    ended.abort();
    for (const listener of [...abortListeners]) listener();
    return epochValue;
  },
  onAbortAll(listener: () => void): () => void {
    abortListeners.add(listener);
    return () => {
      abortListeners.delete(listener);
    };
  },
};

export interface RequestScope {
  signal: AbortSignal;
  readonly timedOut: boolean;
  dispose(): void;
}

export const requestScope = (timeoutMs: number, callerSignal?: AbortSignal): RequestScope => {
  const controller = new AbortController();
  const sources = [callerSignal, epoch.signal()].filter((s): s is AbortSignal => !!s);
  let timedOut = false;
  const abort = () => controller.abort();

  for (const source of sources) {
    if (source.aborted) controller.abort();
    else source.addEventListener("abort", abort, { once: true });
  }
  const timer = setTimeout(() => {
    if (controller.signal.aborted) return;
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    get timedOut() {
      return timedOut;
    },
    dispose() {
      clearTimeout(timer);
      for (const source of sources) source.removeEventListener("abort", abort);
    },
  };
};
