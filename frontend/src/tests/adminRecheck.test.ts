/**
 * A source re-check runs in the background: the server answers at once, the source stays "checking"
 * and the health screens poll until it has finished.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, shallowMount } from "@vue/test-utils";
import { createInstalledPinia, resetStore } from "./helpers";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);
vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  isApiError: () => false,
  configureAuth: vi.fn(),
}));
vi.mock("@/shared/utils/apiUtils", () => ({ default: api }));

import ToastService from "@/shared/services/general/ToastService";
import { useAdminHealthStore } from "@/features/admin/stores/adminHealth";
import ScraperHealth from "@/features/admin/views/ScraperHealth.vue";
import { HEALTH_POLL_LIMIT_MS, HEALTH_POLL_MS } from "@/features/admin/views/sourceHealthPage";
import "@/shared/stores/pinia";

const row = (key: string, status: SourceStatus, checking = false): APISourceHealth => ({
  source_key: key,
  kind: "sales",
  seller: key,
  status,
  checking,
  active_strategy: null,
  last_item_count: null,
  consecutive_failures: 0,
  last_success_at: null,
  last_failure_at: null,
  last_error: null,
  updated_at: "2026-10-06T10:00:00.000Z",
});

const accepted = { key: "a", checking: true };

const loadedStore = async (...rows: APISourceHealth[]) => {
  api.get.mockResolvedValueOnce(rows);
  await createInstalledPinia();
  const store = useAdminHealthStore();
  await store.load();
  return store;
};

beforeEach(() => {
  resetStore();
  vi.resetAllMocks();
});

afterEach(() => vi.useRealTimers());

describe("background re-check", () => {
  it("shows the source as checking until a later load reports the result", async () => {
    const store = await loadedStore(row("a", "failing"));
    api.post.mockResolvedValue(accepted);

    await store.recheck("a");

    expect(api.post).toHaveBeenCalledWith("/sales/health/a/check");
    expect(store.sources[0].checking).toBe(true);
    expect(store.busy).toBe(true);
    expect(store.results.a).toBeUndefined();

    api.get.mockResolvedValue([row("a", "failing", true)]);
    await store.load();
    expect(store.results.a).toBeUndefined();

    api.get.mockResolvedValue([row("a", "ok")]);
    await store.load();
    expect(store.results.a.outcome).toBe("recovered");
    expect(store.busy).toBe(false);
  });

  it("ignores a list requested before the server accepted the check", async () => {
    const store = await loadedStore(row("a", "failing"));
    let accept!: (value: unknown) => void;
    api.post.mockReturnValue(new Promise((resolve) => (accept = resolve)));
    const check = store.recheck("a");

    api.get.mockResolvedValue([row("a", "failing")]);
    await store.load();

    expect(store.sources[0].checking).toBe(true);
    expect(store.results.a).toBeUndefined();
    accept(accepted);
    await check;
  });

  it("reports the result of a check that was already running when the list loaded", async () => {
    const store = await loadedStore(row("a", "ok", true));

    api.get.mockResolvedValue([row("a", "failing")]);
    await store.load();

    expect(store.results.a.outcome).toBe("now_failing");
  });

  it("clears the checking state and reports a request the server refused", async () => {
    const store = await loadedStore(row("a", "failing"));
    api.post.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(store.recheck("a")).rejects.toThrow();

    expect(store.sources[0].checking).toBe(false);
    expect(store.busy).toBe(false);
    expect(ToastService.showError).toHaveBeenCalledTimes(1);
  });

  it("starts every sale source and counts the finished ones", async () => {
    const store = await loadedStore(row("a", "failing"), row("b", "degraded"));
    api.post.mockResolvedValue(accepted);

    expect(await store.recheckAll()).toBe(0);

    expect(api.post).toHaveBeenCalledTimes(2);
    expect(store.batch).toEqual({ done: 0, total: 2 });
    api.get.mockResolvedValue([row("a", "ok"), row("b", "degraded", true)]);
    await store.load();
    expect(store.batch).toEqual({ done: 1, total: 2 });
    api.get.mockResolvedValue([row("a", "ok"), row("b", "ok")]);
    await store.load();
    expect(store.batch).toBeNull();
  });

  it("ends the batch when no check could be started", async () => {
    const store = await loadedStore(row("a", "failing"), row("b", "failing"));
    api.post.mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await store.recheckAll()).toBe(2);

    expect(store.batch).toBeNull();
    expect(store.busy).toBe(false);
    expect(ToastService.showError).toHaveBeenCalledTimes(1);
  });
});

describe("health screen polling", () => {
  type Page = { onIonViewWillEnter: (() => void)[]; onIonViewDidLeave: (() => void)[] };

  const mountPage = async (...rows: APISourceHealth[]) => {
    vi.useFakeTimers();
    api.get.mockResolvedValue(rows);
    const pinia = await createInstalledPinia();
    const wrapper = shallowMount(ScraperHealth, { global: { plugins: [pinia] } });
    await flushPromises();
    return { wrapper, page: wrapper.vm as unknown as Page };
  };

  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("polls while a source is checking and stops when none is", async () => {
    await mountPage(row("a", "failing", true));
    await wait(HEALTH_POLL_MS);
    expect(api.get).toHaveBeenCalledTimes(2);

    api.get.mockResolvedValue([row("a", "ok")]);
    await wait(HEALTH_POLL_MS);
    await wait(HEALTH_POLL_MS * 3);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it("does not poll when nothing is checking", async () => {
    await mountPage(row("a", "failing"));
    await wait(HEALTH_POLL_MS * 3);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("keeps polling after a failed poll", async () => {
    await mountPage(row("a", "failing", true));
    api.get.mockRejectedValue(new TypeError("Failed to fetch"));
    await wait(HEALTH_POLL_MS * 2);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it("stops when the view is left and resumes when it is entered again", async () => {
    const { page } = await mountPage(row("a", "failing", true));
    page.onIonViewDidLeave.forEach((hook) => hook());
    await wait(HEALTH_POLL_MS * 3);
    expect(api.get).toHaveBeenCalledTimes(1);

    page.onIonViewWillEnter.forEach((hook) => hook());
    await wait(HEALTH_POLL_MS);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("stops when the screen is removed", async () => {
    const { wrapper } = await mountPage(row("a", "failing", true));
    wrapper.unmount();
    await wait(HEALTH_POLL_MS * 3);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("gives up after the limit", async () => {
    await mountPage(row("a", "failing", true));
    await wait(HEALTH_POLL_LIMIT_MS + HEALTH_POLL_MS);
    const calls = api.get.mock.calls.length;
    await wait(HEALTH_POLL_MS * 5);
    expect(api.get).toHaveBeenCalledTimes(calls);
  });
});
