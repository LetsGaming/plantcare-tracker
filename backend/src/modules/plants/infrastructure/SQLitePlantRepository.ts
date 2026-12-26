import { sql, type Kysely } from 'kysely';
import { getKysely } from '../../../core/database/db';
import type { Database } from '../../../core/database/schema';
import { applyKeyset, toPage } from '../../../core/pagination';
import { coverOf, loadCoverMap, loadEntityImages } from '../../images/infrastructure/imageRows';
import { summaryColumns, summaryFromRow } from '../../watering/infrastructure/wateringSummary';
import { resolveSubstrateFor } from './resolveSubstrate';
import type { TimeZoneRef } from '../../../core/utils/timeZone';
import type { SpeciesResolver } from '../domain/SpeciesResolver';
import type {
  PlantRepository,
  CreatePlantDTO,
  UpdatePlantDTO,
  PlantListItem,
  PlantListPage,
  PlantListQuery,
  PlantOwnership,
} from '../domain/Plant';
import { Plant } from '../domain/Plant';
import {
  MS_PER_SECOND,
  SORT_KEYSET,
  countPlants,
  filteredPlants,
  hasSummary,
  imageCount,
  newestImageId,
  ownerOnly,
  toSubstrate,
  visibleSubstrate,
  type ListRow,
  type ListScope,
} from './plantQueries';

export class SQLitePlantRepository implements PlantRepository {
  /** Built on the given executor so a species insert and the plant write share a transaction. */
  constructor(private readonly speciesFor: (db: Kysely<Database>) => SpeciesResolver) {}

  listMine(userId: number, query: PlantListQuery, tz: TimeZoneRef): Promise<PlantListPage> {
    return this.list({ kind: 'mine', userId }, query, tz);
  }

  listPublic(query: PlantListQuery): Promise<PlantListPage> {
    return this.list({ kind: 'public' }, query, null);
  }

  private async list(
    scope: ListScope,
    query: PlantListQuery,
    tz: TimeZoneRef | null,
  ): Promise<PlantListPage> {
    const cursor = query.cursor;
    const selected = filteredPlants(scope, query.q)
      .leftJoin('substrates as s', (join) =>
        join
          .onRef('p.substrate_id', '=', 's.id')
          .on(visibleSubstrate(scope.kind === 'mine' ? scope.userId : null)),
      )
      .select([
        'p.id as plant_id',
        'p.name as plant_name',
        'p.user_id as user_id',
        'p.is_public as is_public',
        'p.created_at as created_at',
        'species.name as species_name',
        's.id as substrate_id',
        's.name as substrate_name',
        newestImageId.as('cover_id'),
        imageCount.as('image_count'),
      ])
      .$if(tz !== null, (qb) => {
        const summary = summaryColumns('p.id', tz as TimeZoneRef);
        return qb.select([
          summary.last_watered_sec.as('last_watered_sec'),
          summary.last_fertilized_sec.as('last_fertilized_sec'),
          summary.first_watered_sec.as('first_watered_sec'),
          summary.distinct_local_days.as('distinct_local_days'),
        ]);
      });

    const rows: ListRow[] = await applyKeyset(selected, {
      ...SORT_KEYSET[query.sort],
      idColumn: 'p.id',
      cursor,
      limit: query.limit,
    }).execute();

    // The cursor carries the stored values, not the DTO values.
    const page = toPage(rows, {
      limit: query.limit,
      sort: query.sort,
      key: (row) => ({
        v: query.sort === 'name' ? row.plant_name : row.created_at,
        id: row.plant_id,
      }),
    });

    const covers = await loadCoverMap(page.items.map((row) => row.cover_id));
    const items = page.items.map((row): PlantListItem => ({
      plant_id: row.plant_id,
      plant_name: row.plant_name,
      user_id: row.user_id,
      is_public: Boolean(row.is_public),
      created_at: row.created_at * MS_PER_SECOND,
      species_name: row.species_name,
      substrate: toSubstrate(row),
      cover: row.cover_id === null ? null : (covers.get(row.cover_id) ?? null),
      image_count: row.image_count,
      watering: tz !== null && hasSummary(row) ? summaryFromRow(row, tz) : null,
    }));

    const result: PlantListPage = { items, nextCursor: page.nextCursor };
    if (query.cursor === null) {
      const counted = await countPlants(scope, query.q).executeTakeFirstOrThrow();
      result.total = counted.n;
    }
    return result;
  }

  async findById(id: number, viewerId: number | null, tz: TimeZoneRef): Promise<Plant | null> {
    const summary = ownerOnly(summaryColumns('p.id', tz), viewerId);
    const row = await getKysely()
      .selectFrom('plants as p')
      .leftJoin('species', 'p.species_id', 'species.id')
      .leftJoin('substrates as s', (join) =>
        join.onRef('p.substrate_id', '=', 's.id').on(visibleSubstrate(viewerId)),
      )
      .select([
        'p.id as plant_id',
        'p.name as plant_name',
        'p.user_id as user_id',
        'p.is_public as is_public',
        'p.created_at as created_at',
        'species.name as species_name',
        's.id as substrate_id',
        's.name as substrate_name',
        summary.last_watered_sec.as('last_watered_sec'),
        summary.last_fertilized_sec.as('last_fertilized_sec'),
        summary.first_watered_sec.as('first_watered_sec'),
        summary.distinct_local_days.as('distinct_local_days'),
      ])
      .where('p.id', '=', id)
      .executeTakeFirst();
    if (!row) return null;

    const images = (await loadEntityImages('plant', [id])).get(id) ?? [];

    return new Plant({
      plant_id: row.plant_id,
      plant_name: row.plant_name,
      user_id: row.user_id,
      is_public: Boolean(row.is_public),
      created_at: row.created_at * MS_PER_SECOND,
      species_name: row.species_name,
      substrate: toSubstrate(row),
      cover: coverOf(images),
      image_count: images.length,
      watering:
        viewerId !== null && viewerId === row.user_id
          ? summaryFromRow({ ...row, distinct_local_days: row.distinct_local_days ?? 0 }, tz)
          : null,
      images,
    });
  }

  async findOwnership(id: number): Promise<PlantOwnership | null> {
    const row = await getKysely()
      .selectFrom('plants')
      .select(['user_id', 'substrate_id'])
      .where('id', '=', id)
      .executeTakeFirst();
    return row ? { userId: row.user_id, substrateId: row.substrate_id } : null;
  }

  async create(dto: CreatePlantDTO): Promise<number> {
    return getKysely()
      .transaction()
      .execute(async (trx) => {
        const speciesId = await this.speciesFor(trx).resolve(dto.species);
        const substrateId =
          dto.substrateId == null
            ? null
            : await resolveSubstrateFor(trx, dto.substrateId, dto.userId);
        const result = await trx
          .insertInto('plants')
          .values({
            name: dto.name,
            species_id: speciesId,
            substrate_id: substrateId,
            is_public: dto.isPublic ? 1 : 0,
            user_id: dto.userId,
            created_at: sql<number>`strftime('%s', 'now')`,
          })
          .executeTakeFirstOrThrow();
        return Number(result.insertId);
      });
  }

  async update(id: number, userId: number, dto: UpdatePlantDTO): Promise<boolean> {
    return getKysely()
      .transaction()
      .execute(async (trx) => {
        const changes: {
          name?: string;
          species_id?: number | null;
          substrate_id?: number | null;
          is_public?: number;
        } = {};
        if (dto.name !== undefined) changes.name = dto.name;
        if (dto.species !== undefined) {
          changes.species_id = await this.speciesFor(trx).resolve(dto.species);
        }
        if (dto.substrateId !== undefined) {
          if (dto.substrateId !== null) {
            const owned = await trx
              .selectFrom('plants')
              .select('id')
              .where('id', '=', id)
              .where('user_id', '=', userId)
              .executeTakeFirst();
            if (!owned) return false;
          }
          changes.substrate_id =
            dto.substrateId === null
              ? null
              : await resolveSubstrateFor(trx, dto.substrateId, userId);
        }
        if (dto.isPublic !== undefined) changes.is_public = dto.isPublic ? 1 : 0;
        if (Object.keys(changes).length === 0) return false;

        const result = await trx
          .updateTable('plants')
          .set(changes)
          .where('id', '=', id)
          .where('user_id', '=', userId)
          .executeTakeFirst();
        return Number(result.numUpdatedRows) > 0;
      });
  }

  async delete(id: number, userId: number): Promise<boolean> {
    const result = await getKysely()
      .deleteFrom('plants')
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }
}
