/**
 * Tests for the care store: profile and links are loaded separately, cached per species and language, and
 * persisted for offline reading.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createInstalledPinia, jsonResponse, memoryStore, resetStore } from "./helpers";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);
vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import { useCareStore } from "@/features/plants/stores/care";
import { careProfile, careLink } from "./careFixtures";

// The real transport: it unwraps the `{ data }` envelope of every answer.
const server = vi.fn<(url: string) => Promise<Response>>();
const answer = (profile: unknown = careProfile(), links: unknown[] = [careLink()]) => {
  server.mockImplementation(async (url) =>
    jsonResponse(200, { data: url.includes("/care/links") ? { links } : profile }),
  );
};
const urls = () => server.mock.calls.map(([url]) => url.slice(url.indexOf("/care")));

const newStore = async () => {
  await createInstalledPinia();
  return useCareStore();
};

beforeEach(() => {
  resetStore();
  server.mockReset();
  vi.stubGlobal("fetch", server);
  answer();
});

describe("care store", () => {
  it("asks for the profile with the species and the active language", async () => {
    const store = await newStore();
    await store.loadProfile("Monstera deliciosa 'Albo'");
    const url = new URL(urls()[0], "http://x");
    expect(url.pathname).toBe("/care");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      species: "Monstera deliciosa 'Albo'",
      lang: "en",
    });
    expect(store.entryFor("Monstera deliciosa 'Albo'")?.profile?.genus).toBe("Monstera");
  });

  it("keeps a missing profile as an answer, not as a failure", async () => {
    answer(null);
    const store = await newStore();
    await store.loadProfile("Ficus lyrata");
    await store.loadProfile("Ficus lyrata");
    expect(store.entryFor("Ficus lyrata")?.profile).toBeNull();
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("loads links beside the profile and serves both from the cache", async () => {
    const store = await newStore();
    await Promise.all([store.loadProfile("Aloe"), store.loadLinks("Aloe")]);
    await Promise.all([store.loadProfile("Aloe"), store.loadLinks("Aloe")]);
    expect(urls().filter((u) => u.startsWith("/care/links?species=Aloe"))).toHaveLength(1);
    expect(server).toHaveBeenCalledTimes(2);
    expect(store.entryFor("Aloe")?.links).toHaveLength(1);
  });

  it("asks again for links when there were none, and on a forced load", async () => {
    answer(careProfile(), []);
    const store = await newStore();
    await store.loadLinks("Aloe");
    await store.loadLinks("Aloe");
    await store.loadProfile("Aloe");
    await store.loadProfile("Aloe", { force: true });
    expect(server).toHaveBeenCalledTimes(4);
  });

  it("shares a running request", async () => {
    const store = await newStore();
    await Promise.all([store.loadProfile("Aloe"), store.loadProfile("Aloe")]);
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("caches nothing when a request fails", async () => {
    server.mockRejectedValueOnce(new Error("offline"));
    const store = await newStore();
    await expect(store.loadProfile("Aloe")).rejects.toThrow("offline");
    expect(store.entryFor("Aloe")).toBeUndefined();
  });

  it("persists what it loaded and reads it back", async () => {
    const store = await newStore();
    await store.loadProfile("Aloe");
    store.$flushPersist();
    await vi.waitFor(() => expect(memoryStore.has("care_data")).toBe(true));

    const next = await newStore();
    await expect(next.loadCached("Aloe")).resolves.toBe(true);
    expect(next.entryFor("Aloe")?.profile?.genus).toBe("Monstera");
    expect(server).toHaveBeenCalledTimes(1);
  });

  it("ignores data cached for the former AI guide", async () => {
    memoryStore.set("more_info_data", {
      data: { byKey: { "en:Aloe": [{ ai: "<p>old</p>", links: [] }] } },
      timestamp: Date.now(),
      userId: 1,
    });
    const store = await newStore();
    await expect(store.loadCached("Aloe")).resolves.toBe(false);
  });

  it("drops the least recently used species beyond the limit", async () => {
    const store = await newStore();
    await store.loadProfile("Species 0");
    await store.loadProfile("Species 1");
    for (let i = 2; i < 30; i++) await store.loadProfile(`Species ${i}`);
    await store.loadCached("Species 0");
    await store.loadProfile("Species 30");
    expect(store.entryFor("Species 0")).toBeDefined();
    expect(store.entryFor("Species 1")).toBeUndefined();
  });
});
