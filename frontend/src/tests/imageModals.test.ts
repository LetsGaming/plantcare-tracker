/** The photo editing and upload modals: what they emit, when, and how their draft resets. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);
vi.mock("@/shared/services/ImageService", () => ({
  default: { editImage: vi.fn(), deleteImage: vi.fn() },
}));

import ImageService from "@/shared/services/ImageService";
import ImageEditingModal from "@/features/plants/components/ImageEditingModal.vue";
import ImageUploadModal from "@/shared/components/images/ImageUploadModal.vue";

const FormStub = defineComponent({
  name: "BaseFormModal",
  props: {
    isOpen: Boolean,
    isLoading: Boolean,
    formData: { type: Object, default: () => ({}) },
    deleteHandler: { type: Function, default: undefined },
  },
  emits: ["submit", "close"],
  render() {
    return h("div");
  },
});

const photo = (overrides: Partial<Image> = {}): Image => ({
  id: 3,
  url: "/uploads/3.webp",
  date: "2026-01-01",
  date_millis: 1767225600000,
  ...overrides,
});

const entityType = { name: "plant", id: 1 } as unknown as EntityType;

const form = (wrapper: ReturnType<typeof mount>) => wrapper.findComponent(FormStub);
const draft = (wrapper: ReturnType<typeof mount>) =>
  form(wrapper).props("formData") as { date?: number; file?: File };

const mountEditing = (props: Record<string, unknown> = {}) =>
  mount(ImageEditingModal, {
    props: { isOpen: false, image: photo(), entityType, ...props },
    global: { stubs: { BaseFormModal: FormStub } },
  });

const mountUpload = (props: Record<string, unknown> = {}) =>
  mount(ImageUploadModal, {
    props: { isOpen: false, isLoading: false, cardTitle: "Monty", onClose: vi.fn(), ...props },
    global: { stubs: { BaseFormModal: FormStub } },
  });

beforeEach(() => {
  vi.mocked(ImageService.editImage).mockReset();
  vi.mocked(ImageService.deleteImage).mockReset();
});

describe("ImageEditingModal", () => {
  it("deletes the photo and reports it as edited", async () => {
    vi.mocked(ImageService.deleteImage).mockResolvedValue(undefined as never);
    const wrapper = mountEditing();

    await (form(wrapper).props("deleteHandler") as () => Promise<void>)();

    expect(ImageService.deleteImage).toHaveBeenCalledWith(3);
    expect(wrapper.emitted("edited")).toHaveLength(1);
    expect(form(wrapper).props("isLoading")).toBe(false);
  });

  it("does not report a failed delete and stops loading", async () => {
    let fail: (reason: Error) => void = () => undefined;
    vi.mocked(ImageService.deleteImage).mockReturnValue(
      new Promise((_resolve, reject) => (fail = reject)) as never,
    );
    const wrapper = mountEditing();

    const pending = (form(wrapper).props("deleteHandler") as () => Promise<void>)();
    await flushPromises();
    expect(form(wrapper).props("isLoading")).toBe(true);

    fail(new Error("boom"));
    await expect(pending).rejects.toThrow("boom");
    await flushPromises();

    expect(wrapper.emitted("edited")).toBeUndefined();
    expect(form(wrapper).props("isLoading")).toBe(false);
  });

  it("sends the draft date and reports the edit", async () => {
    vi.mocked(ImageService.editImage).mockResolvedValue({} as never);
    const wrapper = mountEditing();
    draft(wrapper).date = 1700000000000;

    form(wrapper).vm.$emit("submit");
    await flushPromises();

    expect(ImageService.editImage).toHaveBeenCalledWith(3, 1700000000000, undefined);
    expect(wrapper.emitted("edited")).toHaveLength(1);
  });

  it("does not report an edit that failed", async () => {
    vi.mocked(ImageService.editImage).mockRejectedValue(new Error("boom"));
    const wrapper = mountEditing();

    form(wrapper).vm.$emit("submit");
    await flushPromises();

    expect(wrapper.emitted("edited")).toBeUndefined();
    expect(form(wrapper).props("isLoading")).toBe(false);
  });

  it("emits nothing and sends nothing when there is no file and no date", async () => {
    const wrapper = mountEditing();
    draft(wrapper).date = undefined;

    form(wrapper).vm.$emit("submit");
    await flushPromises();

    expect(ImageService.editImage).not.toHaveBeenCalled();
    expect(wrapper.emitted("edited")).toBeUndefined();
  });

  it("restores the draft from the photo when the modal opens", async () => {
    const wrapper = mountEditing();
    draft(wrapper).date = 1700000000000;
    draft(wrapper).file = new File(["x"], "a.png", { type: "image/png" });

    await wrapper.setProps({ isOpen: true });

    expect(draft(wrapper)).toEqual({ file: undefined, date: photo().date_millis });
  });

  it("restores the draft when another photo is shown", async () => {
    const wrapper = mountEditing({ isOpen: true });
    draft(wrapper).date = 1700000000000;

    await wrapper.setProps({ image: photo({ id: 4, date_millis: 1770000000000 }) });

    expect(draft(wrapper)).toEqual({ file: undefined, date: 1770000000000 });
  });

  it("keeps the draft while the modal closes", async () => {
    const wrapper = mountEditing({ isOpen: true });
    draft(wrapper).date = 1700000000000;

    await wrapper.setProps({ isOpen: false });

    expect(draft(wrapper).date).toBe(1700000000000);
  });
});

describe("ImageUploadModal", () => {
  it("emits the draft only when a file is set", async () => {
    const wrapper = mountUpload();

    form(wrapper).vm.$emit("submit");
    await flushPromises();
    expect(wrapper.emitted("submit")).toBeUndefined();

    const file = new File(["x"], "a.png", { type: "image/png" });
    draft(wrapper).file = file;
    draft(wrapper).date = 1700000000000;
    form(wrapper).vm.$emit("submit");
    await flushPromises();

    expect(wrapper.emitted("submit")).toHaveLength(1);
    expect(wrapper.emitted("submit")![0][0]).toMatchObject({ file, date: 1700000000000 });
  });

  it("clears the draft when the modal opens", async () => {
    const wrapper = mountUpload({ isOpen: true });
    draft(wrapper).file = new File(["x"], "a.png", { type: "image/png" });
    draft(wrapper).date = 1700000000000;

    await wrapper.setProps({ isOpen: false });
    await wrapper.setProps({ isOpen: true });

    expect(draft(wrapper).file).toBeUndefined();
    expect(draft(wrapper).date).toBeUndefined();
    form(wrapper).vm.$emit("submit");
    expect(wrapper.emitted("submit")).toBeUndefined();
  });
});
