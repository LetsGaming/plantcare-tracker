import { sql, type RawBuilder, type SqlBool } from 'kysely';
import { ValidationError } from '../errors';
import { LIST } from '../config/constants';
import { decodeCursor, type Cursor, type CursorTypes } from './cursor';
import type { SortDirection } from './keyset';

export interface SortSpec extends CursorTypes {
  direction?: SortDirection;
}

export const CREATED_OR_NAME_SORTS = {
  created: { valueType: 'number', idType: 'number', direction: 'desc' },
  name: { valueType: 'string', idType: 'number', direction: 'asc' },
} as const satisfies Readonly<Record<string, SortSpec>>;

export interface ListQueryOptions<S extends string, Sc extends string> {
  sorts: readonly S[] | Readonly<Record<S, SortSpec>>;
  defaultSort: S;
  cursorParam?: string;
  defaultLimit?: number;
  scopes?: readonly Sc[];
  defaultScope?: Sc;
}

export interface ListQuery<S extends string, Sc extends string> {
  limit: number;
  cursor: Cursor | null;
  q: string | null;
  sort: S;
  scope: Sc | null;
}

const single = (query: Record<string, unknown>, key: string): string | undefined => {
  const value = query[key];
  if (value === undefined) return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') {
    throw new ValidationError(`Query parameter "${key}" must be given once.`, { [key]: 'invalid' });
  }
  return value;
};

const parseLimit = (raw: string | undefined, fallback: number): number => {
  if (raw === undefined || raw.trim() === '') return Math.min(fallback, LIST.MAX_LIMIT);
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new ValidationError('limit must be a positive integer.', { limit: 'invalid' });
  }
  return Math.min(value, LIST.MAX_LIMIT);
};

const parseQ = (raw: string | undefined): string | null => {
  const q = raw?.trim();
  if (!q) return null;
  if (q.length > LIST.MAX_QUERY_LENGTH) {
    throw new ValidationError(`q must be at most ${LIST.MAX_QUERY_LENGTH} characters.`, {
      q: 'too_long',
    });
  }
  return q;
};

const pick = <T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  fallback: T,
  key: string,
): T => {
  if (raw === undefined || raw === '') return fallback;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new ValidationError(`${key} must be one of: ${allowed.join(', ')}.`, {
      [key]: 'invalid',
    });
  }
  return raw as T;
};

export const parseListQuery = <S extends string, Sc extends string = never>(
  query: unknown,
  options: ListQueryOptions<S, Sc>,
): ListQuery<S, Sc> => {
  const record = (query ?? {}) as Record<string, unknown>;
  const sortKeys = (
    Array.isArray(options.sorts) ? options.sorts : Object.keys(options.sorts)
  ) as readonly S[];
  const sort = pick(single(record, 'sort'), sortKeys, options.defaultSort, 'sort');
  const spec: SortSpec = Array.isArray(options.sorts)
    ? {}
    : (options.sorts as Readonly<Record<S, SortSpec>>)[sort];

  let scope: Sc | null = null;
  if (options.scopes?.length) {
    const fallback = options.defaultScope ?? options.scopes[0];
    scope = pick(single(record, 'scope'), options.scopes, fallback, 'scope');
  }

  const rawCursor = single(record, options.cursorParam ?? 'cursor');
  return {
    limit: parseLimit(single(record, 'limit'), options.defaultLimit ?? LIST.DEFAULT_LIMIT),
    cursor: rawCursor
      ? decodeCursor(rawCursor, sort, { valueType: spec.valueType, idType: spec.idType })
      : null,
    q: parseQ(single(record, 'q')),
    sort,
    scope,
  };
};

/** Pair with `ESCAPE '\'`. */
export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

export const containsLike = (column: string, q: string): RawBuilder<SqlBool> =>
  sql<SqlBool>`${sql.ref(column)} LIKE '%' || ${escapeLike(q)} || '%' ESCAPE '\\'`;

const TRIGRAM_LENGTH = 3;

/** Null when the trigram index cannot answer: it needs three characters and stops at NUL. */
export const trigramPhrase = (q: string): string | null =>
  [...q].length < TRIGRAM_LENGTH || q.includes('\0') ? null : `"${q.replaceAll('"', '""')}"`;

export const indexedIds = (fts: string, phrase: string): RawBuilder<number> =>
  sql<number>`SELECT rowid FROM ${sql.table(fts)} WHERE ${sql.table(fts)} MATCH ${phrase}`;

export interface SearchTarget {
  column: string;
  idColumn: string;
  fts: string;
}

/** The index narrows the rows, LIKE decides: the index also folds case beyond ASCII. */
export const containsText = (q: string, target: SearchTarget): RawBuilder<SqlBool> => {
  const like = containsLike(target.column, q);
  const phrase = trigramPhrase(q);
  if (phrase === null) return like;
  return sql<SqlBool>`(${sql.ref(target.idColumn)} IN (${indexedIds(target.fts, phrase)}) AND ${like})`;
};
