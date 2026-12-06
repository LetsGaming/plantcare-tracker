import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API, createContractApp, type ContractApp } from './harness';

let app: ContractApp;

beforeAll(async () => {
  process.env.JWT_REFRESH_EXPIRATION = '2h';
  app = await createContractApp();
});
afterAll(() => app.close());

describe('refresh lifetime', () => {
  it('follows JWT_REFRESH_EXPIRATION for the cookie, the token and the session', async () => {
    const credentials = { username: 'lifetime-user', password: 'secret-pass' };
    await app.client.request({ method: 'post', url: `${API}/auth/register`, json: credentials });
    const before = Date.now();
    const res = await app.client.request({
      method: 'post',
      url: `${API}/auth/login`,
      json: credentials,
    });
    expect(res.status).toBe(200);

    const cookie = res.setCookies.find((c) => c.startsWith('refreshToken='))!;
    expect(cookie).toContain('Max-Age=7200');

    const token = cookie.split(';')[0].slice('refreshToken='.length);
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    expect(claims.exp - claims.iat).toBe(7200);

    const [session] = app.db.query<{ expires_at: number }>(
      'SELECT expires_at FROM sessions WHERE sid = ?',
      [claims.sid],
    );
    expect(session.expires_at - before).toBeGreaterThanOrEqual(7_200_000 - 1000);
    expect(session.expires_at - before).toBeLessThan(7_200_000 + 5000);
  });
});
