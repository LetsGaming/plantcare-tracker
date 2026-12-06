import { describe, expect, it, vi } from 'vitest';
import { FORCE_EXIT_MS, createShutdownHandler } from '../../../src/core/shutdown';

const setup = (overrides: Partial<Parameters<typeof createShutdownHandler>[0]> = {}) => {
  const calls: string[] = [];
  const timers: { callback: () => void; ms: number; unref: ReturnType<typeof vi.fn> }[] = [];
  const track =
    (name: string) =>
    async (..._args: unknown[]) => {
      calls.push(name);
    };
  const deps = {
    closeStreams: vi.fn(track('streams')),
    closeApp: vi.fn(track('app')),
    stopMaintenance: vi.fn(track('maintenance')),
    releaseResources: vi.fn(track('release')),
    exit: vi.fn((code: number) => void calls.push(`exit ${code}`)),
    setTimer: vi.fn((callback: () => void, ms: number) => {
      const timer = { callback, ms, unref: vi.fn() };
      timers.push(timer);
      return timer;
    }),
    log: { debug: vi.fn(), error: vi.fn() },
    ...overrides,
  };
  return { deps, calls, timers, shutdown: createShutdownHandler(deps) };
};

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('createShutdownHandler', () => {
  it('ends streams, then closes the app, then releases resources, then exits 0', async () => {
    const { calls, shutdown } = setup();

    shutdown('SIGTERM');
    await settle();

    expect(calls[0]).toBe('streams');
    expect(calls.indexOf('app')).toBeGreaterThan(0);
    expect(calls.indexOf('release')).toBeGreaterThan(calls.indexOf('app'));
    expect(calls.indexOf('release')).toBeGreaterThan(calls.indexOf('maintenance'));
    expect(calls.at(-1)).toBe('exit 0');
  });

  it('does not close the app before the streams have ended', async () => {
    let endStreams!: () => void;
    const { deps, shutdown } = setup({
      closeStreams: vi.fn(() => new Promise<void>((resolve) => (endStreams = resolve))),
    });

    shutdown('SIGTERM');
    await settle();
    expect(deps.closeApp).not.toHaveBeenCalled();

    endStreams();
    await settle();
    expect(deps.closeApp).toHaveBeenCalledTimes(1);
  });

  it('releases resources and exits 0 even when closing the app fails', async () => {
    const { deps, calls, shutdown } = setup({
      closeApp: vi.fn(async () => {
        throw new Error('close failed');
      }),
    });

    shutdown('SIGINT');
    await settle();

    expect(deps.releaseResources).toHaveBeenCalledTimes(1);
    expect(calls.at(-1)).toBe('exit 0');
  });

  it('ignores a second signal', async () => {
    const { deps, shutdown } = setup();

    shutdown('SIGTERM');
    shutdown('SIGINT');
    await settle();

    expect(deps.closeStreams).toHaveBeenCalledTimes(1);
    expect(deps.releaseResources).toHaveBeenCalledTimes(1);
  });

  it('arms an unref-ed force-exit timer that releases resources and exits 1', async () => {
    const { deps, calls, timers, shutdown } = setup({
      closeApp: vi.fn(() => new Promise<void>(() => undefined)),
    });

    shutdown('SIGTERM');
    await settle();
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(FORCE_EXIT_MS);
    expect(FORCE_EXIT_MS).toBe(25_000);
    expect(timers[0].unref).toHaveBeenCalledTimes(1);
    expect(deps.exit).not.toHaveBeenCalled();

    timers[0].callback();
    await settle();

    expect(deps.log.error).toHaveBeenCalledWith('Forced shutdown after timeout');
    expect(calls.slice(-2)).toEqual(['release', 'exit 1']);
  });
});
