/**
 * The plant overview on the summary contract: no watering history requests on
 * entry, status built from the summary on each owned plant, server search and
 * paging for the public segment, an inactive page that does not recompute, and
 * a session that ends while a load is in flight. The real store runs on a
 * mocked ApiUtils; ItemsOverview and SearchBar are real, Ionic is stubbed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import {
  apiImageDto,
  apiPlantListItem,
  apiWateringSummary,
  createInstalledPinia,
  envelope,
  fakeJwt,
  resetStore,
  vmOf,
  type OverviewPageVm,
} from "./helpers";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);
vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
const localeState = vi.hoisted(() => ({ value: "en" }));

vi.mock("@/shared/services/general/LocalizationService", async () => {
  const base = (await import("./helpers")).localizationModule();
  return {
    default: {
      ...base.default,
      getLocale: () => localeState.value,
      t: (key: string, _vars?: unknown, fallback?: string) =>
        fallback ?? `${localeState.value}:${key}`,
    },
  };
});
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
vi.mock("@/shared/utils/wateringStats", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/shared/utils/wateringStats")>();
  return { ...original, wateringStatus: vi.fn(original.wateringStatus) };
});

import ApiUtils from "@/shared/utils/apiUtils";
import { wateringStatus } from "@/shared/utils/wateringStats";
import { epoch } from "@/shared/stores/resource";
import { useSessionStore } from "@/features/account/stores/session";
import { usePlantsStore } from "@/features/plants/stores/plants";
import PlantOverview from "@/features/plants/views/PlantOverview.vue";
import ItemsOverview, { type OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import OverviewCard from "@/shared/components/overview/OverviewCard.vue";
import { SEARCH_DEBOUNCE_MS } from "@/shared/components/SearchBar.vue";

const DAY = 24 * 60 * 60 * 1000;

const passthrough = (tag = "div") =>
  defineComponent({
    render() {
      return h(tag, this.$slots.default?.());
    },
  });

const IonSearchbarStub = defineComponent({
  emits: ["ionInput"],
  render() {
    return h("input", {
      onInput: (e: Event) =>
        this.$emit("ionInput", { detail: { value: (e.target as HTMLInputElement).value } }),
    });
  },
});

const InfiniteStub = defineComponent({
  name: "IonInfiniteScroll",
  props: { disabled: { type: Boolean, default: false } },
  emits: ["ionInfinite"],
  render() {
    return h("div", { class: "infinite" }, this.$slots.default?.());
  },
});

const stubs = {
  IonPage: passthrough(),
  IonButton: passthrough("button"),
  IonContent: passthrough(),
  IonRefresher: passthrough(),
  IonRefresherContent: true,
  IonFab: passthrough(),
  IonFabButton: passthrough("button"),
  IonIcon: true,
  IonInfiniteScroll: InfiniteStub,
  IonInfiniteScrollContent: true,
  IonSearchbar: IonSearchbarStub,
  IconButton: true,
  StateBlock: true,
  ProgressiveImage: true,
  OverviewHeader: true,
  PlantAddingModal: true,
};

const item = (id: number, overrides: Partial<APIPlantListItem> = {}): APIPlantListItem =>
  apiPlantListItem({
    plant_id: id,
    plant_name: `Plant ${String(id).padStart(3, "0")}`,
    user_id: 1,
    watering: apiWateringSummary(),
    cover: null,
    ...overrides,
  });

const foreign = (id: number): APIPlantListItem =>
  item(id, { user_id: 7, is_public: true, watering: null });

const page = (items: APIPlantListItem[], next: string | null = null, total?: number) =>
  envelope(items, next, total).data;

interface Routes {
  mine?: (params: URLSearchParams) => unknown;
  public?: (params: URLSearchParams) => unknown;
}

const route = (routes: Routes) =>
  vi.mocked(ApiUtils.get).mockImplementation((async (path: string) => {
    const url = new URL(path, "http://test");
    const handler = url.searchParams.get("scope") === "mine" ? routes.mine : routes.public;
    return handler?.(url.searchParams);
  }) as never);

const paths = (): URL[] =>
  vi.mocked(ApiUtils.get).mock.calls.map(([path]) => new URL(path as string, "http://test"));

const mounted: VueWrapper<any>[] = [];

const mountPage = async (
  routes: Routes,
  claims: Record<string, unknown> = { id: 1, username: "alice", role: "user" },
) => {
  const pinia = await createInstalledPinia();
  await useSessionStore(pinia).storeToken(fakeJwt(claims));
  route(routes);
  const wrapper = mount(PlantOverview, { global: { plugins: [pinia], stubs } });
  mounted.push(wrapper);
  return { wrapper, store: usePlantsStore(pinia), vm: vmOf<OverviewPageVm>(wrapper) };
};

const list = (wrapper: VueWrapper<any>) => wrapper.findComponent(ItemsOverview);
const shown = (wrapper: VueWrapper<any>) => list(wrapper).props("items") as readonly OverviewItem[];
const cards = (wrapper: VueWrapper<any>) => wrapper.findAllComponents(OverviewCard);

const leave = (vm: OverviewPageVm) => vm.onIonViewDidLeave.forEach((hook: () => void) => hook());
const enter = (vm: OverviewPageVm) => vm.onIonViewWillEnter.forEach((hook: () => void) => hook());

const fakeClock = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });

beforeEach(() => {
  localeState.value = "en";
  resetStore();
  vi.mocked(ApiUtils.get).mockReset();
  vi.mocked(wateringStatus).mockClear();
});

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PlantOverview thirst", () => {
  const watered = (daysAgo: number) =>
    apiWateringSummary({ last_watered_at: Date.now() - daysAgo * DAY, avg_interval_days: 7 });

  it("counts due, overdue and never-watered plants and groups the cards", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () =>
        page([
          item(1, { watering: watered(1) }),
          item(2, { watering: watered(40) }),
          item(3),
          item(4, { watering: watered(8) }),
        ]),
    });
    await vm.fetchItems();
    await flushPromises();

    expect(vm.thirstyCount).toBe(3);
    expect(wrapper.find(".round-button").attributes("fill")).toBe("solid");
    expect(shown(wrapper).map((card) => card.group)).toEqual([
      "rest",
      "attention",
      "attention",
      "attention",
    ]);
    expect(wrapper.findAll(".group-title")).toHaveLength(2);
  });

  it("keeps the round button quiet and the list plain when nothing needs water", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1, { watering: watered(1) }), item(2, { watering: watered(2) })]),
    });
    await vm.fetchItems();
    await flushPromises();

    expect(vm.thirstyCount).toBe(0);
    expect(wrapper.find(".round-button").attributes("fill")).toBe("outline");
    expect(wrapper.findAll(".group-title")).toHaveLength(0);
  });

  it("does not group the public segment", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1, { is_public: true }), item(2, { watering: watered(1) })]),
      public: () => page([item(1, { is_public: true, watering: null }), foreign(9)]),
    });
    await vm.fetchItems();
    vm.handleSegmentChange("public");
    await flushPromises();

    expect(list(wrapper).props("groupLabels")).toBeNull();
    expect(wrapper.findAll(".group-title")).toHaveLength(0);
  });
});

describe("PlantOverview entry", () => {
  it("makes no watering history request and shows the status from the summaries", async () => {
    const now = Date.now();
    const { wrapper, vm } = await mountPage({
      mine: () =>
        page([
          item(1, {
            watering: apiWateringSummary({
              last_watered_at: now - DAY,
              avg_interval_days: 7,
            }),
          }),
          item(2, {
            watering: apiWateringSummary({
              last_watered_at: now - 40 * DAY,
              avg_interval_days: 7,
            }),
          }),
          item(3),
        ]),
    });
    await vm.fetchItems();
    await flushPromises();

    expect(paths().map((url) => url.pathname)).toEqual(["/plants"]);
    expect(paths().some((url) => url.pathname.startsWith("/watering"))).toBe(false);
    expect(shown(wrapper).map((card) => card.statusTone)).toEqual(["ok", "overdue", "new"]);
    expect(shown(wrapper)[2].statusLine).toBe("en:plantlist.never");
    wrapper.unmount();
  });

  it("shows no status for a plant of someone else and no 'never watered' for an unknown summary", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1, { is_public: true })]),
      public: () => page([item(1, { is_public: true, watering: null }), foreign(9)]),
    });
    await vm.fetchItems();
    vm.handleSegmentChange("public");
    await flushPromises();

    const [own, other] = shown(wrapper);
    expect(own.statusTone).toBe("new");
    expect(other.statusTone).toBeUndefined();
    expect(other.statusLine).toBeUndefined();
    wrapper.unmount();
  });

  it("passes the paging and search state of the segment to the list", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1)]),
      public: () => page([foreign(5)], "next", 90),
    });
    await vm.fetchItems();
    await flushPromises();
    expect(list(wrapper).props()).toMatchObject({
      serverSearch: false,
      hasMore: false,
      total: null,
      listKey: "private",
      active: true,
    });

    vm.handleSegmentChange("public");
    await flushPromises();
    expect(list(wrapper).props()).toMatchObject({
      serverSearch: true,
      hasMore: true,
      loadingMore: false,
      total: 90,
      listKey: "public",
    });
    wrapper.unmount();
  });

  it("keeps the card of an unchanged plant when another plant changes", async () => {
    const { wrapper, store, vm } = await mountPage({ mine: () => page([item(1), item(2)]) });
    await vm.fetchItems();
    await flushPromises();
    const before = shown(wrapper);

    store.applySummaries(
      new Map([[2, { lastWateredAt: Date.now(), lastFertilizedAt: null, avgIntervalDays: null }]]),
    );
    await nextTick();

    const after = shown(wrapper);
    expect(after).not.toBe(before);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
    expect(after[1].statusTone).toBe("ok");
    wrapper.unmount();
  });
});

describe("PlantOverview public segment", () => {
  it("sends one debounced server search with the paging reset", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1)]),
      public: (params) =>
        params.get("q") === "fern"
          ? page([foreign(5)], null, 1)
          : page([foreign(1), foreign(2)], "c1", 50),
    });
    await vm.fetchItems();
    vm.handleSegmentChange("public");
    await flushPromises();
    const before = paths().length;

    fakeClock();
    const input = wrapper.find("input");
    await input.setValue("f");
    await input.setValue("fe");
    await input.setValue("fern");
    expect(paths()).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 60);
    await flushPromises();

    const searches = paths().slice(before);
    expect(searches).toHaveLength(1);
    expect(searches[0].searchParams.get("q")).toBe("fern");
    expect(searches[0].searchParams.get("scope")).toBe("public");
    expect(searches[0].searchParams.get("cursor")).toBeNull();
    expect(shown(wrapper).map((card) => card.id)).toEqual([5]);
    wrapper.unmount();
  });

  it("loads the next page when the list asks for more", async () => {
    const { wrapper, store, vm } = await mountPage({
      public: (params) =>
        params.get("cursor") === "c1" ? page([foreign(2)]) : page([foreign(1)], "c1", 2),
    });
    vm.handleSegmentChange("public");
    await flushPromises();

    list(wrapper).vm.$emit("load-more");
    await flushPromises();

    expect(paths().at(-1)!.searchParams.get("cursor")).toBe("c1");
    expect(store.public.items.map((plant) => plant.id)).toEqual([1, 2]);
    expect(list(wrapper).props("hasMore")).toBe(false);
    wrapper.unmount();
  });

  it("resets the card window when the segment changes", async () => {
    const many = (start: number) => Array.from({ length: 100 }, (_, i) => item(start + i));
    const { wrapper, vm } = await mountPage({
      mine: () => page(many(1)),
      public: () => page(many(1000).map((plant) => ({ ...plant, user_id: 7, watering: null }))),
    });
    await vm.fetchItems();
    await flushPromises();
    expect(cards(wrapper)).toHaveLength(40);

    const complete = vi.fn();
    wrapper.findComponent(InfiniteStub).vm.$emit("ionInfinite", { target: { complete } });
    await flushPromises();
    expect(cards(wrapper)).toHaveLength(80);

    vm.handleSegmentChange("public");
    await flushPromises();
    expect(cards(wrapper)).toHaveLength(40);
    wrapper.unmount();
  });

  it("sends no request when the segment is left with a search active, and enters public unfiltered", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1)]),
      public: (params) =>
        params.get("q") === "fern" ? page([foreign(5)], null, 1) : page([foreign(1)], null, 1),
    });
    await vm.fetchItems();
    vm.handleSegmentChange("public");
    await flushPromises();

    fakeClock();
    await wrapper.find("input").setValue("fern");
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 60);
    await flushPromises();
    const before = paths().length;

    vm.handleSegmentChange("private");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS + 60);
    expect(paths()).toHaveLength(before);

    vm.handleSegmentChange("public");
    await flushPromises();
    const entered = paths().slice(before);
    expect(entered).toHaveLength(1);
    expect(entered[0].searchParams.get("q")).toBeNull();
    expect(shown(wrapper).map((card) => card.id)).toEqual([1]);
    wrapper.unmount();
  });

  it("shows a guest the public plants only", async () => {
    const { wrapper, vm } = await mountPage(
      { public: () => page([foreign(3)]) },
      { id: 0, username: "guest", role: "guest" },
    );
    await vm.fetchItems();
    vm.handleSegmentChange("public");
    await flushPromises();

    expect(paths().map((url) => url.searchParams.get("scope"))).toEqual(["public"]);
    expect(shown(wrapper).map((card) => card.id)).toEqual([3]);
    expect(vm.showRoundButton).toBe(false);
    wrapper.unmount();
  });
});

describe("PlantOverview guest", () => {
  it("starts on the public segment instead of waiting on an own list that never loads", async () => {
    const { wrapper, vm } = await mountPage(
      { public: () => page([foreign(3)]) },
      { id: 0, username: "guest", role: "guest" },
    );
    await vm.fetchItems();
    await flushPromises();

    expect(vm.showPublic).toBe("public");
    expect(list(wrapper).props("isLoading")).toBe(false);
    expect(shown(wrapper).map((card) => card.id)).toEqual([3]);
    wrapper.unmount();
  });
});

describe("PlantOverview day and locale", () => {
  it("rebuilds the cards after the local midnight and when the tab becomes visible", async () => {
    fakeClock();
    vi.setSystemTime(new Date(2026, 9, 12, 23, 59, 0));
    const { wrapper, vm } = await mountPage({
      mine: () =>
        page([
          item(1, {
            watering: apiWateringSummary({
              last_watered_at: new Date(2026, 9, 12, 8).getTime(),
              avg_interval_days: 7,
            }),
          }),
        ]),
    });
    await vm.fetchItems();
    await flushPromises();
    const first = shown(wrapper);
    const computed = vi.mocked(wateringStatus).mock.calls.length;

    await vi.advanceTimersByTimeAsync(2 * 60 * 1000);
    await flushPromises();
    const nextDay = shown(wrapper);
    expect(nextDay).not.toBe(first);
    expect(nextDay[0]).not.toBe(first[0]);
    expect(vi.mocked(wateringStatus).mock.calls.length).toBe(computed + 1);

    vi.setSystemTime(new Date(2026, 9, 14, 9, 0, 0));
    document.dispatchEvent(new Event("visibilitychange"));
    await flushPromises();
    expect(shown(wrapper)[0]).not.toBe(nextDay[0]);

    const removed = vi.spyOn(document, "removeEventListener");
    wrapper.unmount();
    expect(removed).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    const afterUnmount = vi.mocked(wateringStatus).mock.calls.length;
    await vi.advanceTimersByTimeAsync(3 * DAY);
    expect(vi.mocked(wateringStatus).mock.calls.length).toBe(afterUnmount);
  });

  it("rebuilds the cards when the locale changes", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1, { species_name: null })]),
    });
    await vm.fetchItems();
    await flushPromises();
    const before = shown(wrapper);
    expect(before[0].description).toBe("en:plant.species_unknown");

    localeState.value = "de";
    vm.dayTick++;
    await flushPromises();
    const after = shown(wrapper);
    expect(after[0]).not.toBe(before[0]);
    expect(after[0].description).toBe("de:plant.species_unknown");
    wrapper.unmount();
  });

  it("hands the cover image to the card", async () => {
    const { wrapper, vm } = await mountPage({
      mine: () => page([item(1, { cover: apiImageDto() })]),
    });
    await vm.fetchItems();
    await flushPromises();
    const card = shown(wrapper)[0];
    expect(card.image).toBeTruthy();
    expect(card.image?.url).toBe(card.imageUrl);
    wrapper.unmount();
  });
});

describe("PlantOverview lifecycle", () => {
  it("does not recompute while the page is hidden and recomputes once when it is shown again", async () => {
    const { wrapper, store, vm } = await mountPage({ mine: () => page([item(1), item(2)]) });
    await vm.fetchItems();
    await flushPromises();
    const computed = vi.mocked(wateringStatus).mock.calls.length;
    const hiddenItems = shown(wrapper);

    leave(vm);
    await nextTick();
    store.applySummaries(
      new Map([
        [1, { lastWateredAt: Date.now(), lastFertilizedAt: null, avgIntervalDays: null }],
        [2, { lastWateredAt: Date.now(), lastFertilizedAt: null, avgIntervalDays: null }],
      ]),
    );
    await flushPromises();
    expect(vi.mocked(wateringStatus).mock.calls.length).toBe(computed);
    expect(shown(wrapper)).toBe(hiddenItems);
    expect(list(wrapper).props("active")).toBe(false);

    enter(vm);
    await flushPromises();
    expect(vi.mocked(wateringStatus).mock.calls.length).toBe(computed + 2);
    expect(shown(wrapper).map((card) => card.statusTone)).toEqual(["ok", "ok"]);
    expect(list(wrapper).props("active")).toBe(true);
    wrapper.unmount();
  });

  it("drops the result of a load that was in flight when the session ended", async () => {
    let release!: (value: unknown) => void;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const { wrapper, store, vm } = await mountPage({});
    vi.mocked(ApiUtils.get).mockReturnValue(gate as never);

    const loading = vm.fetchItems();
    await vi.waitFor(() => expect(ApiUtils.get).toHaveBeenCalled());
    epoch.abortAll();
    release(page([item(1)]));
    await loading;
    await flushPromises();

    expect(store.personalPlants).toEqual([]);
    expect(shown(wrapper)).toEqual([]);
    wrapper.unmount();
  });
});
