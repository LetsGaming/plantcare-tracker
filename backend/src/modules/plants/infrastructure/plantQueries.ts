import { sql, type RawBuilder, type SqlBool } from 'kysely';
import { getKysely } from '../../../core/database/db';
import { containsLike, type KeysetOptions } from '../../../core/pagination';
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

/** Wraps each summary subquery so SQLite evaluates it only for the viewer's own plant. */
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

/** A plant always uses a substrate of its own owner; a private one is shown only to that owner. */
export const visibleSubstrate = (viewerId: number | null) =>
  sql<SqlBool>`(s.is_public = 1 OR p.user_id = ${viewerId})`;

export const scopePredicate = (scope: ListScope) =>
  scope.kind === 'mine' ? sql<SqlBool>`p.user_id = ${scope.userId}` : sql<SqlBool>`p.is_public = 1`;

/** Plants with their species, filtered by scope and search. The public predicate is a literal so the partial indexes apply. */
export const filteredPlants = (scope: ListScope, q: string | null) => {
  let qb = getKysely()
    .selectFrom('plants as p')
    .leftJoin('species', 'p.species_id', 'species.id')
    .where(scopePredicate(scope));
  if (q) {
    qb = qb.where((eb) =>
      scope.kind === 'mine'
        ? eb.or([containsLike('p.name', q), containsLike('species.name', q)])
        : containsLike('p.name', q),
    );
  }
  return qb;
};

/** The total joins species only when the species name is searched (mine with q). */
export const countPlants = (scope: ListScope, q: string | null) => {
  const base = getKysely().selectFrom('plants as p');
  if (q && scope.kind === 'mine') {
    return base
      .leftJoin('species', 'p.species_id', 'species.id')
      .where(scopePredicate(scope))
      .where((eb) => eb.or([containsLike('p.name', q), containsLike('species.name', q)]))
      .select(sql<number>`COUNT(*)`.as('n'));
  }
  let qb = base.where(scopePredicate(scope));
  if (q) qb = qb.where(containsLike('p.name', q));
  return qb.select(sql<number>`COUNT(*)`.as('n'));
};
