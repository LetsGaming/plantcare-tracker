/**
 * Repository tests against a real in-memory SQLite database built by the
 * migrations, so queries, constraints and migrations are exercised together.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.DB_PATH = ':memory:';

import { initDatabase, closeDb, getKysely, getSqlite } from '../../src/core/database/db';
import { migrationProvider } from '../../src/core/database/migrations';
import { SQLitePlantRepository } from '../../src/modules/plants/infrastructure/SQLitePlantRepository';
import { SQLiteSpeciesCatalog } from '../../src/modules/plants/infrastructure/SQLiteSpeciesCatalog';
import { SpeciesResolver } from '../../src/modules/plants/domain/SpeciesResolver';
import { SQLiteWateringRepository } from '../../src/modules/watering/infrastructure/SQLiteWateringRepository';
import { SQLiteSubstrateRepository } from '../../src/modules/substrate/infrastructure/SQLiteSubstrateRepository';
import { SQLiteComponentRepository } from '../../src/modules/components/infrastructure/SQLiteComponentRepository';
import { SQLiteUserRepository } from '../../src/modules/auth/infrastructure/SQLiteUserRepository';
import { SQLiteImageRepository } from '../../src/modules/images/infrastructure/SQLiteImageRepository';
import { SQLiteImageEntityLookup } from '../../src/modules/images/infrastructure/SQLiteImageEntityLookup';
import { SQLiteSourceHealthRepository } from '../../src/core/scrapeHealth/SQLiteSourceHealthRepository';

const users = new SQLiteUserRepository();
const plants = new SQLitePlantRepository((db) => new SpeciesResolver(new SQLiteSpeciesCatalog(db)));
const substrates = new SQLiteSubstrateRepository();
const components = new SQLiteComponentRepository();
const watering = new SQLiteWateringRepository();
const images = new SQLiteImageRepository();

let seq = 0;
const newUser = async () => (await users.create(`repo-user-${++seq}`, 'hash')).id;

beforeAll(async () => {
  await initDatabase();
});

afterAll(async () => {
  await closeDb();
});

describe('migrations', () => {
  it('records the baseline and seeds the lookup rows', async () => {
    const applied = await getKysely()
      .selectFrom('kysely_migration' as never)
      .selectAll()
      .execute();
    expect(applied.map((m) => (m as { name: string }).name)).toEqual(
      Object.keys(await migrationProvider.getMigrations()).sort(),
    );

    const roles = await getKysely().selectFrom('roles').select('name').orderBy('id').execute();
    expect(roles.map((r) => r.name)).toEqual(['admin', 'user', 'guest']);
    expect(await watering.findFertilizerTypes()).toHaveLength(2);
    expect(await components.findFinenessLevels()).toHaveLength(3);
  });

  it('can run again without changing anything', async () => {
    await initDatabase();
    const roles = await getKysely().selectFrom('roles').select('id').execute();
    expect(roles).toHaveLength(3);
  });
});

describe('SQLiteUserRepository', () => {
  it('creates a user with the least privileged named role and finds it case-insensitively', async () => {
    const { id } = await users.create('Alice', 'hash');
    const found = await users.findByUsername('alice');
    expect(found).toMatchObject({ id, username: 'Alice', role: 'user' });
  });

  it('returns null for an unknown user', async () => {
    expect(await users.findByUsername('ghost')).toBeNull();
  });

  it('updates only username and password', async () => {
    const id = await newUser();
    expect(await users.update(id, { username: `renamed-${id}`, role_id: 1 })).toBe(true);
    const found = await users.findByUsername(`renamed-${id}`);
    expect(found?.role).toBe('user');
  });

  it('returns false when no valid fields are given', async () => {
    expect(await users.update(await newUser(), { role_id: 99 })).toBe(false);
  });

  it('never edits or deletes the guest account', async () => {
    const guest = await users.findByUsername('guest');
    expect(await users.update(guest!.id, { username: 'x' })).toBe(false);
    expect(await users.delete(guest!.id)).toBe(false);
    expect(await users.findByUsername('guest')).not.toBeNull();
  });
});

describe('SQLitePlantRepository', () => {
  it('creates a plant, reuses a close species and reads it back with its substrate', async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('Mix', userId, false);
    const first = await plants.create({
      name: 'Monty',
      species: 'Monstera deliciosa',
      substrateId,
      isPublic: false,
      userId,
    });
    const second = await plants.create({
      name: 'Monty 2',
      species: 'monstera delicosa',
      substrateId,
      isPublic: true,
      userId,
    });

    const a = await plants.findById(first, userId, 0);
    const b = await plants.findById(second, userId, 0);
    expect(a).toMatchObject({ name: 'Monty', species: 'Monstera deliciosa' });
    expect(b?.species).toBe('Monstera deliciosa');
    expect(a?.substrate).toMatchObject({ substrate_id: substrateId, substrate_name: 'Mix' });
    expect(await getKysely().selectFrom('species').select('id').execute()).toHaveLength(1);
  });

  it('lists public plants and a user plants separately', async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, false);
    const priv = await plants.create({
      name: 'p',
      species: 'Aloe',
      substrateId,
      isPublic: false,
      userId,
    });
    const pub = await plants.create({
      name: 'q',
      species: 'Aloe',
      substrateId,
      isPublic: true,
      userId,
    });

    const query = { limit: 100, cursor: null, q: null, sort: 'created' as const };
    const mine = await plants.listMine(userId, query, 0);
    expect(mine.items.map((p) => p.plant_id).sort()).toEqual([priv, pub].sort());
    const publicIds = (await plants.listPublic(query)).items.map((p) => p.plant_id);
    expect(publicIds).toContain(pub);
    expect(publicIds).not.toContain(priv);
  });

  it('updates only for the owner and reports whether a row changed', async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, false);
    const id = await plants.create({
      name: 'p',
      species: 'Aloe',
      substrateId,
      isPublic: false,
      userId,
    });

    expect(await plants.update(id, userId, { name: 'renamed', isPublic: true })).toBe(true);
    expect(await plants.update(id, userId + 999, { name: 'x' })).toBe(false);
    expect(await plants.update(id, userId, {})).toBe(false);
    expect((await plants.findById(id, userId, 0))?.isPublic).toBe(true);
  });

  it('deletes only for the owner', async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, false);
    const id = await plants.create({
      name: 'p',
      species: 'Aloe',
      substrateId,
      isPublic: false,
      userId,
    });
    expect(await plants.delete(id, userId + 999)).toBe(false);
    expect(await plants.delete(id, userId)).toBe(true);
    expect(await plants.findById(id, userId, 0)).toBeNull();
  });

  it('returns images oldest first with absolute urls built from stored paths', async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, false);
    const id = await plants.create({
      name: 'p',
      species: 'Aloe',
      substrateId,
      isPublic: false,
      userId,
    });
    await images.create('plant', id, '/uploads/plant/new.webp', 200);
    await images.create('plant', id, '/uploads/plant/old.webp', 100);
    await images.create('plant', id, 'https://cdn.example/legacy.webp', 300);

    const plant = await plants.findById(id, userId, 0);
    expect(plant?.images.map((i) => i.url)).toEqual([
      'http://localhost:5000/uploads/plant/old.webp',
      'http://localhost:5000/uploads/plant/new.webp',
      'https://cdn.example/legacy.webp',
    ]);
    expect(plant?.cover?.url).toBe('https://cdn.example/legacy.webp');
  });

  it('does not leave a species behind when the plant insert fails', async () => {
    const userId = await newUser();
    await expect(
      plants.create({
        name: 'p',
        species: 'Phantom speciesus',
        substrateId: 987654,
        isPublic: false,
        userId,
      }),
    ).rejects.toThrow('Substrate not found');
    const left = await getKysely()
      .selectFrom('species')
      .select('id')
      .where('name', '=', 'Phantom speciesus')
      .execute();
    expect(left).toEqual([]);
  });
});

describe('SQLiteWateringRepository', () => {
  const setup = async () => {
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, false);
    const plantId = await plants.create({
      name: 'p',
      species: 'Aloe',
      substrateId,
      isPublic: false,
      userId,
    });
    return { userId, plantId };
  };

  it('creates records only for plants the user owns', async () => {
    const { userId, plantId } = await setup();
    const row = await watering.create(
      { plantId, date: 1_700_000_000, usedFertilizer: true, fertilizerTypeId: 1 },
      userId,
    );
    expect(row?.id).toBeGreaterThan(0);
    const foreign = await watering.create(
      { plantId, date: 1_700_000_000, usedFertilizer: false, fertilizerTypeId: null },
      userId + 999,
    );
    expect(foreign).toBeNull();
  });

  it('maps fertilizer data and booleans', async () => {
    const { userId, plantId } = await setup();
    await watering.create(
      { plantId, date: 1_700_000_000, usedFertilizer: true, fertilizerTypeId: 2 },
      userId,
    );
    const history = await watering.findHistory(plantId, userId, {
      limit: 10,
      cursor: null,
      withTotal: true,
    });
    const [record] = history!.rows;
    expect(history?.total).toBe(1);
    expect(record).toMatchObject({
      plant_id: plantId,
      used_fertilizer: true,
      fertilizer_type_id: 2,
      date: 1_700_000_000,
    });
    expect(await watering.findById(record.id, userId + 999)).toBeNull();
    expect(
      await watering.findHistory(plantId, userId + 999, {
        limit: 10,
        cursor: null,
        withTotal: false,
      }),
    ).toBeNull();
  });

  it('updates fields, allows clearing the fertilizer type, and scopes by owner', async () => {
    const { userId, plantId } = await setup();
    const created = await watering.create(
      { plantId, date: 1_700_000_000, usedFertilizer: true, fertilizerTypeId: 1 },
      userId,
    );
    const id = created!.id;
    const updated = await watering.update(id, userId, {
      usedFertilizer: false,
      fertilizerTypeId: null,
    });
    expect(updated).toMatchObject({ id, used_fertilizer: false, fertilizer_type_id: null });
    expect((await watering.findById(id, userId))?.fertilizer_type_id).toBeNull();
    expect(await watering.update(id, userId + 999, { date: 5 })).toBeNull();
    expect(await watering.delete(id, userId + 999)).toBeNull();
    expect(await watering.delete(id, userId)).toBe(plantId);
  });
});

describe('SQLiteSubstrateRepository', () => {
  it('collapses components and images and rounds parts to two decimals', async () => {
    const userId = await newUser();
    const perlite = await components.create('Perlite', 1);
    const coir = await components.create('Coco', 3);
    const substrateId = await substrates.create('Mix', userId, true, [
      { componentId: perlite, parts: 2.345 },
      { componentId: coir, parts: 3 },
    ]);
    await images.create('substrate', substrateId, 'http://h/a.webp');
    await images.create('substrate', substrateId, 'http://h/b.webp');

    const substrate = await substrates.findById(substrateId);
    expect(substrate?.components.map((c) => c.component_name).sort()).toEqual(['Coco', 'Perlite']);
    expect(substrate?.components.find((c) => c.component_name === 'Perlite')?.component_parts).toBe(
      2.35,
    );
    expect(substrate?.images).toHaveLength(2);
  });

  it('replaces the whole mix on update and refuses a foreign owner', async () => {
    const userId = await newUser();
    const a = await components.create('A', 1);
    const b = await components.create('B', 1);
    const substrateId = await substrates.create('Mix', userId, false, [
      { componentId: a, parts: 1 },
    ]);
    expect(
      await substrates.update(substrateId, userId, {
        components: [
          { componentId: a, parts: 4 },
          { componentId: b, parts: 2 },
        ],
      }),
    ).toBe(true);
    expect(await substrates.update(substrateId, userId + 999, { components: [] })).toBe(false);
    let substrate = await substrates.findById(substrateId);
    expect(substrate?.components.find((c) => c.component_id === a)?.component_parts).toBe(4);

    await substrates.update(substrateId, userId, { components: [{ componentId: b, parts: 1 }] });
    substrate = await substrates.findById(substrateId);
    expect(substrate?.components.map((c) => c.component_id)).toEqual([b]);
  });

  it('clones a substrate as a private copy with the mix and without images', async () => {
    const author = await newUser();
    const reader = await newUser();
    const perlite = await components.create('Perlite', 1);
    const sourceId = await substrates.create('Shared Mix', author, true, [
      { componentId: perlite, parts: 2.5 },
    ]);
    await images.create('substrate', sourceId, 'http://h/c.webp');

    expect(await substrates.findOwnCopyOf(sourceId, reader)).toBeNull();
    const copyId = await substrates.cloneFor(sourceId, reader);

    const copy = await substrates.findById(copyId);
    expect(copy).toMatchObject({
      substrate_name: 'Shared Mix',
      substrate_user_id: reader,
      is_public: false,
      source_substrate_id: sourceId,
      images: [],
    });
    expect(copy?.components.map((c) => [c.component_id, c.component_parts])).toEqual([
      [perlite, 2.5],
    ]);
    expect(await substrates.findOwnCopyOf(sourceId, reader)).toBe(copyId);
    expect(await substrates.findOwnCopyOf(sourceId, author)).toBeNull();
    expect((await substrates.findById(sourceId))?.source_substrate_id).toBeNull();
  });

  it('scopes updates and deletes to the owner', async () => {
    const userId = await newUser();
    const id = await substrates.create('Mix', userId, false);
    expect(await substrates.update(id, userId + 999, { name: 'x' })).toBe(false);
    expect(await substrates.update(id, userId, { name: 'y', isPublic: true })).toBe(true);
    expect(await substrates.delete(id, userId + 999)).toBe(false);
    expect(await substrates.delete(id, userId)).toBe(true);
  });
});

describe('SQLiteImageRepository', () => {
  it('stores, lists in date order, updates and deletes images', async () => {
    const entityId = 4242;
    const later = await images.create('plant', entityId, 'http://h/2.webp', 200);
    const earlier = await images.create('plant', entityId, 'http://h/1.webp', 100);

    expect((await images.findByEntity('plant', entityId)).map((i) => i.id)).toEqual([
      earlier,
      later,
    ]);
    expect(await images.findById(later)).toMatchObject({
      entityId,
      entityType: 'plant',
      url: 'http://h/2.webp',
    });

    await images.update(later, { uploadDate: 50 });
    expect((await images.findByEntity('plant', entityId))[0].id).toBe(later);

    await images.delete(later);
    expect(await images.findById(later)).toBeNull();
  });

  it('deletes every image of an entity and returns them', async () => {
    await images.create('substrate', 777, 'http://h/a.webp');
    await images.create('substrate', 777, 'http://h/b.webp');
    const removed = await images.deleteByEntity('substrate', 777);
    expect(removed).toHaveLength(2);
    expect(await images.findByEntity('substrate', 777)).toEqual([]);
  });

  it('defaults the upload date to now', async () => {
    const id = await images.create('component', 9, 'http://h/c.webp');
    expect((await images.findById(id))!.date).toBeGreaterThan(1_700_000_000);
  });
});

describe('SQLiteImageRepository conditional replace', () => {
  it('swaps the file only while the row still points at the expected one', async () => {
    const id = await images.create('plant', 987, '/uploads/plant/first.webp');
    const before = (await images.findById(id))!.url;

    expect(await images.update(id, { imageUrl: '/uploads/plant/second.webp' }, before)).toBe(true);
    expect(await images.update(id, { imageUrl: '/uploads/plant/third.webp' }, before)).toBe(false);
    expect((await images.findById(id))!.url).toContain('/uploads/plant/second.webp');
  });
});

describe('SQLiteImageEntityLookup', () => {
  it('resolves owner and visibility per entity type', async () => {
    const lookup = new SQLiteImageEntityLookup();
    const userId = await newUser();
    const substrateId = await substrates.create('S', userId, true);
    const componentId = await components.create('C', 1);

    expect(await lookup.find('substrate', substrateId)).toEqual({
      ownerId: userId,
      isPublic: true,
    });
    expect(await lookup.find('component', componentId)).toEqual({ ownerId: null, isPublic: true });
    expect(await lookup.find('plant', 987654)).toBeNull();
    expect(await lookup.find('component', 987654)).toBeNull();
  });
});

describe('SQLiteSourceHealthRepository', () => {
  it('upserts and reads source health rows', async () => {
    const repo = new SQLiteSourceHealthRepository();
    const row = {
      source_key: 'shopA',
      kind: 'sales' as const,
      seller: 'Shop A',
      status: 'ok' as const,
      active_strategy: 'selector' as const,
      last_item_count: 12,
      consecutive_failures: 0,
      last_success_at: '2026-10-08T10:00:00.000Z',
      last_failure_at: null,
      last_error: null,
      issues: [{ code: 'images_missing' as const, affected: 3, total: 12 }],
      updated_at: '2026-10-08T10:00:00.000Z',
    };
    await repo.upsert(row);
    expect(await (await repo.findByKey('shopA'))?.issues).toEqual(row.issues);

    await repo.upsert({
      ...row,
      status: 'failing',
      consecutive_failures: 2,
      last_error: 'boom',
      issues: [],
    });

    expect(await repo.findByKey('shopA')).toMatchObject({
      status: 'failing',
      consecutive_failures: 2,
      issues: [],
    });
    expect((await repo.findAll()).map((r) => r.source_key)).toContain('shopA');
    expect(await repo.findByKey('missing')).toBeNull();
  });
});

describe('connection', () => {
  it('enforces foreign keys', () => {
    expect(getSqlite().pragma('foreign_keys', { simple: true })).toBe(1);
  });
});
