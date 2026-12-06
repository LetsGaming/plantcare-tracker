import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { API, createContractApp, type ContractApp } from './harness';

let app: ContractApp;

beforeAll(async () => {
  app = await createContractApp();
});
afterAll(() => app.close());

const login = (username: string, ip?: string) =>
  app.client.request({
    method: 'post',
    url: `${API}/auth/login`,
    headers: ip ? { 'x-forwarded-for': ip } : undefined,
    json: { username, password: 'wrong-password' },
  });

describe('login account throttle', () => {
  it('counts spelling variants of one username in the same bucket', async () => {
    const variants = ['Victim', 'victim', ' VICTIM ', 'vIcTiM'];
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await login(variants[i % variants.length])).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('does not let one client lock the account for another client address', async () => {
    for (let i = 0; i < 11; i++) await login('target', '203.0.113.7');
    expect((await login('target', '203.0.113.7')).status).toBe(429);
    expect((await login('target', '203.0.113.8')).status).toBe(401);
  });

  it('caps attempts against one account across many addresses', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 101; i++)
      statuses.push((await login('spread', `198.51.100.${i + 1}`)).status);
    expect(statuses.slice(0, 100).every((s) => s === 401)).toBe(true);
    expect(statuses[100]).toBe(429);
  });
});
