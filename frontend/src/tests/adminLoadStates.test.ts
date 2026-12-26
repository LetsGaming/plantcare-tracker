/**
 * The admin pages' load states: the error block before anything is loaded,
 * the refresh error banner over data already on screen, and the empty
 * scraper list.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createInstalledPinia, resetStore, vmOf } from "./helpers";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);
vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);
vi.mock("@/shared/utils/apiUtils", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    isApiError: () => false,
    configureAuth: vi.fn(),
  },
}));

import ApiUtils from "@/shared/utils/apiUtils";
import AdminDashboard from "@/features/admin/views/AdminDashboard.vue";
import ScraperHealth from "@/features/admin/views/ScraperHealth.vue";

const passthrough = () =>
  defineComponent({
    render() {
      return h("div", this.$slots.default?.());
    },
  });

const StateBlockStub = defineComponent({
  name: "StateBlock",
  props: { kind: { type: String, default: "" } },
  render() {
    return h("div", { "data-state": this.kind });
  },
});

const stubs = {
  IonPage: passthrough(),
  IonContent: passthrough(),
  IonRefresher: true,
  IonRefresherContent: true,
  IonButton: true,
  IonIcon: true,
  AdminHeader: true,
  IconButton: true,
  SourceRow: true,
  SourceStatusStrip: true,
  RefreshErrorBanner: true,
  StateBlock: StateBlockStub,
};

const row = (overrides: Partial<APISourceHealth> = {}): APISourceHealth => ({
  source_key: "jungleLeaves",
  kind: "sales",
  seller: "Jungle Leaves",
  status: "failing",
  checking: false,
  active_strategy: null,
  last_item_count: null,
  consecutive_failures: 3,
  last_success_at: null,
  last_failure_at: "2026-10-06T10:00:00.000Z",
  last_error: "timeout",
  updated_at: "2026-10-06T10:00:00.000Z",
  ...overrides,
});

const mountPage = async (view: typeof AdminDashboard | typeof ScraperHealth) => {
  const pinia = await createInstalledPinia();
  const wrapper = mount(view, { global: { plugins: [pinia], stubs } });
  await flushPromises();
  return wrapper;
};

const stateKinds = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll("[data-state]").map((node) => node.attributes("data-state"));

beforeEach(() => {
  resetStore();
  vi.mocked(ApiUtils.get).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe.each([
  ["AdminDashboard", AdminDashboard],
  ["ScraperHealth", ScraperHealth],
])("%s load states", (_name, view) => {
  it("shows the error block and no banner when the first load fails", async () => {
    vi.mocked(ApiUtils.get).mockRejectedValue(new Error("down"));
    const wrapper = await mountPage(view);

    expect(stateKinds(wrapper)).toEqual(["error"]);
    expect(wrapper.findComponent({ name: "RefreshErrorBanner" }).exists()).toBe(false);
    wrapper.unmount();
  });

  it("recovers from the error block when a retry succeeds", async () => {
    vi.mocked(ApiUtils.get).mockRejectedValueOnce(new Error("down"));
    vi.mocked(ApiUtils.get).mockResolvedValue([row()] as never);
    const wrapper = await mountPage(view);
    expect(stateKinds(wrapper)).toEqual(["error"]);

    await vmOf<{ load(): Promise<void> }>(wrapper).load();
    await flushPromises();

    expect(stateKinds(wrapper)).toEqual([]);
    wrapper.unmount();
  });

  it("keeps the loaded data and shows the refresh banner when a later load fails", async () => {
    vi.mocked(ApiUtils.get).mockResolvedValue([row()] as never);
    const wrapper = await mountPage(view);
    expect(wrapper.findComponent({ name: "RefreshErrorBanner" }).exists()).toBe(false);

    vi.mocked(ApiUtils.get).mockRejectedValue(new Error("down"));
    await vmOf<{ load(): Promise<void> }>(wrapper).load();
    await flushPromises();

    expect(wrapper.findComponent({ name: "RefreshErrorBanner" }).exists()).toBe(true);
    expect(wrapper.findComponent({ name: "SourceStatusStrip" }).exists()).toBe(true);
    expect(stateKinds(wrapper)).toEqual([]);
    wrapper.unmount();
  });
});

describe("ScraperHealth empty sources", () => {
  it("says there are no sources and lists no groups", async () => {
    vi.mocked(ApiUtils.get).mockResolvedValue([] as never);
    const wrapper = await mountPage(ScraperHealth);

    expect(wrapper.text()).toContain("admin.scrapers.empty");
    expect(wrapper.find("section.group").exists()).toBe(false);
    expect(stateKinds(wrapper)).toEqual([]);
    wrapper.unmount();
  });
});
