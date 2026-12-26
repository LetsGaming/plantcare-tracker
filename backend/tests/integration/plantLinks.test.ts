import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql, type Kysely } from 'kysely';
import { LINK_TTL_MS } from '../../src/modules/care/application/findCareLinks';
import { SQLitePlantLinkRepository } from '../../src/modules/care/infrastructure/SQLitePlantLinkRepository';
import { SQLiteSalesRepository } from '../../src/modules/sales/infrastructure/SQLiteSalesRepository';
import { up, down } from '../../src/core/database/migrations/0014_plant_links';
import { createContractApp, type ContractApp } from '../contract/harness';

let app: ContractApp;
let db: Kysely<unknown>;
const links = new SQLitePlantLinkRepository();

beforeAll(async () => {
  app = await createContractApp();
  db = (await import('../../src/core/database/db')).getKysely() as unknown as Kysely<unknown>;
});
afterAll(() => app.close());

const link = { url: 'https://shop.example/p', title: 'Monstera deliciosa' };

describe('SQLitePlantLinkRepository', () => {
  it('keeps a link and a "no link" apart from nothing stored', async () => {
    await links.save('monstera deliciosa', 'shop', link, 1_000);
    await links.save('monstera deliciosa', 'other', null, 1_000);

    await expect(links.get('monstera deliciosa', 'shop', 0)).resolves.toEqual(link);
    await expect(links.get('monstera deliciosa', 'other', 0)).resolves.toBeNull();
    await expect(links.get('monstera deliciosa', 'third', 0)).resolves.toBeUndefined();
  });

  it('replaces an entry and drops expired ones', async () => {
    await links.save('monstera deliciosa', 'shop', null, 2_000);
    await expect(links.get('monstera deliciosa', 'shop', 0)).resolves.toBeNull();
    await expect(links.get('monstera deliciosa', 'shop', 2_001)).resolves.toBeUndefined();

    await links.save('pilea', 'shop', null, 2_000 + LINK_TTL_MS + 1);
    await expect(links.get('monstera deliciosa', 'shop', 0)).resolves.toBeUndefined();
  });

  it('has a down step', async () => {
    const count = async () =>
      (await sql`SELECT name FROM sqlite_master WHERE name = 'plant_links'`.execute(db)).rows
        .length;
    await down(db);
    expect(await count()).toBe(0);
    await up(db);
    expect(await count()).toBe(1);
  });
});

describe('findActiveByName', () => {
  it('matches a part of the name literally, among active items only', async () => {
    const insert = (id: string, name: string, active: number) =>
      app.db.execute(
        `INSERT INTO sales_items (sale_id, source_key, seller, name, link, new_price,
          first_seen_at, last_seen_at, scraped_at, active) VALUES (?, 's', 'S', ?, 'https://x.example', 1, 1, 1, 1, ?)`,
        [id, name, active],
      );
    insert('a', 'MONSTERA deliciosa', 1);
    insert('b', 'Monstera gone', 0);
    insert('c', 'Mon_tera', 1);

    const repo = new SQLiteSalesRepository();
    expect((await repo.findActiveByName('monstera')).map((r) => r.sale_id)).toEqual(['a']);
    expect((await repo.findActiveByName('mon_')).map((r) => r.sale_id)).toEqual(['c']);
  });
});
