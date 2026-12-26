import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CareDataFiles } from '../../src/modules/care/infrastructure/CareDataFiles';
import { API, createContractApp, type ContractApp } from './harness';

let app: ContractApp;
let auth: Record<string, string>;

beforeAll(async () => {
  app = await createContractApp({
    care: { data: new CareDataFiles(path.join(__dirname, '../fixtures/care')) },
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
