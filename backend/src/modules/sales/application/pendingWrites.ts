import { STOP_WRITE_WAIT_MS } from './refreshTypes';

/** The writes in progress, so a shutdown can wait for them. */
export class PendingWrites {
  private readonly writes = new Set<Promise<unknown>>();

  async track<T>(write: Promise<T>): Promise<T> {
    this.writes.add(write);
    try {
      return await write;
    } finally {
      this.writes.delete(write);
    }
  }

  /** Waits for the writes in progress, for at most `STOP_WRITE_WAIT_MS`. */
  async settle(): Promise<void> {
    if (this.writes.size === 0) return;

    let bound: NodeJS.Timeout | undefined;
    const timeout = new Promise<void>((resolve) => {
      bound = setTimeout(resolve, STOP_WRITE_WAIT_MS);
      bound.unref();
    });
    await Promise.race([Promise.allSettled([...this.writes]), timeout]);
    clearTimeout(bound);
  }
}
