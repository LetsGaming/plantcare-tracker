interface DetailVm {
  reload(): Promise<void>;
  showEditingModal: boolean;
  showEditModal: boolean;
}

/**
 * Deleting a component or a substrate from its detail page: the success path
 * (store removal, toast, navigation, modal closing) and the failure path,
 * which must leave the page where it is and keep no stale fallback behind.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import {
  apiComponentListItem,
  apiSubstrateDetail,
  createInstalledPinia,
  resetStore,
  toast,
  vmOf,
} from "./helpers";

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
import { useComponentsStore } from "@/features/components/stores/components";
import { useSubstratesStore } from "@/features/substrates/stores/substrates";
import ComponentDetails from "@/features/components/views/ComponentDetails.vue";
import SubstrateDetails from "@/features/substrates/views/SubstrateDetails.vue";

const passthrough = () =>
  defineComponent({
    render() {
      return h("div", this.$slots.default?.());
    },
  });

const modalStub = (name: string) =>
  defineComponent({
    name,
    props: { isOpen: Boolean, isLoading: Boolean },
    emits: ["close", "save", "delete"],
    render() {
      return h("div", { "data-modal": name, "data-open": String(this.isOpen) });
    },
  });

const baseStubs = {
  IonPage: passthrough(),
  IonContent: passthrough(),
  DetailsHeader: true,
  DetailHero: true,
  PullRefresher: true,
  StateBlock: true,
  SubstrateContainer: true,
  ImageUploadModal: true,
  "router-link": true,
};

const replace = vi.fn();

const mountDetails = async (
  view: typeof ComponentDetails | typeof SubstrateDetails,
  modal: string,
  props: { id: string },
) => {
  const pinia = await createInstalledPinia();
  const wrapper = mount(view, {
    props,
    global: {
      plugins: [pinia],
      mocks: { $router: { replace } },
      stubs: { ...baseStubs, [modal]: modalStub(modal) },
    },
  });
  await vmOf<DetailVm>(wrapper).reload();
  await flushPromises();
  return { wrapper, pinia, vm: vmOf<DetailVm>(wrapper) };
};

beforeEach(() => {
  resetStore();
  replace.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  vi.mocked(ApiUtils.get).mockReset();
  vi.mocked(ApiUtils.delete).mockReset();
});

describe("ComponentDetails delete", () => {
  const modal = "ComponentEditingModal";
  const open = async () => {
    vi.mocked(ApiUtils.get).mockResolvedValue({
      ...apiComponentListItem({ id: 1 }),
      images: [],
    } as never);
    const mounted = await mountDetails(ComponentDetails, modal, { id: "1" });
    mounted.vm.showEditingModal = true;
    await flushPromises();
    return mounted;
  };

  it("removes the component, reports success, leaves for the overview and closes the modal", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockResolvedValue(undefined as never);
    const store = useComponentsStore(pinia);
    expect(store.byId(1)).toBeDefined();

    wrapper.findComponent({ name: modal }).vm.$emit("delete", 1);
    await flushPromises();

    expect(ApiUtils.delete).toHaveBeenCalledWith(expect.stringMatching(/\/1$/));
    expect(store.byId(1)).toBeUndefined();
    expect(toast.showSuccess).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith({ name: "component-overview" });
    expect(wrapper.find(`[data-modal="${modal}"]`).attributes("data-open")).toBe("false");
    wrapper.unmount();
  });

  it("stays on the page without a success toast when the delete fails", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockRejectedValue(new Error("boom"));
    const store = useComponentsStore(pinia);

    wrapper.findComponent({ name: modal }).vm.$emit("delete", 1);
    await flushPromises();

    expect(replace).not.toHaveBeenCalled();
    expect(toast.showSuccess).not.toHaveBeenCalled();
    expect(store.byId(1)).toBeDefined();
    expect(wrapper.find(`[data-modal="${modal}"]`).attributes("data-open")).toBe("true");
    wrapper.unmount();
  });

  it("does not keep a failed delete's component alive for the modal once it is gone", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockRejectedValue(new Error("boom"));
    wrapper.findComponent({ name: modal }).vm.$emit("delete", 1);
    await flushPromises();

    const store = useComponentsStore(pinia);
    store.details = {};
    store.items = [];
    await flushPromises();

    expect(wrapper.find(`[data-modal="${modal}"]`).exists()).toBe(false);
    wrapper.unmount();
  });
});

describe("SubstrateDetails delete", () => {
  const modal = "SubstrateEditingModal";
  const open = async () => {
    vi.mocked(ApiUtils.get).mockResolvedValue(apiSubstrateDetail({ substrate_id: 5 }) as never);
    const mounted = await mountDetails(SubstrateDetails, modal, { id: "5" });
    mounted.vm.showEditModal = true;
    await flushPromises();
    return mounted;
  };

  it("removes the substrate, reports success, leaves for the overview and closes the modal", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockResolvedValue(undefined as never);
    const store = useSubstratesStore(pinia);
    expect(store.detailOf(5)).toBeDefined();

    wrapper.findComponent({ name: modal }).vm.$emit("delete", 5);
    await flushPromises();

    expect(ApiUtils.delete).toHaveBeenCalledWith(expect.stringMatching(/\/5$/));
    expect(store.detailOf(5)).toBeUndefined();
    expect(toast.showSuccess).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith({ name: "substrate-overview" });
    expect(wrapper.find(`[data-modal="${modal}"]`).attributes("data-open")).toBe("false");
    wrapper.unmount();
  });

  it("stays on the page without a success toast when the delete fails", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = useSubstratesStore(pinia);

    wrapper.findComponent({ name: modal }).vm.$emit("delete", 5);
    await flushPromises();

    expect(replace).not.toHaveBeenCalled();
    expect(toast.showSuccess).not.toHaveBeenCalled();
    expect(store.detailOf(5)).toBeDefined();
    expect(wrapper.find(`[data-modal="${modal}"]`).attributes("data-open")).toBe("true");
    wrapper.unmount();
  });

  it("does not keep a failed delete's substrate alive for the modal once it is gone", async () => {
    const { wrapper, pinia } = await open();
    vi.mocked(ApiUtils.delete).mockRejectedValue(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    wrapper.findComponent({ name: modal }).vm.$emit("delete", 5);
    await flushPromises();

    useSubstratesStore(pinia).details = {};
    await flushPromises();

    expect(wrapper.find(`[data-modal="${modal}"]`).exists()).toBe(false);
    wrapper.unmount();
  });
});
