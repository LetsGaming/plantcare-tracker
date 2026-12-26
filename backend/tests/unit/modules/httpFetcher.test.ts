import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const moduleLog = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return { moduleLog, get: vi.fn(), head: vi.fn(), launch: vi.fn(), isSafe: vi.fn() };
});

vi.mock('axios', () => ({ default: { get: mocks.get, head: mocks.head } }));
vi.mock('playwright', () => ({ chromium: { launch: mocks.launch } }));
vi.mock('../../../src/modules/sales/infrastructure/publicUrl', () => ({
  isSafePublicUrl: mocks.isSafe,
  publicOnlyLookup: vi.fn(),
}));
vi.mock('../../../src/core/logging', () => ({
  createModuleLogger: () => mocks.moduleLog,
  logger: mocks.moduleLog,
}));

import { OUTBOUND_LIMITS } from '../../../src/core/http/outbound';
import {
  closeBrowser,
  fetchDocument,
  fetchJson,
  probeImage,
} from '../../../src/modules/sales/infrastructure/HttpFetcher';

const URL_ = 'https://shop.test/page';

const fakeBrowser = (context: Record<string, unknown>) => ({
  once: vi.fn(),
  newContext: vi.fn(async () => context),
  close: vi.fn(async () => undefined),
});

beforeEach(() => {
  vi.useFakeTimers();
  mocks.get.mockReset();
  mocks.head.mockReset();
  mocks.launch.mockReset();
  mocks.isSafe.mockReset().mockResolvedValue(true);
});

afterEach(async () => {
  await closeBrowser();
  vi.useRealTimers();
});

describe('axios fetching', () => {
  it('passes the outbound limits to the request', async () => {
    mocks.get.mockResolvedValue({ data: '<html></html>', request: {} });

    await fetchDocument(URL_, false);

    expect(mocks.get).toHaveBeenCalledWith(
      URL_,
      expect.objectContaining({
        maxContentLength: OUTBOUND_LIMITS.maxContentLength,
        maxBodyLength: OUTBOUND_LIMITS.maxBodyLength,
        maxRedirects: OUTBOUND_LIMITS.maxRedirects,
        beforeRedirect: OUTBOUND_LIMITS.beforeRedirect,
      }),
    );
  });

  it('retries a 5xx answer after 2000 and 4000 ms, then returns the document', async () => {
    mocks.get
      .mockRejectedValueOnce({ response: { status: 503 }, message: 'down' })
      .mockRejectedValueOnce({ response: { status: 500 }, message: 'down' })
      .mockResolvedValueOnce({ data: '<html>ok</html>', request: {} });

    const pending = fetchDocument(URL_, false);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(mocks.get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3999);
    expect(mocks.get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);

    expect(await pending).toEqual({ html: '<html>ok</html>', finalUrl: URL_ });
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });

  it('retries a network error and gives up with null after three attempts', async () => {
    mocks.get.mockRejectedValue({ message: 'ECONNRESET' });

    const pending = fetchDocument(URL_, false);
    await vi.advanceTimersByTimeAsync(6000);

    expect(await pending).toBeNull();
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 4xx answer', async () => {
    mocks.get.mockRejectedValue({ response: { status: 404 }, message: 'not found' });

    expect(await fetchDocument(URL_, false)).toBeNull();
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it('returns null when an HTML body is not a string', async () => {
    mocks.get.mockResolvedValue({ data: { not: 'html' }, request: {} });

    expect(await fetchDocument(URL_, false)).toBeNull();
  });

  it('returns null when a JSON body is not an object', async () => {
    mocks.get.mockResolvedValueOnce({ data: 'text', request: {} });
    expect(await fetchJson(URL_)).toBeNull();

    mocks.get.mockResolvedValueOnce({ data: null, request: {} });
    expect(await fetchJson(URL_)).toBeNull();

    mocks.get.mockResolvedValueOnce({ data: { a: 1 }, request: {} });
    expect(await fetchJson(URL_)).toEqual({ a: 1 });
  });
});

describe('probeImage', () => {
  it('refuses an unsafe url without any request', async () => {
    mocks.isSafe.mockResolvedValue(false);

    expect(await probeImage('http://10.0.0.1/a.png')).toBe(false);
    expect(mocks.head).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('never follows redirects', async () => {
    mocks.head.mockResolvedValue({ headers: { 'content-type': 'image/png' } });

    expect(await probeImage('https://shop.test/a.png')).toBe(true);
    expect(mocks.head).toHaveBeenCalledWith(
      'https://shop.test/a.png',
      expect.objectContaining({ maxRedirects: 0 }),
    );
  });

  it('falls back to GET with no redirects when HEAD fails', async () => {
    const destroy = vi.fn();
    mocks.head.mockRejectedValue(new Error('405'));
    mocks.get.mockResolvedValue({ headers: { 'content-type': 'image/webp' }, data: { destroy } });

    expect(await probeImage('https://shop.test/a.webp')).toBe(true);
    expect(mocks.get).toHaveBeenCalledWith(
      'https://shop.test/a.webp',
      expect.objectContaining({ maxRedirects: 0, responseType: 'stream' }),
    );
    expect(destroy).toHaveBeenCalled();
  });

  it('is false for a non-image answer', async () => {
    mocks.head.mockResolvedValue({ headers: { 'content-type': 'text/html' } });
    mocks.get.mockResolvedValue({
      headers: { 'content-type': 'text/html' },
      data: { destroy: vi.fn() },
    });

    expect(await probeImage('https://shop.test/a.png')).toBe(false);
  });
});

describe('chromium fetching', () => {
  it('closes the context after a successful page', async () => {
    const page = {
      route: vi.fn(async () => undefined),
      goto: vi.fn(async () => undefined),
      waitForTimeout: vi.fn(async () => undefined),
      evaluate: vi.fn(async () => undefined),
      content: vi.fn(async () => '<html>x</html>'),
      url: () => URL_,
    };
    const context = { newPage: vi.fn(async () => page), close: vi.fn(async () => undefined) };
    mocks.launch.mockResolvedValue(fakeBrowser(context));

    expect(await fetchDocument(URL_, true)).toEqual({ html: '<html>x</html>', finalUrl: URL_ });
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('closes the context and returns null when the page does not open', async () => {
    const context = {
      newPage: vi.fn(async () => {
        throw new Error('target closed');
      }),
      close: vi.fn(async () => undefined),
    };
    mocks.launch.mockResolvedValue(fakeBrowser(context));

    expect(await fetchDocument(URL_, true)).toBeNull();
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('keeps the result when closing the context fails', async () => {
    const page = {
      route: vi.fn(async () => undefined),
      goto: vi.fn(async () => undefined),
      waitForTimeout: vi.fn(async () => undefined),
      evaluate: vi.fn(async () => undefined),
      content: vi.fn(async () => '<html>x</html>'),
      url: () => URL_,
    };
    const context = {
      newPage: vi.fn(async () => page),
      close: vi.fn(async () => {
        throw new Error('already closed');
      }),
    };
    mocks.launch.mockResolvedValue(fakeBrowser(context));

    expect(await fetchDocument(URL_, true)).toEqual({ html: '<html>x</html>', finalUrl: URL_ });
  });
});

describe('OUTBOUND_LIMITS', () => {
  it('caps sizes and allows redirects only to http and https', () => {
    expect(OUTBOUND_LIMITS.maxContentLength).toBe(5 * 1024 * 1024);
    expect(OUTBOUND_LIMITS.maxBodyLength).toBe(1024 * 1024);
    expect(OUTBOUND_LIMITS.maxRedirects).toBe(3);

    const redirect = (protocol: string) =>
      (OUTBOUND_LIMITS.beforeRedirect as (options: Record<string, unknown>) => void)({ protocol });
    expect(() => redirect('https:')).not.toThrow();
    expect(() => redirect('http:')).not.toThrow();
    expect(() => redirect('file:')).toThrow();
    expect(() => redirect('ftp:')).toThrow();
  });
});
