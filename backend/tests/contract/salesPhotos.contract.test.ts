import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import type { RawSaleItem } from '../../src/modules/sales/domain/Sale';
import type { SalesSource } from '../../src/modules/sales/domain/SalesSource';
import { API, createContractApp, type ContractApp } from './harness';
import { parseSse, ticketFor } from './support';

const SHOP_IMAGE = 'https://shop.example/img/1.jpg';

const items: RawSaleItem[] = [
  { name: 'Plant 1', link: 'https://shop.example/p/1', img: SHOP_IMAGE, newPrice: 10 },
];

const source: SalesSource = {
  key: 'alpha',
  seller: 'Alpha Plants',
  priority: 1,
  maxPages: 1,
  useChromium: false,
  fetchPage: async () => items,
};

const download = vi.fn(async () =>
  sharp({ create: { width: 40, height: 40, channels: 3, background: '#2a8a4a' } })
    .png()
    .toBuffer(),
);

const boot = () =>
  createContractApp({ sales: { createSources: () => [source], downloadPhoto: download } });

const replayedImage = async (app: ContractApp): Promise<string> => {
  const session = await app.signIn('user');
  const ticket = await ticketFor(app, session.auth);
  const res = await app.client.request({ method: 'get', url: `${API}/sales?ticket=${ticket}` });
  const sales = parseSse(res.text)
    .filter((frame) => frame.event === 'message')
    .flatMap((frame) => frame.data as { sale_image_url: string }[]);
  return sales[0]!.sale_image_url;
};

describe('sales photos', () => {
  let app: ContractApp;
  beforeAll(async () => {
    app = await boot();
  });
  afterAll(() => app.close());

  it('serves the stored copy, without a signature, once it exists', async () => {
    await app.refreshSales();
    await vi.waitFor(async () =>
      expect(await replayedImage(app)).toMatch(
        /^https?:\/\/[^/]+\/uploads\/sales\/[a-f0-9]{64}\.webp$/,
      ),
    );

    const path = new URL(await replayedImage(app)).pathname;
    const res = await app.client.request({ method: 'get', url: path });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe('public, max-age=86400');

    const user = await app.signIn('user');
    const id = app.db.query<{ sale_id: string }>('SELECT sale_id FROM sales_items')[0]!.sale_id;
    const detail = await app.client.request({
      method: 'get',
      url: `${API}/sales/${id}`,
      headers: user.auth,
    });
    expect(detail.body.data.sale_image_url).toContain(path);
  });

  it.each(['missing.webp', `${'a'.repeat(64)}.webp`, '..%2Fcontract.db'])(
    'answers 404 for %s',
    async (file) => {
      const res = await app.client.request({ method: 'get', url: `/uploads/sales/${file}` });
      expect(res.status).toBe(404);
    },
  );
});

describe('sales photos with LOW_MEMORY', () => {
  let app: ContractApp;
  beforeAll(async () => {
    process.env.LOW_MEMORY = 'true';
    vi.resetModules();
    app = await boot();
  });
  afterAll(async () => {
    delete process.env.LOW_MEMORY;
    await app.close();
  });

  it('downloads nothing and keeps the shop url', async () => {
    download.mockClear();
    await app.refreshSales();
    expect(await replayedImage(app)).toBe(SHOP_IMAGE);
    expect(download).not.toHaveBeenCalled();
  });
});
