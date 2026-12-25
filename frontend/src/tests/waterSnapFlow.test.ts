import { describe, it, expect, vi, beforeEach } from "vitest";
import { shallowMount, flushPromises } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";
import { defineComponent, nextTick } from "vue";

vi.mock("@/shared/services/general/ToastService", () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn(), showToastWithAction: vi.fn() },
}));
vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: {
    t: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key} ${JSON.stringify(vars)}` : key,
    getLocale: () => "en",
  },
}));

const recognition = vi.hoisted(() => ({
  status: vi.fn(),
  match: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/features/watering/services/RecognitionService", () => ({ default: recognition }));
const images = vi.hoisted(() => ({ deleteImage: vi.fn() }));
vi.mock("@/shared/services/ImageService", () => ({ default: images }));

import WaterRound from "@/features/watering/views/WaterRound.vue";
import SnapButton from "@/features/watering/components/SnapButton.vue";
import SnapMatchSheet from "@/features/watering/components/SnapMatchSheet.vue";
import PlantPickerModal from "@/features/watering/components/PlantPickerModal.vue";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useWateringStore } from "@/features/watering/stores/watering";
import { useSessionStore } from "@/features/account/stores/session";
import { useSnapSettingsStore } from "@/features/watering/stores/snapSettings";
import ToastService from "@/shared/services/general/ToastService";
import { UNDO_TOAST_MS } from "@/features/watering/utils/undo";
import PlantMapper from "@/features/plants/mapping/PlantMapping";
import { apiImageDto, apiPlantDetail, apiPlantListItem, apiWateringSummary } from "@/tests/helpers";

const DAY = 86_400_000;
const plant = (
  id: number,
  name: string,
  daysAgo: number,
  interval: number,
  cover: APIImageDTO | null = null,
): PlantView =>
  PlantMapper.mapListItem(
    apiPlantListItem({
      plant_id: id,
      plant_name: name,
      cover,
      watering: apiWateringSummary({
        last_watered_at: Date.now() - daysAgo * DAY,
        avg_interval_days: interval,
      }),
    }),
  );
const defaultPlants = (cover: APIImageDTO | null = null) => [
  plant(1, "Fine", 1, 7, cover),
  plant(2, "Thirsty", 20, 7),
  plant(3, "Parched", 30, 14),
];

type Vm = {
  onPhoto(file: File): Promise<void>;
  onPick(plantId: number): Promise<void>;
  onFertilize(typeId: number): Promise<void>;
  onUndo(): Promise<void>;
  closeSheet(): void;
  rawTopId: number | null;
  sheet: { open: boolean; state: string };
};

const photo = () => new File(["x"], "p.jpg", { type: "image/jpeg" });

const focusButton = vi.hoisted(() => vi.fn());
const SnapButtonStub = defineComponent({
  name: "SnapButton",
  methods: { focusButton: () => focusButton() },
  template: "<div />",
});

const mountRound = async ({
  guest = false,
  keepPhoto = true,
  cover = null as APIImageDTO | null,
} = {}) => {
  const pinia = createTestingPinia({ createSpy: vi.fn });
  const plants = usePlantsStore(pinia);
  const watering = useWateringStore(pinia);
  const overridable = (store: object) => store as unknown as Record<string, unknown>;
  overridable(plants).personalPlants = defaultPlants(cover);
  watering.fertilizerTypes = [{ id: 4, name: "Bloom" } as FertilizerType];
  overridable(useSessionStore(pinia)).isGuest = guest;
  useSnapSettingsStore(pinia).keepPhoto = keepPhoto;
  const wrapper = shallowMount(WaterRound, {
    global: {
      plugins: [pinia],
      renderStubDefaultSlot: true,
      stubs: { SnapButton: SnapButtonStub, RoundFooter: false },
    },
  });
  await flushPromises();
  return { wrapper, plants, watering, vm: wrapper.vm as unknown as Vm };
};

const sheetProps = (wrapper: ReturnType<typeof shallowMount>) =>
  wrapper.findComponent(SnapMatchSheet).props() as InstanceType<typeof SnapMatchSheet>["$props"];

describe("WaterRound snap flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recognition.status.mockResolvedValue(true);
    recognition.match.mockResolvedValue({
      snapshotId: "snap1",
      threshold: 0.8,
      candidates: [
        { plantId: 1, score: 0.9 },
        { plantId: 3, score: 0.86 },
      ],
    });
    recognition.confirm.mockResolvedValue({ recordId: 55, imageId: 66 });
  });

  it("hides the snap button when recognition is unavailable", async () => {
    recognition.status.mockResolvedValue(false);
    const { wrapper } = await mountRound();
    expect(wrapper.findComponent(SnapButton).exists()).toBe(false);
  });

  it("hides the snap button for guests", async () => {
    const { wrapper } = await mountRound({ guest: true });
    expect(wrapper.findComponent(SnapButton).exists()).toBe(false);
  });

  it("shows the snap button when recognition is available", async () => {
    const { wrapper } = await mountRound();
    expect(wrapper.findComponent(SnapButton).exists()).toBe(true);
  });

  it("matches a photo and offers reranked candidates with the confidence flag", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "snap1",
      threshold: 0.8,
      candidates: [
        { plantId: 3, score: 0.9 },
        { plantId: 1, score: 0.86 },
      ],
    });
    const { wrapper } = await mountRound();
    const file = photo();
    wrapper.findComponent(SnapButton).vm.$emit("photo", file);
    await flushPromises();
    expect(recognition.match).toHaveBeenCalledWith(file);
    const props = sheetProps(wrapper);
    expect(props.isOpen).toBe(true);
    expect(props.state).toBe("candidates");
    expect(props.confident).toBe(true);
    expect(props.candidates?.map((c: { plantId: number }) => c.plantId)).toEqual([3, 1]);
    expect(props.candidates?.[0]).toMatchObject({ name: "Parched", tone: "overdue" });
  });

  it("flags a weak best match as not confident", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.8,
      candidates: [{ plantId: 1, score: 0.4 }],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("closes the sheet when matching fails", async () => {
    recognition.match.mockRejectedValue(new Error("busy"));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).isOpen).toBe(false);
  });

  it("ignores a match result that arrives after the sheet was dismissed", async () => {
    let resolve!: (value: unknown) => void;
    recognition.match.mockReturnValue(new Promise((r) => (resolve = r)));
    const { wrapper, vm } = await mountRound();
    const pending = vm.onPhoto(photo());
    await nextTick();
    wrapper.findComponent(SnapMatchSheet).vm.$emit("close");
    resolve({ snapshotId: "late", threshold: 0.8, candidates: [{ plantId: 1, score: 0.9 }] });
    await pending;
    expect(sheetProps(wrapper).isOpen).toBe(false);
    await vm.onPick(1);
    expect(recognition.confirm).not.toHaveBeenCalled();
  });

  it("confirms once with the keep photo setting and refreshes the plant", async () => {
    const { wrapper, plants, watering, vm } = await mountRound({ keepPhoto: false });
    await vm.onPhoto(photo());
    expect(vm.rawTopId).toBe(1);
    await vm.onPick(1);
    expect(vm.rawTopId).toBeNull();
    expect(recognition.confirm).toHaveBeenCalledTimes(1);
    expect(recognition.confirm).toHaveBeenCalledWith("snap1", { plantId: 1, keepPhoto: false });
    expect(watering.ensureRecords).not.toHaveBeenCalled();
    expect(plants.getPlant).toHaveBeenCalledWith(1, true);
    expect(sheetProps(wrapper).state).toBe("logged");
    expect(sheetProps(wrapper).loggedName).toBe("Fine");
  });

  it("does not confirm twice when a pick is repeated while in flight", async () => {
    let resolve!: (value: unknown) => void;
    recognition.confirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    const first = vm.onPick(1);
    const second = vm.onPick(3);
    await nextTick();
    expect(sheetProps(wrapper).busy).toBe(true);
    resolve({ recordId: 1, imageId: null });
    await Promise.all([first, second]);
    expect(recognition.confirm).toHaveBeenCalledTimes(1);
    await vm.onPick(1);
    expect(recognition.confirm).toHaveBeenCalledTimes(1);
  });

  it("restarts from a new photo after a failed confirmation", async () => {
    recognition.confirm.mockRejectedValue(new Error("gone"));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    expect(sheetProps(wrapper).isOpen).toBe(false);
    expect(sheetProps(wrapper).busy).toBe(false);
    await vm.onPick(1);
    expect(recognition.confirm).toHaveBeenCalledTimes(1);
  });

  it("still shows the logged state when refreshing the plant fails", async () => {
    const { wrapper, plants, vm } = await mountRound();
    vi.mocked(plants.getPlant).mockRejectedValue(new Error("offline"));
    await vm.onPhoto(photo());
    await vm.onPick(1);
    expect(sheetProps(wrapper).state).toBe("logged");
  });

  it("opens the picker for other plants and confirms its pick", async () => {
    const { wrapper } = await mountRound();
    wrapper.findComponent(SnapButton).vm.$emit("photo", photo());
    await flushPromises();
    wrapper.findComponent(SnapMatchSheet).vm.$emit("other");
    await flushPromises();
    expect(wrapper.findComponent(PlantPickerModal).props("isOpen")).toBe(true);
    wrapper.findComponent(PlantPickerModal).vm.$emit("pick", 2);
    await flushPromises();
    expect(recognition.confirm).toHaveBeenCalledWith("snap1", { plantId: 2, keepPhoto: true });
    expect(wrapper.findComponent(PlantPickerModal).props("isOpen")).toBe(false);
  });

  it("adds fertilizer to the logged record", async () => {
    const { watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    await vm.onFertilize(4);
    expect(watering.editRecord).toHaveBeenCalledWith(1, 55, {
      usedFertilizer: true,
      fertilizerTypeId: 4,
    });
  });

  it("undo deletes the record and the kept photo", async () => {
    const { wrapper, plants, watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    vi.mocked(plants.getPlant).mockClear();
    await vm.onUndo();
    expect(watering.deleteRecord).toHaveBeenCalledWith(1, 55);
    expect(images.deleteImage).toHaveBeenCalledWith(66);
    expect(plants.getPlant).toHaveBeenCalledWith(1, true);
    expect(sheetProps(wrapper).isOpen).toBe(false);
  });

  it("undo skips the image delete when no photo was kept", async () => {
    recognition.confirm.mockResolvedValue({ recordId: 55, imageId: null });
    const { watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    await vm.onUndo();
    expect(watering.deleteRecord).toHaveBeenCalledWith(1, 55);
    expect(images.deleteImage).not.toHaveBeenCalled();
  });

  it("passes the logged plant image and id to the sheet", async () => {
    const { wrapper, vm } = await mountRound({ cover: apiImageDto({ id: 9 }) });
    await vm.onPhoto(photo());
    await vm.onPick(1);
    expect(sheetProps(wrapper).loggedImage).toEqual(
      expect.objectContaining({ id: 9, srcset: expect.stringContaining("160w") }),
    );
    expect(sheetProps(wrapper).loggedPlantId).toBe(1);
  });

  it("shows the latest photo of the logged plant when it has no cover", async () => {
    const { wrapper, plants, vm } = await mountRound();
    const detail = PlantMapper.mapDetail(
      apiPlantDetail({
        plant_id: 1,
        plant_name: "Fine",
        cover: null,
        images: [apiImageDto({ id: 1 }), apiImageDto({ id: 2 }), apiImageDto({ id: 3 })],
      }),
    );
    (plants as unknown as Record<string, unknown>).personalPlants = [
      detail,
      ...defaultPlants().slice(1),
    ];
    await vm.onPhoto(photo());
    await vm.onPick(1);
    expect(sheetProps(wrapper).loggedImage?.id).toBe(3);
  });

  it("hands the sheet candidates with their cover image and tone", async () => {
    const { wrapper, vm } = await mountRound({ cover: apiImageDto({ id: 9 }) });
    await vm.onPhoto(photo());
    const first = sheetProps(wrapper).candidates?.find((c: { plantId: number }) => c.plantId === 1);
    expect(first?.image?.id).toBe(9);
    expect(first?.tone).toBe("ok");
  });

  it("returns focus to the snap button when the sheet closes", async () => {
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    focusButton.mockClear();
    wrapper.findComponent(SnapMatchSheet).vm.$emit("close");
    await nextTick();
    expect(focusButton).toHaveBeenCalledTimes(1);
  });

  it("returns focus to the snap button after undo", async () => {
    const { vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    focusButton.mockClear();
    await vm.onUndo();
    await nextTick();
    expect(focusButton).toHaveBeenCalledTimes(1);
  });

  it("does not move focus while a confirmation is in flight", async () => {
    let resolve!: (value: unknown) => void;
    recognition.confirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    focusButton.mockClear();
    const pick = vm.onPick(1);
    await nextTick();
    wrapper.findComponent(SnapMatchSheet).vm.$emit("close");
    await nextTick();
    expect(focusButton).not.toHaveBeenCalled();
    resolve({ recordId: 1, imageId: null });
    await pick;
  });

  it("reports an unsupported or oversized photo", async () => {
    const { wrapper } = await mountRound();
    wrapper.findComponent(SnapButton).vm.$emit("invalid", "type");
    expect(ToastService.showError).toHaveBeenCalledWith("water.snap_bad_type");
    wrapper.findComponent(SnapButton).vm.$emit("invalid", "size");
    expect(ToastService.showError).toHaveBeenCalledWith("water.snap_too_large");
  });

  it("keeps the record deleted once and closes the sheet when the photo delete fails", async () => {
    images.deleteImage.mockRejectedValue(new Error("gone"));
    const { wrapper, plants, watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    vi.mocked(plants.getPlant).mockClear();
    await vm.onUndo();
    await vm.onUndo();
    expect(watering.deleteRecord).toHaveBeenCalledTimes(1);
    expect(plants.getPlant).toHaveBeenCalledWith(1, true);
    expect(sheetProps(wrapper).isOpen).toBe(false);
  });

  it("keeps the sheet open and retries when deleting the record fails", async () => {
    const { wrapper, watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    vi.mocked(watering.deleteRecord).mockRejectedValueOnce(new Error("offline"));
    await vm.onUndo();
    expect(sheetProps(wrapper).isOpen).toBe(true);
    expect(images.deleteImage).not.toHaveBeenCalled();
    await vm.onUndo();
    expect(watering.deleteRecord).toHaveBeenCalledTimes(2);
    expect(images.deleteImage).toHaveBeenCalledWith(66);
    expect(sheetProps(wrapper).isOpen).toBe(false);
  });

  it("ignores a close request while a confirmation is in flight", async () => {
    let resolve!: (value: unknown) => void;
    recognition.confirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    const pending = vm.onPick(1);
    vm.closeSheet();
    await nextTick();
    expect(sheetProps(wrapper).isOpen).toBe(true);
    resolve({ recordId: 55, imageId: null });
    await pending;
    expect(sheetProps(wrapper).state).toBe("logged");
  });

  it("offers a toast with undo when the confirmation resolves after the sheet closed", async () => {
    let resolve!: (value: unknown) => void;
    recognition.confirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    const pending = vm.onPick(1);
    vm.sheet.open = false;
    resolve({ recordId: 55, imageId: null });
    await pending;
    expect(ToastService.showToastWithAction).toHaveBeenCalledTimes(1);
    const [message, , handler, duration] = vi.mocked(ToastService.showToastWithAction).mock
      .calls[0];
    expect(message).toEqual({ key: "water.snap_logged", vars: { name: "Fine" } });
    expect(duration).toBe(UNDO_TOAST_MS);
    await handler();
    await flushPromises();
    expect(watering.deleteRecord).toHaveBeenCalledWith(1, 55);
  });

  it("disables the sheet while a fertilizer edit is in flight and marks the type afterwards", async () => {
    let resolve!: (value: unknown) => void;
    const { wrapper, watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    vi.mocked(watering.editRecord).mockReturnValue(new Promise((r) => (resolve = r)) as never);
    const pending = vm.onFertilize(4);
    await nextTick();
    expect(sheetProps(wrapper).busy).toBe(true);
    await vm.onFertilize(4);
    expect(watering.editRecord).toHaveBeenCalledTimes(1);
    expect(sheetProps(wrapper).selectedFertilizerId).toBeNull();
    resolve({});
    await pending;
    await nextTick();
    expect(sheetProps(wrapper).busy).toBe(false);
    expect(sheetProps(wrapper).selectedFertilizerId).toBe(4);
  });

  it("does not mark a fertilizer as selected when the edit fails", async () => {
    const { wrapper, watering, vm } = await mountRound();
    await vm.onPhoto(photo());
    await vm.onPick(1);
    vi.mocked(watering.editRecord).mockRejectedValue(new Error("offline"));
    await vm.onFertilize(4);
    expect(sheetProps(wrapper).selectedFertilizerId).toBeNull();
  });

  it("is not confident when the due bonus puts a low scoring plant first", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.82,
      candidates: [
        { plantId: 1, score: 0.84 },
        { plantId: 3, score: 0.8 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(3);
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("is not confident when the top scoring plant is not in the round", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.8,
      candidates: [
        { plantId: 99, score: 0.95 },
        { plantId: 1, score: 0.5 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(1);
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("is not confident when the due bonus reorders past the raw best match", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.7,
      candidates: [
        { plantId: 1, score: 0.83 },
        { plantId: 3, score: 0.8 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.map((c: { plantId: number }) => c.plantId)).toEqual([
      3, 1,
    ]);
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("is confident when the raw best match is first and clears the threshold", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.8,
      candidates: [
        { plantId: 3, score: 0.9 },
        { plantId: 1, score: 0.5 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(3);
    expect(sheetProps(wrapper).confident).toBe(true);
  });

  it("is not confident when the raw best match is first but below the threshold", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.8,
      candidates: [
        { plantId: 3, score: 0.7 },
        { plantId: 1, score: 0.5 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(3);
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("is not confident when the raw best match is outside the round even above the threshold", async () => {
    recognition.match.mockResolvedValue({
      snapshotId: "s",
      threshold: 0.4,
      candidates: [
        { plantId: 99, score: 0.95 },
        { plantId: 1, score: 0.5 },
      ],
    });
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(1);
    expect(sheetProps(wrapper).confident).toBe(false);
  });

  it("forgets the previous raw best match while a second photo is matching", async () => {
    let resolveSecond!: (value: unknown) => void;
    recognition.match
      .mockResolvedValueOnce({
        snapshotId: "a",
        threshold: 0.8,
        candidates: [{ plantId: 3, score: 0.9 }],
      })
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));
    const { wrapper, vm } = await mountRound();
    await vm.onPhoto(photo());
    expect(sheetProps(wrapper).confident).toBe(true);
    expect(vm.rawTopId).toBe(3);
    const pending = vm.onPhoto(photo());
    await nextTick();
    expect(sheetProps(wrapper).state).toBe("matching");
    expect(vm.rawTopId).toBeNull();
    expect(sheetProps(wrapper).confident).toBe(false);
    resolveSecond({
      snapshotId: "b",
      threshold: 0.4,
      candidates: [
        { plantId: 99, score: 0.95 },
        { plantId: 3, score: 0.5 },
      ],
    });
    await pending;
    expect(vm.rawTopId).toBe(99);
    expect(sheetProps(wrapper).candidates?.[0].plantId).toBe(3);
    expect(sheetProps(wrapper).confident).toBe(false);
  });
});

describe("PlantPickerModal", () => {
  const manyPlants = (count: number) =>
    Array.from({ length: count }, (_, index) =>
      PlantMapper.mapListItem(
        apiPlantListItem({
          plant_id: index + 1,
          plant_name: `Plant ${String(index + 1).padStart(3, "0")}`,
          cover: null,
        }),
      ),
    ).reverse();

  const mountPicker = (count = 100) => {
    const pinia = createTestingPinia({ createSpy: vi.fn });
    (usePlantsStore(pinia) as unknown as Record<string, unknown>).personalPlants =
      manyPlants(count);
    return shallowMount(PlantPickerModal, {
      props: { isOpen: true },
      global: { plugins: [pinia], renderStubDefaultSlot: true },
    });
  };

  const names = (wrapper: ReturnType<typeof mountPicker>) =>
    wrapper.findAll(".plant .name").map((node) => node.text());

  it("mounts only the first 40 plants of a long library, sorted by name", () => {
    const wrapper = mountPicker();
    const shown = names(wrapper);
    expect(shown).toHaveLength(40);
    expect(shown[0]).toBe("Plant 001");
    expect(shown[39]).toBe("Plant 040");
  });

  it("grows by 40 on each infinite scroll event and completes the event", async () => {
    const wrapper = mountPicker();
    const complete = vi.fn();
    wrapper
      .findComponent({ name: "IonInfiniteScroll" })
      .vm.$emit("ionInfinite", { target: { complete } });
    await nextTick();
    expect(names(wrapper)).toHaveLength(80);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("stops offering more once everything is shown", async () => {
    const wrapper = mountPicker(45);
    expect(wrapper.findComponent({ name: "IonInfiniteScroll" }).props("disabled")).toBe(false);
    wrapper
      .findComponent({ name: "IonInfiniteScroll" })
      .vm.$emit("ionInfinite", { target: { complete: vi.fn() } });
    await nextTick();
    expect(names(wrapper)).toHaveLength(45);
    expect(wrapper.findComponent({ name: "IonInfiniteScroll" }).props("disabled")).toBe(true);
  });

  it("filters through the debounced search bar and resets the window", async () => {
    const wrapper = mountPicker();
    wrapper
      .findComponent({ name: "IonInfiniteScroll" })
      .vm.$emit("ionInfinite", { target: { complete: vi.fn() } });
    await nextTick();
    wrapper.findComponent({ name: "SearchBar" }).vm.$emit("search", "plant 09");
    await nextTick();
    expect(names(wrapper)).toHaveLength(10);
    wrapper.findComponent({ name: "SearchBar" }).vm.$emit("search", "");
    await nextTick();
    expect(names(wrapper)).toHaveLength(40);
  });

  it("emits the id of the tapped plant", async () => {
    const wrapper = mountPicker();
    await wrapper.findAll(".plant")[1].trigger("click");
    expect(wrapper.emitted("pick")?.[0]).toEqual([2]);
  });

  it("renders thumbnails through the 64px image component", () => {
    const thumb = mountPicker(3).findComponent({ name: "ProgressiveImage" });
    expect(thumb.props("sizes")).toBe("64px");
    expect(thumb.props("seed")).toBe("1");
  });
});
