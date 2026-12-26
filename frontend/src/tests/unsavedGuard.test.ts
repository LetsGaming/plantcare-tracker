/** The guard shared by the form dialogs: closing with unsaved input asks first. */

import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";

vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import { unsavedGuard } from "@/shared/components/modal/unsavedGuard";

interface GuardVm {
  value: string;
  showDiscard: boolean;
  captureBaseline(): void;
  requestClose(): void;
  canDismissModal(): Promise<boolean>;
  discard(): void;
}

const Form = defineComponent({
  mixins: [unsavedGuard],
  emits: ["close"],
  data: () => ({ value: "" }),
  methods: {
    currentSnapshot(): string {
      return this.value;
    },
  },
  render: () => h("div"),
});

const open = (props: Record<string, unknown> = {}) => {
  const wrapper = mount(Form, { props: { isOpen: true, ...props } });
  const vm = wrapper.vm as unknown as GuardVm;
  vm.captureBaseline();
  return { wrapper, vm };
};

describe("unsaved changes guard", () => {
  it("closes an untouched form at once", async () => {
    const { wrapper, vm } = open();
    await expect(vm.canDismissModal()).resolves.toBe(true);
    vm.requestClose();
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("asks before a changed form is closed and closes it after discarding", async () => {
    const { wrapper, vm } = open();
    vm.value = "typed";
    await expect(vm.canDismissModal()).resolves.toBe(false);
    expect(vm.showDiscard).toBe(true);
    expect(wrapper.emitted("close")).toBeUndefined();

    vm.discard();
    expect(vm.showDiscard).toBe(false);
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("stays open while saving, and lets the parent close it", async () => {
    const { wrapper, vm } = open({ isLoading: true });
    vm.requestClose();
    await expect(vm.canDismissModal()).resolves.toBe(false);
    expect(wrapper.emitted("close")).toBeUndefined();

    await wrapper.setProps({ isOpen: false });
    await expect(vm.canDismissModal()).resolves.toBe(true);
  });

  it("can be switched off", async () => {
    const { vm } = open({ guardUnsaved: false });
    vm.value = "typed";
    await expect(vm.canDismissModal()).resolves.toBe(true);
  });
});
