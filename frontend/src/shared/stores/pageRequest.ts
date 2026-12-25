import type { NotModified } from "@/shared/utils/apiUtils";

export const PAGE_SIZE = 30;
export const LOAD_ALL_PAGE_SIZE = 100;
const LOAD_ALL_MAX_PAGES = 1000;

export interface PageQuery {
  q: string;
  sort: string | null;
}

export interface PageParams extends PageQuery {
  limit: number;
  cursor: string | null;
  /** True only when the caller holds a committed copy of this exact request and may accept a 304. */
  conditional: boolean;
}

export interface FetchedPage<T extends object> {
  items: T[];
  next_cursor: string | null;
  total?: number;
}

export interface ApiPage<D> {
  items: D[];
  next_cursor: string | null;
  total?: number;
}

export const mapPage = <D, T extends object>(
  page: ApiPage<D>,
  map: (item: D) => T,
): FetchedPage<T> => ({
  items: page.items.map((item) => map(item)),
  next_cursor: page.next_cursor ?? null,
  ...(page.total === undefined ? {} : { total: page.total }),
});

export const pageSearchParams = (
  params: PageParams,
  extra: Record<string, string | number> = {},
): string => {
  const search = new URLSearchParams();
  search.set("limit", String(params.limit));
  if (params.cursor !== null) search.set("cursor", params.cursor);
  if (params.q !== "") search.set("q", params.q);
  if (params.sort !== null) search.set("sort", params.sort);
  for (const [key, value] of Object.entries(extra)) search.set(key, String(value));
  return search.toString();
};

export type PageNotModified = NotModified;

export const isNotModified = (value: unknown): value is PageNotModified =>
  (value as Partial<PageNotModified> | null)?.notModified === true;

const CURSOR_LOOP = "The list endpoint returned a cursor loop.";

export type FetchPage<T extends object> = (
  params: PageParams,
) => Promise<FetchedPage<T> | PageNotModified>;

/** A repeated cursor or more pages than the cap throws, so a broken endpoint cannot loop forever. */
export const collectPages = async <I, P extends { items: I[]; next_cursor: string | null }>(
  fetchPage: (cursor: string | null) => Promise<P | null>,
): Promise<{ items: I[]; first: P } | null> => {
  const items: I[] = [];
  const seen = new Set<string>();
  let first: P | null = null;
  let cursor: string | null = null;
  do {
    const page: P | null = await fetchPage(cursor);
    if (page === null) return null;
    first ??= page;
    items.push(...page.items);
    cursor = page.next_cursor;
    if (cursor !== null) {
      if (seen.has(cursor) || seen.size >= LOAD_ALL_MAX_PAGES) throw new Error(CURSOR_LOOP);
      seen.add(cursor);
    }
  } while (cursor !== null);
  return { items, first: first as P };
};
