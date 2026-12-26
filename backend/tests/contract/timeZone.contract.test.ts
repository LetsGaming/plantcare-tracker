import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { API, createContractApp, type ContractApp } from './harness';

type Auth = Record<string, string>;

let app: ContractApp;

beforeAll(async () => {
  app = await createContractApp();
});

afterAll(async () => {
  await app.close();
});

/** 23:30 in Berlin before the clocks moved forward, and 23:30 two days later. */
const BEFORE_CHANGE = Date.UTC(2026, 2, 28, 22, 30);
const AFTER_CHANGE = Date.UTC(2026, 2, 30, 21, 30);
/** The same Berlin day in winter, but two days with the summer offset. */
const WINTER_NOON = Date.UTC(2026, 0, 10, 10);
const WINTER_NIGHT = Date.UTC(2026, 0, 10, 22, 30);

const SUMMER_OFFSET = 120;
const ZONE = 'Europe/Berlin';

const call = (
  method: 'get' | 'post' | 'patch' | 'delete',
  url: string,
  auth: Auth,
  json?: object,
) => app.client.request({ method, url: `${API}${url}`, headers: auth, json });

const setup = async () => {
  const owner = await app.signIn('user');
  const res = await call('post', '/plants', owner.auth, { name: 'Zoned' });
  return { auth: owner.auth, plantId: res.body.data.plant_id as number };
};

const water = (auth: Auth, plantId: number, date: number, extra: object = {}) =>
  call('post', `/watering/${plantId}`, auth, { date, ...extra });

const zoned = { tz_offset: SUMMER_OFFSET, tz_name: ZONE };
const zonedQuery = `tz_offset=${SUMMER_OFFSET}&tz_name=${encodeURIComponent(ZONE)}`;

const listed = async (auth: Auth, plantId: number, query: string) => {
  const res = await call('get', `/plants?scope=mine&limit=100&${query}`, auth);
  return res.body.data.items.find((p: { plant_id: number }) => p.plant_id === plantId).watering;
};

describe('tz_name', () => {
  it('uses the offset of each date in the list, the plant and every watering write', async () => {
    const { auth, plantId } = await setup();
    await water(auth, plantId, BEFORE_CHANGE);
    const second = await water(auth, plantId, AFTER_CHANGE, zoned);
    expect(second.body.data.summary.avg_interval_days).toBe(2);
    expect((await listed(auth, plantId, zonedQuery)).avg_interval_days).toBe(2);
    expect((await listed(auth, plantId, `tz_offset=${SUMMER_OFFSET}`)).avg_interval_days).toBe(1);

    const single = await call('get', `/plants/${plantId}?${zonedQuery}`, auth);
    expect(single.body.data.watering.avg_interval_days).toBe(2);
    const renamed = await call('patch', `/plants/${plantId}`, auth, { name: 'Z2', ...zoned });
    expect(renamed.body.data.watering.avg_interval_days).toBe(2);

    const edited = await call('patch', `/watering/${second.body.data.record.id}`, auth, {
      usedFertilizer: true,
      ...zoned,
    });
    expect(edited.body.data.summary.avg_interval_days).toBe(2);
  });

  it('counts watering days in the zone, also in batch writes and deletes', async () => {
    const { auth, plantId } = await setup();
    await water(auth, plantId, WINTER_NOON);
    const batch = await call('post', '/watering/batch', auth, {
      date: WINTER_NIGHT,
      entries: [{ plantId }],
      ...zoned,
    });
    expect(batch.body.data.summaries[plantId].avg_interval_days).toBeNull();

    const extra = await water(auth, plantId, Date.UTC(2026, 0, 12, 10));
    const removed = await call(
      'delete',
      `/watering/${extra.body.data.record.id}?${zonedQuery}`,
      auth,
    );
    expect(removed.body.data.summary.avg_interval_days).toBeNull();

    const another = await water(auth, plantId, Date.UTC(2026, 0, 12, 10));
    const batchRemoved = await call('post', '/watering/batch/delete', auth, {
      ids: [another.body.data.record.id],
      ...zoned,
    });
    expect(batchRemoved.body.data.summaries[plantId].avg_interval_days).toBeNull();
  });

  it.each(['Mars/Olympus', ''])('falls back to tz_offset for the name %j', async (name) => {
    const { auth, plantId } = await setup();
    await water(auth, plantId, BEFORE_CHANGE);
    const second = await water(auth, plantId, AFTER_CHANGE, {
      tz_offset: SUMMER_OFFSET,
      tz_name: name,
    });
    expect(second.status).toBe(201);
    expect(second.body.data.summary.avg_interval_days).toBe(1);
  });

  it('still rejects an invalid tz_offset next to a valid name', async () => {
    const { auth, plantId } = await setup();
    const res = await water(auth, plantId, BEFORE_CHANGE, { tz_offset: 9999, tz_name: ZONE });
    expect(res.status).toBe(400);
  });
});
