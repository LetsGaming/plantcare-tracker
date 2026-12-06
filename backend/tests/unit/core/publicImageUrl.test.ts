import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const load = async (env: Record<string, string | undefined>) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, '');
    else vi.stubEnv(key, value);
  }
  const uploads = await import('../../../src/core/config/uploads');
  const logging = await import('../../../src/core/logging/logger');
  return { ...uploads, requestContext: logging.requestContext };
};

beforeEach(() => vi.unstubAllEnvs());
afterEach(() => vi.unstubAllEnvs());

describe('toStoredImagePath', () => {
  it('builds the origin-free path under the uploads route', async () => {
    const { toStoredImagePath } = await load({});
    expect(toStoredImagePath('plant', 'a.webp')).toBe('/uploads/plant/a.webp');
  });
});

describe('toPublicImageUrl', () => {
  it('prefers PUBLIC_BASE_URL and trims a trailing slash', async () => {
    const { toPublicImageUrl, requestContext } = await load({
      PUBLIC_BASE_URL: 'https://api.example.com/',
    });
    const url = requestContext.run({ requestId: 'r', origin: 'http://internal:5000' }, () =>
      toPublicImageUrl('/uploads/plant/a.webp'),
    );
    expect(url).toBe('https://api.example.com/uploads/plant/a.webp');
  });

  it('falls back to the origin of the current request', async () => {
    const { toPublicImageUrl, requestContext } = await load({ PUBLIC_BASE_URL: undefined });
    const url = requestContext.run({ requestId: 'r', origin: 'https://seen.example' }, () =>
      toPublicImageUrl('/uploads/plant/a.webp'),
    );
    expect(url).toBe('https://seen.example/uploads/plant/a.webp');
  });

  it('uses the local server address outside a request', async () => {
    const { toPublicImageUrl } = await load({ PUBLIC_BASE_URL: undefined, PORT: '5000' });
    expect(toPublicImageUrl('/uploads/plant/a.webp')).toBe(
      'http://localhost:5000/uploads/plant/a.webp',
    );
  });

  it('passes absolute urls through and tolerates a missing leading slash', async () => {
    const { toPublicImageUrl } = await load({ PUBLIC_BASE_URL: 'https://api.example.com' });
    expect(toPublicImageUrl('https://cdn.example/x.webp')).toBe('https://cdn.example/x.webp');
    expect(toPublicImageUrl('uploads/plant/a.webp')).toBe(
      'https://api.example.com/uploads/plant/a.webp',
    );
  });
});

describe('signImageUrl', () => {
  const sign = async (viewerId: number | undefined, url: string) => {
    const { signImageUrl, requestContext } = await load({});
    return requestContext.run({ requestId: 'r', viewerId }, () => signImageUrl(url));
  };

  it('adds a signature for the signed-in viewer', async () => {
    const relative = await sign(5, '/uploads/plant/a.webp');
    expect(relative).toMatch(/^\/uploads\/plant\/a\.webp\?exp=\d+&v=5&sig=[0-9a-f]{64}$/);
    const absolute = await sign(5, 'https://h.test/uploads/plant/a-160.webp');
    expect(absolute).toMatch(/^https:\/\/h\.test\/uploads\/plant\/a-160\.webp\?exp=\d+&v=5&sig=/);
  });

  it('leaves urls unsigned without a viewer or outside a request', async () => {
    expect(await sign(undefined, '/uploads/plant/a.webp')).toBe('/uploads/plant/a.webp');
    const { signImageUrl } = await load({});
    expect(signImageUrl('/uploads/plant/a.webp')).toBe('/uploads/plant/a.webp');
  });

  it('leaves foreign urls and urls with a query untouched', async () => {
    expect(await sign(5, 'https://cdn.example/elsewhere/x.webp')).toBe(
      'https://cdn.example/elsewhere/x.webp',
    );
    expect(await sign(5, '/uploads/plant/a.webp?v=1')).toBe('/uploads/plant/a.webp?v=1');
  });
});
