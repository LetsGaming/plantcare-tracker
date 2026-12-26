import { sql } from 'kysely';
import { getKysely } from '../../../core/database/db';
import {
  applyKeyset,
  containsText,
  toPage,
  type Page,
  type SearchTarget,
} from '../../../core/pagination';
import {
  coverOf,
  loadCoverMap,
  loadEntityImages,
  newestImageIdSql,
} from '../../images/infrastructure/imageRows';
import type {
  ComponentDetail,
  ComponentListItem,
  ComponentPageQuery,
  ComponentRepository,
  FinenessLevel,
} from '../domain/Component';

const COMPONENT_NAME: SearchTarget = { column: 'c.name', idColumn: 'c.id', fts: 'components_fts' };

export class SQLiteComponentRepository implements ComponentRepository {
  async findPage(query: ComponentPageQuery, sort: string): Promise<Page<ComponentListItem>> {
    let qb = getKysely()
      .selectFrom('components as c')
      .innerJoin('fineness_levels as fl', 'c.fineness_id', 'fl.id')
      .select([
        'c.id',
        'c.name',
        'c.fineness_id',
        'fl.name as fineness_name',
        newestImageIdSql('component', 'c.id').as('cover_id'),
      ]);
    if (query.q) qb = qb.where(containsText(query.q, COMPONENT_NAME));

    const rows = await applyKeyset(qb, {
      column: 'c.name',
      idColumn: 'c.id',
      direction: 'asc',
      cursor: query.cursor ? { s: sort, ...query.cursor } : null,
      limit: query.limit,
      collateNoCase: true,
    }).execute();

    const page = toPage(rows, {
      limit: query.limit,
      sort,
      key: (row) => ({ v: row.name, id: row.id }),
    });

    const covers = await loadCoverMap(page.items.map((r) => r.cover_id));

    return {
      nextCursor: page.nextCursor,
      items: page.items.map((r) => ({
        id: r.id,
        name: r.name,
        fineness_id: r.fineness_id,
        fineness_name: r.fineness_name,
        cover: r.cover_id === null ? null : (covers.get(r.cover_id) ?? null),
      })),
    };
  }

  async count(q: string | null): Promise<number> {
    let qb = getKysely()
      .selectFrom('components as c')
      .select(sql<number>`COUNT(*)`.as('n'));
    if (q) qb = qb.where(containsText(q, COMPONENT_NAME));
    const row = await qb.executeTakeFirstOrThrow();
    return Number(row.n);
  }

  async findById(id: number): Promise<ComponentDetail | null> {
    const row = await getKysely()
      .selectFrom('components as c')
      .innerJoin('fineness_levels as fl', 'c.fineness_id', 'fl.id')
      .select(['c.id', 'c.name', 'c.fineness_id', 'fl.name as fineness_name'])
      .where('c.id', '=', id)
      .executeTakeFirst();
    if (!row) return null;

    const images = (await loadEntityImages('component', [id])).get(id) ?? [];
    return { ...row, cover: coverOf(images), images };
  }

  async findFinenessLevels(): Promise<FinenessLevel[]> {
    const rows = await getKysely().selectFrom('fineness_levels').select(['id', 'name']).execute();
    return rows.map((r) => ({ fineness_id: r.id, fineness_name: r.name }));
  }

  async create(name: string, finenessId: number): Promise<number> {
    const result = await getKysely()
      .insertInto('components')
      .values({ name, fineness_id: finenessId })
      .executeTakeFirstOrThrow();
    return Number(result.insertId);
  }

  async update(id: number, fields: { name?: string; fineness?: number }): Promise<boolean> {
    const changes: { name?: string; fineness_id?: number } = {};
    if (fields.name !== undefined) changes.name = fields.name;
    if (fields.fineness !== undefined && Number.isInteger(fields.fineness) && fields.fineness > 0) {
      changes.fineness_id = fields.fineness;
    }
    if (!Object.keys(changes).length) return false;

    const result = await getKysely()
      .updateTable('components')
      .set(changes)
      .where('id', '=', id)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }

  async countSubstratesUsing(id: number): Promise<number> {
    const row = await getKysely()
      .selectFrom('substrate_components')
      .select((eb) => eb.fn.count<number>('substrate_id').distinct().as('n'))
      .where('component_id', '=', id)
      .executeTakeFirstOrThrow();
    return Number(row.n);
  }

  async delete(id: number): Promise<boolean> {
    const result = await getKysely()
      .deleteFrom('components')
      .where('id', '=', id)
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  }
}
