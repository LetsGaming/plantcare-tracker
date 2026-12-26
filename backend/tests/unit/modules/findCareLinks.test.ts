import { describe, expect, it, vi } from 'vitest';
import {
  FindCareLinks,
  LINK_DEADLINE_MS,
  LINK_TTL_MS,
} from '../../../src/modules/care/application/findCareLinks';
import type { FoundLink, LinkSource, LinkStore } from '../../../src/modules/care/domain/links';
import type { SaleRow } from '../../../src/modules/sales/domain/Sale';
import { resolvePlant } from '../../../src/modules/care/application/resolvePlantIdentity';
import { careSource } from '../../helpers/careSource';

const memoryStore = (): LinkStore => {
  const rows = new Map<string, { link: FoundLink | null; at: number }>();
  return {
    get: async (key, source, since) => {
      const row = rows.get(`${key}|${source}`);
      return row && row.at >= since ? row.link : undefined;
    },
    save: async (key, source, link, at) => void rows.set(`${key}|${source}`, { link, at }),
  };
};

const source = (key: string, find: LinkSource['find']): LinkSource => ({
  key,
  name: key.toUpperCase(),
  find: vi.fn(find),
});

const found = (key: string) =>
  source(key, async () => ({ url: `https://${key}.example`, title: 'Monstera deliciosa' }));

const offer = (over: Partial<SaleRow>): SaleRow => ({
  sale_id: 'id',
  source_key: 'shop',
  seller: 'Shop',
  name: 'Monstera deliciosa',
  link: 'https://shop.example/p',
  image_url: null,
  old_price: 20,
  new_price: 10,
  discount_pct: 50,
  first_seen_at: 1,
  last_seen_at: 1,
  scraped_at: 1,
  active: 1,
  ...over,
});

const data = careSource();

const setup = (sources: LinkSource[], offers: SaleRow[] = [], clock = { now: 1_000 }) => {
  const sales = { findActiveByName: vi.fn(async () => offers) };
  const links = new FindCareLinks(sources, memoryStore(), sales, () => clock.now);
  return {
    run: (species = 'Monstera deliciosa', live = true, name = '') =>
      links.execute(resolvePlant(data, { species, name }), { live }),
    sales,
    clock,
  };
};

describe('FindCareLinks', () => {
  it('answers stored offers first, with their current price, without asking that shop', async () => {
    const shop = found('shop');
    const other = found('other');
    const { run, sales } = setup(
      [shop, other],
      [offer({ name: 'Monstera adansonii' }), offer({ new_price: 12 }), offer({ new_price: 9 })],
    );

    await expect(run()).resolves.toEqual([
      {
        source: 'shop',
        sourceName: 'Shop',
        url: 'https://shop.example/p',
        title: 'Monstera deliciosa',
        match: 'exact',
        price: 9,
        onSale: true,
      },
      {
        source: 'other',
        sourceName: 'OTHER',
        match: 'exact',
        url: 'https://other.example',
        title: 'Monstera deliciosa',
      },
    ]);
    expect(sales.findActiveByName).toHaveBeenCalledWith('monstera');
    expect(shop.find).not.toHaveBeenCalled();
  });

  it('marks an offer without a higher old price as not on sale', async () => {
    const { run } = setup([], [offer({ old_price: null })]);
    await expect(run()).resolves.toMatchObject([{ onSale: false, price: 10 }]);
  });

  it('keeps a found link and a "no link" for seven days', async () => {
    const hit = found('hit');
    const miss = source('miss', async () => null);
    const { run, clock } = setup([hit, miss]);

    await run();
    clock.now += LINK_TTL_MS - 1;
    await expect(run('monstera  DELICIOSA')).resolves.toHaveLength(1);
    expect(hit.find).toHaveBeenCalledTimes(1);
    expect(miss.find).toHaveBeenCalledTimes(1);

    clock.now += 2;
    await run();
    expect(hit.find).toHaveBeenCalledTimes(2);
  });

  it('does not keep a failure as "no link"', async () => {
    const flaky = source(
      'flaky',
      vi.fn().mockRejectedValueOnce(new Error('429')).mockResolvedValue(null),
    );
    const { run } = setup([flaky, found('fine')]);

    await expect(run()).resolves.toHaveLength(1);
    await run();

    expect(flaky.find).toHaveBeenCalledTimes(2);
  });

  it('shares one search between concurrent requests for a plant', async () => {
    const slow = found('slow');
    const { run } = setup([slow]);
    await Promise.all([run(), run()]);
    expect(slow.find).toHaveBeenCalledTimes(1);
  });

  it('starts no search when only stored results are wanted', async () => {
    const shop = found('other');
    const { run } = setup([shop], [offer({})]);
    await expect(run('Monstera deliciosa', false)).resolves.toHaveLength(1);
    expect(shop.find).not.toHaveBeenCalled();
  });

  it('does not wait for a source that is slow, and keeps its late answer', async () => {
    vi.useFakeTimers();
    let answer!: (link: FoundLink) => void;
    const slow = source('slow', () => new Promise<FoundLink>((resolve) => (answer = resolve)));
    const { run } = setup([slow, found('fast')]);

    const first = run();
    await vi.advanceTimersByTimeAsync(LINK_DEADLINE_MS);
    await expect(first).resolves.toHaveLength(1);

    answer({ url: 'https://slow.example', title: 'Monstera deliciosa' });
    await vi.advanceTimersByTimeAsync(0);
    await expect(run()).resolves.toHaveLength(2);
    expect(slow.find).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('answers nothing for a name without a genus', async () => {
    const shop = found('shop');
    const { run } = setup([shop]);
    await expect(run('???')).resolves.toEqual([]);
    expect(shop.find).not.toHaveBeenCalled();
  });

  const titled = (key: string, title: string) =>
    source(key, async () => ({ url: `https://${key}.example`, title }));
  const blackVelvet = ['Alocasia', true, 'Alocasia Black Velvet Pink Variegata'] as const;

  it('lists exact links before related ones', async () => {
    const { run } = setup([
      titled('plain', 'Alocasia Black Velvet'),
      titled('pink', 'Alocasia Black Velvet Pink'),
      titled('other', 'Alocasia Pink Dragon'),
    ]);
    await expect(run(...blackVelvet)).resolves.toMatchObject([
      { source: 'pink', match: 'exact' },
      { source: 'plain', match: 'related' },
    ]);
  });

  it('searches a shop whose stored offer is only related, and keeps the exact hit', async () => {
    const shop = titled('shop', 'Alocasia Black Velvet Pink');
    const { run } = setup([shop], [offer({ name: 'Alocasia Black Velvet' })]);
    await expect(run(...blackVelvet)).resolves.toMatchObject([
      { title: 'Alocasia Black Velvet Pink', match: 'exact' },
    ]);
  });

  it('keeps the related offer when the search finds no exact one', async () => {
    const shop = titled('shop', 'Alocasia Black Velvet');
    const { run } = setup([shop], [offer({ name: 'Alocasia Black Velvet' })]);
    await expect(run(...blackVelvet)).resolves.toMatchObject([{ price: 10, match: 'related' }]);
  });

  it('does not reuse what was stored for the genus alone', async () => {
    const shop = found('shop');
    const { run } = setup([shop]);
    await run('Alocasia');
    await run(...blackVelvet);
    expect(shop.find).toHaveBeenCalledTimes(2);
  });
});
