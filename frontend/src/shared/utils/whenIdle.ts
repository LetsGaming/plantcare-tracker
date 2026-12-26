const IDLE_TIMEOUT_MS = 2000;

/** Runs the task once the browser is idle, at the latest after the timeout. */
export const whenIdle = <T>(task: () => T | Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const run = () => {
      try {
        Promise.resolve(task()).then(resolve, reject);
      } catch (error) {
        reject(error);
      }
    };
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(run, { timeout: IDLE_TIMEOUT_MS });
    } else setTimeout(run, IDLE_TIMEOUT_MS);
  });
