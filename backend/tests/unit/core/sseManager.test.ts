import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SseManager,
  closeAllStreams,
  createSseEndpoint,
  openStreamCount,
} from '../../../src/core/sse';
import { asType } from '../../helpers/fakes';

class FakeResponse extends EventEmitter {
  writableEnded = false;
  writableFinished = false;
  destroyed = false;
  writeHead = vi.fn();
  write = vi.fn(() => false);
  end = vi.fn();

  disconnect(): void {
    this.destroyed = true;
    this.emit('close');
  }
}

const asResponse = (res: FakeResponse) => asType<ServerResponse>(res);

describe('SseManager backpressure', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves a pending write when the client disconnects instead of draining', async () => {
    const res = new FakeResponse();
    const sse = new SseManager(asResponse(res));

    let settled = false;
    const pending = sse.sendUnique([{ id: 'a' }], 'id').then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(res.listenerCount('drain')).toBe(1);
    expect(res.listenerCount('close')).toBe(1);

    res.disconnect();
    await pending;

    expect(settled).toBe(true);
    expect(res.listenerCount('drain')).toBe(0);
    expect(res.listenerCount('close')).toBe(0);
    sse.dispose();
  });

  it('resolves a pending write on drain and removes the close listener', async () => {
    const res = new FakeResponse();
    const sse = new SseManager(asResponse(res));

    const pending = sse.sendUnique([{ id: 'a' }], 'id');
    res.emit('drain');
    await pending;

    expect(res.listenerCount('close')).toBe(0);
    sse.dispose();
  });

  it('does not write to a destroyed response', async () => {
    const res = new FakeResponse();
    const sse = new SseManager(asResponse(res));
    res.destroyed = true;

    await sse.sendUnique([{ id: 'a' }], 'id');

    expect(res.write).not.toHaveBeenCalled();
    sse.dispose();
  });

  it('lets the endpoint reach dispose and clear the heartbeat after a disconnect under backpressure', async () => {
    const res = new FakeResponse();
    const reply = asType<FastifyReply>({
      getHeaders: () => ({}),
      hijack: vi.fn(),
      raw: res,
    });
    const finished = vi.fn();
    const disposeSpy = vi.spyOn(SseManager.prototype, 'dispose');
    const handler = createSseEndpoint({
      name: 'Test',
      errorMessage: 'broken',
      run: async ({ sse, isAborted }) => {
        for (let i = 0; i < 5 && !isAborted(); i++) {
          await sse.sendUnique([{ id: `item-${i}` }], 'id');
        }
      },
    });

    const running = handler({} as FastifyRequest, reply).then(finished);
    await vi.advanceTimersByTimeAsync(0);
    expect(finished).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    res.disconnect();
    await running;

    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(res.write).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    disposeSpy.mockRestore();
  });
});

describe('SseManager.end on a closed response', () => {
  it('resolves when the socket is already destroyed', async () => {
    const res = new FakeResponse();
    const sse = new SseManager(asResponse(res));
    res.destroyed = true;
    await expect(sse.end()).resolves.toBeUndefined();
    expect(res.end).not.toHaveBeenCalled();
  });

  it('resolves on close when finish never fires', async () => {
    const res = new FakeResponse();
    const sse = new SseManager(asResponse(res));
    const pending = sse.end();
    res.disconnect();
    await expect(pending).resolves.toBeUndefined();
  });
});

describe('open stream registry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks a stream from construction until it ends, fails or is disposed', async () => {
    const base = openStreamCount();
    const endedRes = new FakeResponse();
    endedRes.end.mockImplementation(() => endedRes.emit('finish'));
    const ended = new SseManager(asResponse(endedRes));
    const failed = new SseManager(asResponse(new FakeResponse()));
    const disposed = new SseManager(asResponse(new FakeResponse()));
    expect(openStreamCount()).toBe(base + 3);

    failed.fail('boom');
    expect(openStreamCount()).toBe(base + 2);
    disposed.dispose();
    expect(openStreamCount()).toBe(base + 1);
    const pending = ended.end();
    expect(openStreamCount()).toBe(base);
    await pending;
  });

  it('closeAllStreams ends every open stream with the given message', async () => {
    const first = new FakeResponse();
    const second = new FakeResponse();
    first.end.mockImplementation(() => first.emit('finish'));
    second.end.mockImplementation(() => second.emit('finish'));
    new SseManager(asResponse(first));
    new SseManager(asResponse(second));

    await closeAllStreams({ status: 'shutdown' });

    for (const res of [first, second]) {
      expect(res.write).toHaveBeenCalledWith(
        expect.stringContaining('data: {"status":"shutdown"}'),
      );
      expect(res.end).toHaveBeenCalledTimes(1);
    }
    expect(openStreamCount()).toBe(0);
  });

  it('removes the stream of a disconnected client through the endpoint', async () => {
    const res = new FakeResponse();
    res.write = vi.fn(() => true);
    const reply = asType<FastifyReply>({
      getHeaders: () => ({}),
      hijack: vi.fn(),
      raw: res,
    });
    let release!: () => void;
    const handler = createSseEndpoint({
      name: 'test',
      errorMessage: 'failed',
      run: () => new Promise<void>((resolve) => (release = resolve)),
    });
    const base = openStreamCount();

    const running = handler({} as FastifyRequest, reply);
    await Promise.resolve();
    expect(openStreamCount()).toBe(base + 1);
    res.disconnect();
    expect(openStreamCount()).toBe(base);
    release();
    await running;
  });
});
