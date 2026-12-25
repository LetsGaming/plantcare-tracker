import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { createPinia, defineStore, setActivePinia } from "pinia";
import {
  collectPages,
  isNotModified,
  pagedState,
  type FetchPage,
  type PagedState,
} from "@/shared/stores/paged";
import { scopedListActions, type ListScope } from "@/shared/stores/scopedLists";

describe("isNotModified", () => {
  it("recognises the not modified sentinel only", () => {
    expect(isNotModified({ notModified: true })).toBe(true);
    expect(isNotModified({ items: [] })).toBe(false);
    expect(isNotModified(null)).toBe(false);
    expect(isNotModified(undefined)).toBe(false);
  });
});

describe("collectPages", () => {
  const pageOf = (items: number[], next: string | null, total?: number) => ({
    items,
    next_cursor: next,
    total,
  });
  type Page = ReturnType<typeof pageOf>;

  let fetchPage: Mock<(cursor: string | null) => Promise<Page | null>>;
  beforeEach(() => {
    fetchPage = vi.fn<(cursor: string | null) => Promise<Page | null>>();
  });

  it("walks every page and keeps the first page for its total", async () => {
    fetchPage
      .mockResolvedValueOnce(pageOf([1, 2], "a", 5))
      .mockResolvedValueOnce(pageOf([3, 4], "b"))
      .mockResolvedValueOnce(pageOf([5], null));
    const result = await collectPages<number, Page>(fetchPage);
    expect(result?.items).toEqual([1, 2, 3, 4, 5]);
    expect(result?.first.total).toBe(5);
    expect(fetchPage.mock.calls.map(([cursor]) => cursor)).toEqual([null, "a", "b"]);
  });

  it("stops with null when the caller gives up", async () => {
    fetchPage.mockResolvedValueOnce(pageOf([1], "a")).mockResolvedValueOnce(null);
    expect(await collectPages<number, Page>(fetchPage)).toBeNull();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("throws on a repeated cursor instead of truncating", async () => {
    fetchPage.mockResolvedValue(pageOf([1], "same"));
    await expect(collectPages<number, Page>(fetchPage)).rejects.toThrow("cursor loop");
  });

  it("throws when the endpoint never ends", async () => {
    let n = 0;
    fetchPage.mockImplementation(async () => pageOf([1], `c${(n += 1)}`));
    await expect(collectPages<number, Page>(fetchPage)).rejects.toThrow("cursor loop");
  });
});

describe("scopedListActions", () => {
  type Item = { id: number };

  const scopes: ListScope[] = [];
  const fetchPage =
    (scope: ListScope): FetchPage<Item> =>
    async () => {
      scopes.push(scope);
      return { items: [{ id: scope === "mine" ? 1 : 2 }], next_cursor: null };
    };

  const useListsStore = defineStore("lists", {
    state: () => ({ mine: pagedState<Item>(), public: pagedState<Item>() }),
    actions: {
      ...scopedListActions<Item>({
        mineKey: "lists_mine",
        publicKey: "lists_public",
        fetch: fetchPage,
      }),
    },
  });

  const ids = (list: PagedState<Item>) => list.items.map((item) => item.id);

  beforeEach(() => {
    setActivePinia(createPinia());
    scopes.length = 0;
  });

  it("loads each scope into its own list", async () => {
    const store = useListsStore();
    store.$hydrate = async () => false;
    await store.ensureLoaded();
    await store.ensurePublic();
    expect(ids(store.mine)).toEqual([1]);
    expect(ids(store.public)).toEqual([2]);
    expect(scopes).toEqual(["mine", "public"]);
  });

  it("searches and pages the public list only", async () => {
    const store = useListsStore();
    await store.setPublicQuery("fern");
    await store.loadMorePublic();
    expect(store.public.query.q).toBe("fern");
    expect(scopes).toEqual(["public"]);
  });
});
