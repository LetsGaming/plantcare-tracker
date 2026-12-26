/**
 * Shop link searches built from the sale source definitions: structured search first, HTML search
 * page when the response changes shape, with the outcome reported as source health. Axios is mocked.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockRequest } = vi.hoisted(() => ({ mockRequest: vi.fn() }));
vi.mock('axios', () => ({ default: mockRequest }));

import { parsePlantName } from '../../../src/modules/care/domain/plantName';
import { createShopSources } from '../../../src/modules/care/infrastructure/links/shopSources';
import { listShops } from '../../../src/modules/sales/infrastructure/scrapers';
import type { ScrapeOutcome } from '../../../src/core/scrapeHealth';

const monstera = parsePlantName('Monstera deliciosa')!;

const suggest = (...products: { handle: string; title: string; available?: boolean }[]) => ({
  data: { resources: { results: { products } } },
});

const card = (href: string, title: string) =>
  `<product-card><a class="product-card-title" href="${href}">${title}</a></product-card>`;

const setup = (key = 'jungleLeaves') => {
  const outcomes: ScrapeOutcome[] = [];
  const sources = createShopSources(listShops(), { record: (o) => outcomes.push(o) });
  const source = sources.find((s) => s.key === key)!;
  return { sources, search: (name = monstera) => source.find(name), outcomes };
};

const requested = (call = 0) => (mockRequest.mock.calls[call][0] as { url: string }).url;

beforeEach(() => {
  mockRequest.mockReset();
});

describe('shop list', () => {
  it('holds every sale source that allows its search', () => {
    const keys = setup().sources.map((s) => s.key);
    const forbidden = listShops()
      .filter((shop) => shop.searchForbidden)
      .map((shop) => shop.key);
    expect(forbidden).toEqual(['plantcircle', 'plnts']);
    expect(keys).toEqual(
      listShops()
        .map((shop) => shop.key)
        .filter((key) => !forbidden.includes(key)),
    );
    expect(keys).toHaveLength(12);
  });
});

describe('shop search', () => {
  it('asks the Shopify suggest endpoint and picks the matching title', async () => {
    mockRequest.mockResolvedValue(
      suggest(
        { handle: 'monstera-adansonii', title: 'Monstera adansonii' },
        { handle: 'monstera-deliciosa', title: 'Monstera deliciosa' },
      ),
    );
    const { search, outcomes } = setup();

    await expect(search()).resolves.toEqual({
      url: 'https://www.jungle-leaves.de/products/monstera-deliciosa',
      title: 'Monstera deliciosa',
    });

    expect(requested()).toBe(
      'https://www.jungle-leaves.de/search/suggest.json?q=monstera%20deliciosa&resources[type]=product&resources[limit]=10',
    );
    expect(outcomes).toEqual([
      expect.objectContaining({
        key: 'search:jungleLeaves',
        kind: 'search',
        strategy: 'shopifyJson',
        usedFallback: false,
        itemCount: 2,
        issues: [],
      }),
    ]);
  });

  it('keeps the market of a shop that prices by country', async () => {
    mockRequest.mockResolvedValue(suggest());
    await setup('plantThatPlant').search();
    expect(requested()).toContain('&country=DE');
  });

  it('prefers a plant that can be bought over a sold out one', async () => {
    mockRequest.mockResolvedValue(
      suggest(
        { handle: 'gone', title: 'Monstera deliciosa', available: false },
        { handle: 'here', title: 'Monstera deliciosa XL', available: true },
      ),
    );
    await expect(setup().search()).resolves.toMatchObject({ title: 'Monstera deliciosa XL' });
  });

  it('links a sold out plant when there is no other', async () => {
    mockRequest.mockResolvedValue(
      suggest({ handle: 'gone', title: 'Monstera deliciosa', available: false }),
    );
    await expect(setup().search()).resolves.toMatchObject({ title: 'Monstera deliciosa' });
  });

  it('answers no link when only another species is sold', async () => {
    mockRequest.mockResolvedValue(suggest({ handle: 'a', title: 'Monstera adansonii' }));
    const { search, outcomes } = setup();
    await expect(search()).resolves.toBeNull();
    expect(outcomes[0]).toMatchObject({ strategy: 'shopifyJson', itemCount: 1 });
  });

  it('falls back to the HTML search page when the suggest response changes shape', async () => {
    mockRequest.mockResolvedValueOnce({ data: { somethingElse: true } });
    mockRequest.mockResolvedValueOnce({
      data:
        card('javascript:alert(1)', 'Monstera deliciosa') +
        card('/products/monstera', 'Monstera deliciosa'),
    });
    const { search, outcomes } = setup();

    await expect(search()).resolves.toEqual({
      url: 'https://www.jungle-leaves.de/products/monstera',
      title: 'Monstera deliciosa',
    });

    expect(requested(1)).toBe(
      'https://www.jungle-leaves.de/search?type=product&q=monstera%20deliciosa',
    );
    expect(outcomes[0]).toMatchObject({ strategy: 'selector', usedFallback: true });
    expect(outcomes[0].error).toContain('unexpected response structure');
  });

  it('reads the search page of a shop without a structured search', async () => {
    mockRequest.mockResolvedValue({
      data: '<div class="product--box"><a href="https://www.palmenmann.de/p/1" class="product--title" title="Monstera deliciosa">x</a></div>',
    });
    const { search, outcomes } = setup('palmenmann');

    await expect(search()).resolves.toEqual({
      url: 'https://www.palmenmann.de/p/1',
      title: 'Monstera deliciosa',
    });
    expect(requested()).toBe('https://www.palmenmann.de/search?sSearch=monstera%20deliciosa');
    expect(outcomes[0]).toMatchObject({ strategy: 'selector', usedFallback: false });
  });

  it('does not report an empty HTML result, which could be a missing plant or broken markup', async () => {
    mockRequest.mockResolvedValue({ data: '<html></html>' });
    const { search, outcomes } = setup('palmenmann');
    await expect(search()).resolves.toBeNull();
    expect(outcomes).toHaveLength(0);
  });

  it('reports a failing request and rejects, without trying a second one', async () => {
    mockRequest.mockRejectedValue(new Error('429'));
    const { search, outcomes } = setup();

    await expect(search()).rejects.toThrow('429');

    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(outcomes).toEqual([
      expect.objectContaining({ key: 'search:jungleLeaves', strategy: null, error: '429' }),
    ]);
  });

  it('fails a shop without selectors when its response changes shape', async () => {
    mockRequest.mockResolvedValue({ data: {} });
    const { search, outcomes } = setup('mgPlants');
    await expect(search()).rejects.toThrow('unexpected response structure');
    expect(outcomes[0]).toMatchObject({ strategy: null });
  });
});
