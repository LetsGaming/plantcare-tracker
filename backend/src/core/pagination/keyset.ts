/** The sort column must be NOT NULL: a NULL breaks the row-value comparison. */

import { sql, type SelectQueryBuilder, type SqlBool } from 'kysely';
import { encodeCursor, type Cursor, type CursorValue } from './cursor';

export type SortDirection = 'asc' | 'desc';

export interface KeysetOptions {
  column: string;
  idColumn: string;
  direction: SortDirection;
  cursor: Cursor | null;
  limit: number;
  collateNoCase?: boolean;
}

export const applyKeyset = <DB, TB extends keyof DB, O>(
  qb: SelectQueryBuilder<DB, TB, O>,
  options: KeysetOptions,
): SelectQueryBuilder<DB, TB, O> => {
  const column = options.collateNoCase
    ? sql`${sql.ref(options.column)} COLLATE NOCASE`
    : sql`${sql.ref(options.column)}`;
  const id = sql`${sql.ref(options.idColumn)}`;
  const operator = options.direction === 'desc' ? sql.raw('<') : sql.raw('>');

  let query = qb;
  if (options.cursor) {
    // SQLite does not turn a row-value seek on a NOCASE column into an index range. This redundant
    // bound keeps deep pages from scanning the skipped rows.
    const bound = options.direction === 'desc' ? sql.raw('<=') : sql.raw('>=');
    query = query
      .where(sql<SqlBool>`${column} ${bound} ${options.cursor.v}`)
      .where(
        sql<SqlBool>`(${column}, ${id}) ${operator} (${options.cursor.v}, ${options.cursor.id})`,
      );
  }
  return query
    .orderBy(column, options.direction)
    .orderBy(id, options.direction)
    .limit(options.limit + 1);
};

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export const emptyPage = <T>(cursor: unknown): Page<T> & { total?: number } => ({
  items: [],
  nextCursor: null,
  ...(cursor === null ? { total: 0 } : {}),
});

export interface ToPageOptions<T> {
  limit: number;
  sort: string;
  key: (row: T) => { v: CursorValue; id: CursorValue };
}

export const toPage = <T>(rows: T[], options: ToPageOptions<T>): Page<T> => {
  if (rows.length <= options.limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, options.limit);
  const last = options.key(items[items.length - 1]);
  return { items, nextCursor: encodeCursor({ s: options.sort, v: last.v, id: last.id }) };
};
