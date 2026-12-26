import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CareDataFiles } from '../../src/modules/care/infrastructure/CareDataFiles';
import { USER_RATE_LIMIT } from '../../src/core/config';
import { API, createContractApp, type ContractApp } from './harness';

let app: ContractApp;
let auth: Record<string, string>;

const searched: string[] = [];

beforeAll(async () => {
  app = await createContractApp({
    care: {
      data: new CareDataFiles(path.join(__dirname, '../fixtures/care')),
      linkSources: [
        {
          key: 'mockShop',
          name: 'Mock Shop',
          find: async (plant) => {
            searched.push(plant.key);
            return { url: 'https://shop.example/p', title: 'Monstera deliciosa' };
          },
        },
        {
          key: 'broken',
          name: 'Broken',
          find: async () => {
            throw new Error('down');
          },
        },
      ],
    },
  });
  auth = (await app.signIn('user')).auth;
});
afterAll(() => app.close());

const get = (query: string, headers: Record<string, string> = auth) =>
  app.client.request({ method: 'get', url: `${API}/care?${query}`, headers });

describe('GET /care', () => {
  it('answers the sourced profile in the asked language', async () => {
    const res = await get('species=Calathea%20orbifolia&lang=de');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ genus: 'Goeppertia', species: 'Goeppertia orbifolia' });
    expect(res.body.data.fields.water).toEqual({
      text: 'de Water',
      sources: ['https://example.org/water'],
    });
    expect(res.body.data.nature.areas).toContain('Bolivia');
    expect(res.body.data.attribution).toHaveLength(3);
  });

  it('takes the language from Accept-Language and defaults to English', async () => {
    const german = await get('species=Calathea', { ...auth, 'Accept-Language': 'de-DE,de;q=0.9' });
    expect(german.body.data.fields.light.text).toBe('de Light');
    const fallback = await get('species=Calathea', { ...auth, 'Accept-Language': '*' });
    expect(fallback.body.data.fields.light.text).toBe('Light');
  });

  it('answers data null for a genus without a profile', async () => {
    const res = await get('species=Ficus%20lyrata');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: null });
  });

  it('is open to the guest', async () => {
    const guest = app.session({ id: 0, username: 'guest', role: 'guest' });
    expect((await get('species=Calathea', guest.auth)).status).toBe(200);
  });

  it('answers 401 without a token', async () => {
    expect((await get('species=Calathea', {})).status).toBe(401);
  });

  it.each(['', 'species=', `species=${'x'.repeat(101)}`, 'species=a&lang=en%0Aignore'])(
    'rejects %j',
    async (query) => {
      expect((await get(query)).status).toBe(400);
    },
  );
});

describe('GET /care/links', () => {
  const links = (species: string, headers: Record<string, string> = auth) =>
    app.client.request({
      method: 'get',
      url: `${API}/care/links?species=${encodeURIComponent(species)}`,
      headers,
    });

  it('answers the found links and leaves a failing source out', async () => {
    const res = await links('Monstera deliciosa');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      links: [
        {
          source: 'mockShop',
          sourceName: 'Mock Shop',
          match: 'exact',
          url: 'https://shop.example/p',
          title: 'Monstera deliciosa',
        },
      ],
    });
  });

  it('answers a stored offer with its price instead of searching that shop', async () => {
    app.db.execute(
      `INSERT INTO sales_items (sale_id, source_key, seller, name, link, old_price, new_price,
        first_seen_at, last_seen_at, scraped_at) VALUES ('o1', 'mockShop', 'Mock Shop',
        'Monstera adansonii', 'https://shop.example/o', 20, 12.5, 1, 1, 1)`,
    );
    searched.length = 0;
    const res = await links('Monstera adansonii');
    expect(res.body.data.links).toEqual([
      expect.objectContaining({ price: 12.5, onSale: true, url: 'https://shop.example/o' }),
    ]);
    expect(searched).toEqual([]);
  });

  it('starts no search for the guest', async () => {
    const guest = app.session({ id: 0, username: 'guest', role: 'guest' });
    searched.length = 0;
    expect((await links('Monstera obliqua', guest.auth)).body.data).toEqual({ links: [] });
    expect((await links('Monstera deliciosa', guest.auth)).body.data.links).toHaveLength(1);
    expect(searched).toEqual([]);
  });

  it('needs a token and a species', async () => {
    expect((await links('Monstera', {})).status).toBe(401);
    expect((await links('')).status).toBe(400);
  });

  it('is rate limited per user', async () => {
    const user = (await app.signIn('user')).auth;
    for (let i = 0; i < USER_RATE_LIMIT.MAX_CARE_LINKS; i++) await links('???', user);
    expect((await links('???', user)).status).toBe(429);
  });
});

describe('GET /care and /care/links with the plant name', () => {
  const query = (path: string, params: Record<string, string>) =>
    app.client.request({
      method: 'get',
      url: `${API}/care${path}?${new URLSearchParams(params).toString()}`,
      headers: auth,
    });

  it('reads the species from the name when the species field holds the genus', async () => {
    const res = await query('', { species: 'Calathea', name: 'Calathea Orbifolia' });
    expect(res.body.data).toMatchObject({
      identity: { genus: 'Calathea', species: 'orbifolia', variety: null, variegation: [] },
      notes: [],
      species: 'Goeppertia orbifolia',
    });
  });

  it('accepts a name without a species field', async () => {
    const res = await query('', { name: 'Calathea Orbifolia' });
    expect(res.body.data.identity.label).toBe('Calathea orbifolia');
    expect((await query('/links', { name: 'Calathea Orbifolia' })).status).toBe(200);
  });

  it.each([
    { species: '', name: '' },
    { species: 'Monstera', name: 'x'.repeat(101) },
  ])('rejects %j', async (params) => {
    expect((await query('', params)).status).toBe(400);
    expect((await query('/links', params)).status).toBe(400);
  });
});
