import type { OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { SSE } from '../config';

const openStreams = new Set<SseManager>();

export const closeAllStreams = async (message?: Record<string, unknown>): Promise<void> => {
  await Promise.allSettled([...openStreams].map((stream) => stream.end(message)));
};

export const openStreamCount = (): number => openStreams.size;

export class SseManager {
  private readonly sentIds = new Set<string>();
  private totalSent = 0;
  private readonly heartbeat: ReturnType<typeof setInterval>;
  private readonly maxChunkSize: number;

  constructor(
    private readonly res: ServerResponse,
    inheritedHeaders: OutgoingHttpHeaders = {},
    maxChunkSize: number = SSE.MAX_CHUNK_BYTES,
  ) {
    this.maxChunkSize = maxChunkSize;
    res.writeHead(200, {
      ...inheritedHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    this.heartbeat = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': heartbeat\n\n');
      }
    }, SSE.HEARTBEAT_INTERVAL_MS);
    openStreams.add(this);
  }

  async sendUnique<T>(items: T[], idKey: keyof T): Promise<void> {
    const unique = items.filter((item) => {
      const id = String(item[idKey]);
      if (id && !this.sentIds.has(id)) {
        this.sentIds.add(id);
        return true;
      }
      return false;
    });

    if (unique.length > 0) {
      this.totalSent += unique.length;
      await this.chunkAndSend(unique);
    }
  }

  async send<T>(data: T): Promise<void> {
    await this.emit(JSON.stringify(data));
  }

  async end(finalMessage?: Record<string, unknown>): Promise<void> {
    const stats = finalMessage ?? { total: this.totalSent };
    clearInterval(this.heartbeat);
    openStreams.delete(this);
    if (this.res.destroyed || this.res.writableEnded) return;
    this.res.write(`event: ${SSE.EVENT.DONE}\ndata: ${JSON.stringify(stats)}\n\n`);
    return new Promise((resolve) => {
      this.res.once('finish', resolve);
      this.res.once('close', resolve);
      this.res.end();
    });
  }

  fail(message: string): void {
    clearInterval(this.heartbeat);
    openStreams.delete(this);
    if (this.res.writableEnded) return;
    this.res.write(`event: ${SSE.EVENT.ERROR}\ndata: ${JSON.stringify({ message })}\n\n`);
    this.res.end();
  }

  dispose(): void {
    clearInterval(this.heartbeat);
    this.untrack();
  }

  untrack(): void {
    openStreams.delete(this);
  }

  /** A frame stays within maxChunkSize unless a single item exceeds it. */
  private async chunkAndSend<T>(dataArray: T[]): Promise<void> {
    let batch: string[] = [];
    let batchBytes = 0;

    for (const item of dataArray) {
      const json = JSON.stringify(item);
      const itemBytes = Buffer.byteLength(json, 'utf8');

      if (batch.length > 0 && batchBytes + 1 + itemBytes > this.maxChunkSize) {
        await this.emit(`[${batch.join(',')}]`);
        batch = [];
        batchBytes = 0;
      }

      batchBytes += batch.length === 0 ? 2 + itemBytes : 1 + itemBytes;
      batch.push(json);
    }

    if (batch.length > 0) {
      await this.emit(`[${batch.join(',')}]`);
    }
  }

  /** Also resolve on `close`: a disconnected client never drains. */
  private emit(json: string): Promise<void> {
    const { res } = this;
    if (res.destroyed || res.writableEnded) return Promise.resolve();

    return new Promise((resolve) => {
      const canWrite = res.write(`data: ${json}

`);
      (res as ServerResponse & { flush?: () => void }).flush?.();

      if (canWrite) {
        process.nextTick(resolve);
        return;
      }
      if (res.destroyed) {
        resolve();
        return;
      }
      const done = () => {
        res.off('drain', done);
        res.off('close', done);
        resolve();
      };
      res.once('drain', done);
      res.once('close', done);
    });
  }
}
