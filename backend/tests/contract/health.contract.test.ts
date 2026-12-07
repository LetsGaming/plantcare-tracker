import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Embedder } from '../../src/modules/recognition/domain/Recognition';
import { API, createContractApp, type ContractApp } from './harness';

let app: ContractApp;

beforeAll(async () => {
  app = await createContractApp({
    recognition: { loadEmbedder: () => new Promise<Embedder | null>(() => undefined) },
  });
});
afterAll(() => app.close());

describe('health with a model still loading', () => {
  it('shows only the status and the database state to anyone', async () => {
    const res = await app.client.request({ method: 'get', url: `${API}/health` });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'connected' });
  });

  it('reports not ready until recognition has loaded', async () => {
    const res = await app.client.request({ method: 'get', url: `${API}/health/ready` });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ready: false });
  });
});

describe('health details', () => {
  const url = `${API}/health/details`;

  it('answers 401 without a token', async () => {
    const res = await app.client.request({ method: 'get', url });
    expect(res.status).toBe(401);
  });

  it('answers 403 for a regular user', async () => {
    const user = await app.signIn('user');
    const res = await app.client.request({ method: 'get', url, headers: user.auth });
    expect(res.status).toBe(403);
  });

  it('reports every field to an admin', async () => {
    const admin = await app.signIn('admin');
    const res = await app.client.request({ method: 'get', url, headers: admin.auth });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data).toMatchObject({ status: 'ok', db: 'connected', version: 'v2' });
    expect(data.uptime_s).toBeGreaterThanOrEqual(0);
    expect(data.rss_mb).toBeGreaterThan(0);
    for (const key of ['p50_ms', 'p99_ms', 'max_ms']) {
      expect(Number.isFinite(data.event_loop_delay[key])).toBe(true);
    }
    expect(data.migration).toMatch(/^[0-9]{4}_/);
    expect(data.data_free_mb).toBeGreaterThan(0);
    expect(data.sales_last_refresh).toBeNull();
    expect(data.recognition).toBe('loading');
  });

  it('reports the time of the last successful sales refresh', async () => {
    app.db.execute(
      `INSERT INTO sales_source_state (source_key, last_success_at) VALUES ('alpha', 1700000000000)`,
    );
    const admin = await app.signIn('admin');
    const res = await app.client.request({ method: 'get', url, headers: admin.auth });
    expect(res.body.data.sales_last_refresh).toBe(1700000000000);
  });
});
