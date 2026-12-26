/** PLNTS answers 404 for the page after the last one. Network is mocked. */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ get: vi.fn(), head: vi.fn() }));
vi.mock('axios', () => ({ default: { get: mocks.get, head: mocks.head } }));
vi.mock('../../../src/modules/sales/infrastructure/publicUrl', () => ({
  isSafePublicUrl: vi.fn().mockResolvedValue(true),
  publicOnlyLookup: vi.fn(),
}));

import { PlntsScraper } from '../../../src/modules/sales/infrastructure/scrapers/shops/Plnts';
import { scanSource } from '../../../src/modules/sales/application/scanSource';
import { createScrapeLimiters } from '../../../src/modules/sales/application/limiter';
import { NodeCacheAdapter } from '../../../src/core/cache';

const cards = fs.readFileSync(
  path.resolve(__dirname, '../../fixtures/scrapers/plnts-cards.html'),
  'utf-8',
);

const status = (code: number) => ({ response: { status: code }, message: `status ${code}` });

const scan = () =>
  scanSource(new PlntsScraper(new NodeCacheAdapter()), {
    limiters: createScrapeLimiters(),
    now: () => 1,
    isStopped: () => false,
  });

const serve = (missing: (url: string) => unknown) =>
  mocks.get.mockImplementation((url: string) => {
    const failure = missing(url);
    return failure ? Promise.reject(failure) : Promise.resolve({ data: cards });
  });

beforeEach(() => {
  mocks.get.mockReset();
  mocks.head.mockReset().mockResolvedValue({ headers: { 'content-type': 'image/jpeg' } });
});

describe('PLNTS sale pages', () => {
  it('ends the list at the 404 after the last page', async () => {
    serve((url) => (url.includes('page=3') ? status(404) : null));

    const result = await scan();

    expect(result.failedPage).toBeNull();
    expect(result.pages).toBe(3);
    expect(result.sales.map((sale) => sale.sale_name)).toEqual([
      'Monstera deliciosa Albo',
      'Philodendron Pink Princess',
    ]);
  });

  it('still fails when the first page is missing', async () => {
    serve(() => status(404));

    expect((await scan()).failedPage).toBe(1);
  });

  it('still fails when a later page is refused for another reason', async () => {
    serve((url) => (url.includes('page=2') ? status(403) : null));

    expect((await scan()).failedPage).toBe(2);
  });
});
