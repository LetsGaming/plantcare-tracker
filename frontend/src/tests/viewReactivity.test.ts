/**
 * src/tests/viewReactivity.test.ts
 *
 * Tests for the event-driven view pattern: views subscribe to cache
 * events in mounted/beforeUnmount, re-derive their state through the
 * service getters on every event (no mutation calls, no refetch loops),
 * and detach the listener on unmount.
 *
 * All services are mocked — nothing here touches the network or Ionic
 * storage.
 */

import { describe, it, expect, vi } from "vitest";
import { shallowMount, flushPromises } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";

vi.mock("@/features/account/stores/session", () => ({
  useSessionStore: () => ({ isGuest: false, userId: 1 }),
}));

vi.mock("@/shared/services/general/ToastService", () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn(),
    showToastWithAction: vi.fn(),
  },
}));

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import WateringRecords from "@/features/watering/components/WateringRecords.vue";
import PlantOverview from "@/features/plants/views/PlantOverview.vue";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useWateringStore } from "@/features/watering/stores/watering";
import en from "@/locales/en";
import de from "@/locales/de";

const record = (id: number, millis: number) => ({
  id,
  plantId: 1,
  plantName: "Monstera",
  date: millis,
  usedFertilizer: false,
  fertilizerTypeId: null,
});

const history = (items: unknown[]) => ({ items, nextCursor: null, loadedAt: Date.now() });

// ── WateringRecords component ────────────────────────────────────────────────

const mountRecords = (records: unknown[] = [], props: Record<string, unknown> = {}) => {
  const pinia = createTestingPinia({ createSpy: vi.fn });
  const store = useWateringStore(pinia);
  store.byPlantId = { 1: history(records) as never };
  const wrapper = shallowMount(WateringRecords, {
    props: { plantId: 1, ...props },
    global: { plugins: [pinia] },
  });
  return { wrapper, store };
};

const records1 = (store: ReturnType<typeof useWateringStore>) => [...store.recordsFor(1)];

describe("WateringRecords: store-driven records", () => {
  it("loads through the store on mount and repaints when the store changes", async () => {
    const { wrapper, store } = mountRecords([record(1, 1_700_000_000_000)]);
    await flushPromises();

    expect(store.ensureRecords).toHaveBeenCalledWith(1);
    expect(store.ensureFertilizerTypes).toHaveBeenCalled();
    expect((wrapper.vm as any).records).toHaveLength(1);

    // an optimistic paint elsewhere shows up without any event
    store.byPlantId = {
      1: history([...records1(store), record(-5, Date.now())]) as never,
    };
    await flushPromises();
    expect((wrapper.vm as any).records).toHaveLength(2);
    expect(store.addRecord).not.toHaveBeenCalled();
    expect(store.editRecord).not.toHaveBeenCalled();
    expect(store.deleteRecord).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("offers no fertilizer first, then the fertilizer types from the store", async () => {
    const { wrapper, store } = mountRecords([record(1, Date.now() - 2 * 86_400_000)]);
    store.fertilizerTypes = [{ id: 2, name: "synthetic" }] as FertilizerType[];
    await flushPromises();
    expect((wrapper.vm as any).fertilizerOptions.map((o: { value: number }) => o.value)).toEqual([
      -1, 2,
    ]);
    wrapper.unmount();
  });

  it("keeps the form open and pending until the request settles, then closes it", async () => {
    const { wrapper, store } = mountRecords();
    await flushPromises();

    let resolveAdd!: (value: unknown) => void;
    vi.mocked(store.addRecord).mockReturnValue(
      new Promise((res) => {
        resolveAdd = res;
      }) as never,
    );

    (wrapper.vm as any).openAdd();
    const pending = (wrapper.vm as any).submitDraft({ date: 1_700_000_000_000 });
    await flushPromises();

    expect((wrapper.vm as any).showModal).toBe(true);
    expect((wrapper.vm as any).isSaving).toBe(true);
    expect(store.addRecord).toHaveBeenCalledWith(1, {
      date: 1_700_000_000_000,
      usedFertilizer: false,
      fertilizerTypeId: undefined,
    });

    resolveAdd(record(15, Date.now()));
    await pending;
    expect((wrapper.vm as any).showModal).toBe(false);
    expect((wrapper.vm as any).isSaving).toBe(false);
    wrapper.unmount();
  });

  it("keeps the form open with the draft when saving fails", async () => {
    const { wrapper, store } = mountRecords();
    await flushPromises();
    vi.mocked(store.addRecord).mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    (wrapper.vm as any).openAdd();
    await (wrapper.vm as any).submitDraft({ date: 1_700_000_000_000 });

    expect((wrapper.vm as any).showModal).toBe(true);
    expect((wrapper.vm as any).isSaving).toBe(false);
    wrapper.unmount();
  });

  it("maps records to local day keys and per-type fertilizer markers", async () => {
    const day = new Date(2026, 4, 3, 23, 30).getTime();
    const { wrapper, store } = mountRecords([
      { ...record(1, day), usedFertilizer: false },
      { ...record(2, day + 86_400_000), usedFertilizer: true, fertilizerTypeId: 1 },
      { ...record(3, day + 2 * 86_400_000), usedFertilizer: true, fertilizerTypeId: 2 },
      { ...record(4, day + 3 * 86_400_000), usedFertilizer: true, fertilizerTypeId: 3 },
      { ...record(5, day + 4 * 86_400_000), usedFertilizer: true, fertilizerTypeId: 4 },
      { ...record(6, day + 5 * 86_400_000), usedFertilizer: false, fertilizerTypeId: 2 },
    ]);
    store.fertilizerTypes = [
      { id: 2, name: "synthetic" },
      { id: 3, name: "synthetic" },
      { id: 4, name: "organic" },
    ];
    await flushPromises();
    expect(
      (wrapper.vm as any).mappedRecords.map((d: CalendarDates) => [d.date, d.category.name]),
    ).toEqual([
      ["2026-05-03", "watering.category.no_fertilizer"],
      ["2026-05-04", "watering.category.organic"],
      ["2026-05-05", "watering.category.mineral"],
      ["2026-05-06", "watering.category.mineral"],
      ["2026-05-07", "watering.category.organic"],
      ["2026-05-08", "watering.category.no_fertilizer"],
    ]);
    wrapper.unmount();
  });
});

describe("WateringRecords: one tap on a calendar day", () => {
  const recordDay = new Date(2026, 4, 3, 12, 0).getTime();

  it("opens the add form for an empty day on the first tap", async () => {
    const { wrapper } = mountRecords([record(1, recordDay)]);
    await flushPromises();

    (wrapper.vm as any).onDateChange("2026-05-10");

    expect((wrapper.vm as any).showModal).toBe(true);
    expect((wrapper.vm as any).modalMode).toBe("add");
    expect((wrapper.vm as any).modalDay).toBe("2026-05-10");
    expect((wrapper.vm as any).showPopover).toBe(false);
    expect((wrapper.vm as any).selectedDate).toBe("2026-05-10");
    wrapper.unmount();
  });

  it("opens the popover and not the add form for a day with a record", async () => {
    const { wrapper } = mountRecords([record(1, recordDay)]);
    await flushPromises();

    (wrapper.vm as any).onDateChange("2026-05-03");

    expect((wrapper.vm as any).showPopover).toBe(true);
    expect((wrapper.vm as any).selectedRecord?.id).toBe(1);
    expect((wrapper.vm as any).showModal).toBe(false);
    wrapper.unmount();
  });

  it("opens nothing for an empty day when adding is not allowed", async () => {
    const { wrapper } = mountRecords([record(1, recordDay)], { showAddButton: false });
    await flushPromises();

    (wrapper.vm as any).onDateChange("2026-05-10");

    expect((wrapper.vm as any).showModal).toBe(false);
    expect((wrapper.vm as any).showPopover).toBe(false);
    wrapper.unmount();
  });

  it("renders no double tap hint and no longer ships its locale key", async () => {
    const { wrapper } = mountRecords([record(1, recordDay)]);
    await flushPromises();

    expect(wrapper.find(".hint").exists()).toBe(false);
    expect("plantdetail.double_tap_hint" in (en as Record<string, string>)).toBe(false);
    expect("plantdetail.double_tap_hint" in (de as Record<string, string>)).toBe(false);
    wrapper.unmount();
  });
});

// ── PlantOverview view ───────────────────────────────────────────────────────

const mountOverview = (renderStubDefaultSlot = false) => {
  const pinia = createTestingPinia({ createSpy: vi.fn });
  const wrapper = shallowMount(PlantOverview, {
    global: { plugins: [pinia], renderStubDefaultSlot },
  });
  return { wrapper, store: usePlantsStore(pinia) };
};

const plant = (id: number, userId: number, isPublic: boolean) =>
  ({ id, userId, name: `plant ${id}`, isPublic, speciesName: null }) as unknown as PlantView;
const shownIds = (wrapper: { vm: unknown }) =>
  (wrapper.vm as any).overviewItems.map((item: { id: number }) => item.id);

describe("PlantOverview: store-driven lists", () => {
  it("shows the active segment's plants and repaints when the store changes", async () => {
    const { wrapper, store } = mountOverview();
    await flushPromises();
    expect(shownIds(wrapper)).toEqual([]);

    store.mine.items = [plant(1, 1, false), plant(2, 1, true)];
    store.public.items = [plant(2, 1, true), plant(3, 9, true)];
    await flushPromises();
    expect(shownIds(wrapper)).toEqual([1, 2]);

    // an optimistic paint elsewhere shows up without any event or refetch
    store.mine.items = [...store.mine.items, plant(-100, 1, false)];
    await flushPromises();
    expect(shownIds(wrapper)).toEqual([1, 2, -100]);

    (wrapper.vm as any).handleSegmentChange("public");
    await flushPromises();
    expect(shownIds(wrapper)).toEqual([2, 3]);
    wrapper.unmount();
  });

  it("hands the header the same segments array across re-renders", async () => {
    const { wrapper, store } = mountOverview(true);
    await flushPromises();
    const header = () => wrapper.findComponent({ name: "OverviewHeader" });
    const first = header().props("segments");
    expect(first).toHaveLength(2);

    store.mine.items = [plant(1, 1, false)];
    (wrapper.vm as any).handleSegmentChange("public");
    await flushPromises();

    expect(header().props("segments")).toBe(first);
    wrapper.unmount();
  });

  it("hands the list the same props when unrelated page state changes", async () => {
    const { wrapper, store } = mountOverview(true);
    store.mine.items = [plant(1, 1, false)];
    await flushPromises();
    const list = () => wrapper.findComponent({ name: "ItemsOverview" });
    const before = { ...list().props() };

    (wrapper.vm as any).openAddModal();
    await flushPromises();

    for (const [key, value] of Object.entries(list().props())) {
      expect(value, key).toBe(before[key]);
    }
    wrapper.unmount();
  });

  it("uses the reconciled plant id for the dependent image upload", async () => {
    const { wrapper, store } = mountOverview();
    await flushPromises();
    vi.mocked(store.addPlant).mockResolvedValue({ id: 7, name: "Monstera" } as PlantView);

    const image = new File(["x"], "img.jpg", { type: "image/jpeg" });
    await (wrapper.vm as any).addPlant({
      name: "Monstera",
      species: "Monstera deliciosa",
      substrateId: 1,
      image,
    });
    await flushPromises();

    // The upload received the SERVER id from the reconciled plant,
    // never a raw snake_case field off the response.
    expect(store.uploadPlantImage).toHaveBeenCalledWith(7, image);
    wrapper.unmount();
  });
});
