import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signUploadPath } from '../../src/core/auth';
import { API, createContractApp, type ContractApp } from './harness';
import { createComponent, createPlant, createSubstrate } from './support';

const PUBLIC_CACHE = 'public, max-age=86400';
const PRIVATE_CACHE = 'private, max-age=3600';

let app: ContractApp;
let uploadsDir: string;

beforeAll(async () => {
  app = await createContractApp();
  uploadsDir = (await import('../../src/core/config')).getUploadsDirectory();
});
afterAll(() => app.close());

const relativeOf = (url: string) => {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
};

const get = (url: string, headers?: Record<string, string>) =>
  app.client.request({ method: 'get', url, headers });

const setup = async (isPublic = false) => {
  const owner = await app.signIn('user');
  const substrate = await createSubstrate(app, owner.auth, { isPublic });
  const plant = await createPlant(app, owner.auth, substrate.substrate_id, { isPublic });
  const upload = await app.client.request({
    method: 'post',
    url: `${API}/images/plant/${plant.plant_id}`,
    headers: owner.auth,
    multipart: [
      { field: 'image', filename: 'p.png', contentType: 'image/png', data: await app.png() },
    ],
  });
  const signedUrl = relativeOf(upload.body.data.path);
  return { owner, plant, signedUrl, pathname: signedUrl.split('?')[0] };
};

const insertFile = (type: string, name: string) => {
  fs.mkdirSync(path.join(uploadsDir, type), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, type, name), Buffer.from('RIFFxxxxWEBP'));
};

describe('private entity', () => {
  it('serves the owner a signed url with private caching', async () => {
    const { signedUrl } = await setup();
    const res = await get(signedUrl);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe(PRIVATE_CACHE);
    expect(String(res.headers['content-type'])).toBe('image/webp');
  });

  it('answers 304 to a matching ETag', async () => {
    const { signedUrl } = await setup();
    const first = await get(signedUrl);
    const again = await get(signedUrl, { 'if-none-match': String(first.headers['etag']) });
    expect(again.status).toBe(304);
  });

  it('answers 404 without a signature, with the body of a missing file', async () => {
    const { pathname } = await setup();
    const missing = await get('/uploads/plant/does-not-exist.webp');
    const res = await get(pathname);
    expect(res.status).toBe(404);
    expect(res.body.error.type).toBe(missing.body.error.type);
  });

  it('answers 404 for a signature issued to another user', async () => {
    const { pathname } = await setup();
    const other = await app.signIn('user');
    const res = await get(`${pathname}?${signUploadPath(pathname, other.user.id)}`);
    expect(res.status).toBe(404);
  });

  it('answers 404 for a tampered viewer, path or expiry', async () => {
    const { signedUrl, owner, pathname } = await setup();
    const query = new URLSearchParams(signedUrl.split('?')[1]);
    query.set('v', String(owner.user.id + 1));
    expect((await get(`${pathname}?${query}`)).status).toBe(404);

    const query2 = new URLSearchParams(signedUrl.split('?')[1]);
    query2.set('exp', String(Number(query2.get('exp')) + 86_400));
    expect((await get(`${pathname}?${query2}`)).status).toBe(404);

    const variant = pathname.replace(/\.webp$/, '-160.webp');
    expect((await get(`${variant}?${signedUrl.split('?')[1]}`)).status).toBe(404);
  });

  it('answers 404 for an expired signature', async () => {
    const { pathname, owner } = await setup();
    const past = Date.now() - 3 * 86_400_000;
    expect((await get(`${pathname}?${signUploadPath(pathname, owner.user.id, past)}`)).status).toBe(
      404,
    );
  });

  it('serves a signed variant but not the unsigned one', async () => {
    const { owner, pathname } = await setup();
    const variant = pathname.replace(/\.webp$/, '-480.webp');
    expect((await get(variant)).status).toBe(404);
    const res = await get(`${variant}?${signUploadPath(variant, owner.user.id)}`);
    expect(res.status).toBe(200);
  });
});

describe('public entity', () => {
  it('serves without a signature with public caching', async () => {
    const { pathname } = await setup(true);
    const res = await get(pathname);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe(PUBLIC_CACHE);
  });

  it('stops serving unsigned once the entity becomes private', async () => {
    const { pathname, plant, signedUrl } = await setup(true);
    expect((await get(pathname)).status).toBe(200);
    app.db.execute('UPDATE plants SET is_public = 0 WHERE id = ?', [plant.plant_id]);
    expect((await get(pathname)).status).toBe(404);
    expect((await get(signedUrl)).status).toBe(200);
  });

  it('serves component images to everyone', async () => {
    const admin = await app.signIn('admin');
    const { id } = await createComponent(app, admin.auth, 'Bark');
    insertFile('component', 'comp-open.webp');
    app.db.execute(
      "INSERT INTO images (image_url, entity_type, entity_id) VALUES ('/uploads/component/comp-open.webp', 'component', ?)",
      [id],
    );
    const res = await get('/uploads/component/comp-open.webp');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe(PUBLIC_CACHE);
  });
});

describe('stored path lookup', () => {
  it('finds a legacy row that stores an absolute url', async () => {
    const { plant } = await setup(true);
    insertFile('plant', 'legacy-abs.webp');
    app.db.execute(
      "INSERT INTO images (image_url, entity_type, entity_id, variants) VALUES ('http://old.host/uploads/plant/legacy-abs.webp', 'plant', ?, 0)",
      [plant.plant_id],
    );
    expect((await get('/uploads/plant/legacy-abs.webp')).status).toBe(200);
  });

  it('does not serve a file under the wrong entity type', async () => {
    const { pathname } = await setup(true);
    const name = path.basename(pathname);
    insertFile('substrate', name);
    expect((await get(`/uploads/substrate/${name}`)).status).toBe(404);
  });

  it('does not serve files without an image row', async () => {
    insertFile('plant', 'orphan.webp');
    expect((await get('/uploads/plant/orphan.webp')).status).toBe(404);
  });
});

describe('path safety', () => {
  it.each([
    '/uploads/plant/..%2f..%2fcontract.db',
    '/uploads/plant/%2e%2e%2f%2e%2e%2fcontract.db',
    '/uploads/plant/..%5c..%5ccontract.db',
    '/uploads/plant/..\\..\\contract.db',
    '/uploads/..%2fplant/a.webp',
    '/uploads/plant/..',
    '/uploads/plant/a..b.webp',
    '/uploads/secret/a.webp',
    '/uploads/plant/a.txt',
    '/uploads/plant/%00.webp',
  ])('answers 404 for %s', async (url) => {
    expect((await get(url)).status).toBe(404);
  });
});
