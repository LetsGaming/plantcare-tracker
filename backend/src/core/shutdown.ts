/**
 * core/shutdown.ts
 *
 * Graceful shutdown flow with injectable dependencies. Event streams end
 * first, because app.close() waits for open connections. Docker sends SIGKILL
 * after `stop_grace_period` (30 s), so the force-exit timer fires earlier.
 */

export const FORCE_EXIT_MS = 25_000;

export interface ShutdownDeps {
  closeStreams: (message?: Record<string, unknown>) => Promise<void>;
  closeApp: () => Promise<void>;
  stopMaintenance: () => Promise<void>;
  releaseResources: () => Promise<void>;
  exit: (code: number) => void;
  setTimer: (callback: () => void, ms: number) => { unref: () => unknown };
  log: { debug: (message: string) => void; error: (message: string) => void };
}

export const createShutdownHandler = (deps: ShutdownDeps) => {
  let shuttingDown = false;

  return (signal: string): void => {
    if (shuttingDown) {
      deps.log.debug(`${signal}: shutdown already in progress`);
      return;
    }
    shuttingDown = true;
    deps.log.debug(`${signal}: shutting down gracefully...`);

    const finish = (): void => void deps.releaseResources().then(() => deps.exit(0));
    const run = async (): Promise<void> => {
      await deps.closeStreams({ status: 'shutdown' });
      await Promise.all([deps.stopMaintenance(), deps.closeApp()]);
    };
    void run().then(finish, finish);

    deps
      .setTimer(() => {
        deps.log.error('Forced shutdown after timeout');
        void deps
          .releaseResources()
          .catch(() => undefined)
          .then(() => deps.exit(1));
      }, FORCE_EXIT_MS)
      .unref();
  };
};
