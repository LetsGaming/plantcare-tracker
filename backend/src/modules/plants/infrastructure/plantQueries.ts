import { sql, type RawBuilder, type SqlBool } from 'kysely';
import { getKysely } from '../../../core/database/db';
import {
  containsLike,
  containsText,
  indexedIds,
  trigramPhrase,
  type KeysetOptions,
  type SearchTarget,
} from '../../../core/pagination';
import { newestImageIdSql } from '../../images/infrastructure/imageRows';
import type { SummaryColumns, SummaryRow } from '../../watering/infrastructure/wateringSummary';
import type { PlantSort, SubstrateRef } from '../domain/Plant';

export const MS_PER_SECOND = 1000;

export interface PlantBaseRow {
  plant_id: number;
  plant_name: string;
  user_id: number;
  is_public: number;
  created_at: number;
  species_name: string | null;
  substrate_id: number | null;
  substrate_name: string | null;
}

export interface ListRow extends PlantBaseRow, Partial<SummaryRow> {
  cover_id: number | null;
  image_count: number;
}

export const hasSummary = (row: ListRow): row is ListRow & SummaryRow =>
  row.distinct_local_days !== undefined;

export type ListScope = { kind: 'mine'; userId: number } | { kind: 'public' };

export const SORT_KEYSET: Record<
  PlantSort,
  Pick<KeysetOptions, 'column' | 'direction' | 'collateNoCase'>
> = {
  created: { column: 'p.created_at', direction: 'desc' },
  name: { column: 'p.name', direction: 'asc', collateNoCase: true },
};

export const toSubstrate = (row: PlantBaseRow): SubstrateRef | null =>
  row.substrate_id
    ? { substrate_id: row.substrate_id, substrate_name: row.substrate_name ?? '' }
    : null;

/** SQLite then evaluates the subquery only for the viewer's own plants. */
export const ownerOnly = (
  columns: SummaryColumns,
  viewerId: number | null,
): { [K in keyof SummaryColumns]: RawBuilder<number | null> } => {
  const guard = <T>(column: RawBuilder<T>): RawBuilder<T | null> =>
    sql<T | null>`CASE WHEN p.user_id = ${viewerId} THEN ${column} END`;
  return {
    last_watered_sec: guard(columns.last_watered_sec),
    last_fertilized_sec: guard(columns.last_fertilized_sec),
    first_watered_sec: guard(columns.first_watered_sec),
    distinct_local_days: guard(columns.distinct_local_days),
  };
};

export const newestImageId = newestImageIdSql('plant', 'p.id');
export const imageCount = sql<number>`(SELECT COUNT(*) FROM images i WHERE i.entity_type = 'plant' AND i.entity_id = p.id)`;

export const visibleSubstrate = (viewerId: number | null) =>
  sql<SqlBool>`(s.is_public = 1 OR p.user_id = ${viewerId})`;

export const scopePredicate = (scope: ListScope) =>
  scope.kind === 'mine' ? sql<SqlBool>`p.user_id = ${scope.userId}` : sql<SqlBool>`p.is_public = 1`;

const PLANT_NAME: SearchTarget = { column: 'p.name', idColumn: 'p.id', fts: 'plants_fts' };

/** Own plants are also found by species name. */
const ownPlantSearch = (q: string): RawBuilder<SqlBool> => {
  const like = sql<SqlBool>`(${containsLike('p.name', q)} OR ${containsLike('species.name', q)})`;
  const phrase = trigramPhrase(q);
  if (phrase === null) return like;
  return sql<SqlBool>`(p.id IN (${indexedIds('plants_fts', phrase)}
    UNION ALL SELECT sp.id FROM plants sp WHERE sp.species_id IN (${indexedIds('species_fts', phrase)}))
    AND ${like})`;
};

const searchPredicate = (scope: ListScope, q: string) =>
  scope.kind === 'mine' ? ownPlantSearch(q) : containsText(q, PLANT_NAME);

/** The public predicate is a literal so the partial indexes apply. */
export const filteredPlants = (scope: ListScope, q: string | null) => {
  let qb = getKysely()
    .selectFrom('plants as p')
    .leftJoin('species', 'p.species_id', 'species.id')
    .where(scopePredicate(scope));
  if (q) qb = qb.where(searchPredicate(scope, q));
  return qb;
};

export const countPlants = (scope: ListScope, q: string | null) => {
  const count = sql<number>`COUNT(*)`.as('n');
  // Only the own search reads the species name, so only it needs the join.
  if (q && scope.kind === 'mine') return filteredPlants(scope, q).select(count);
  let qb = getKysely().selectFrom('plants as p').where(scopePredicate(scope));
  if (q) qb = qb.where(containsText(q, PLANT_NAME));
  return qb.select(count);
};
