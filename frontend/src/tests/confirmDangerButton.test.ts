import { describe, it, expect, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";

vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import ConfirmDialog from "@/shared/components/modal/ConfirmDialog.vue";

const passthrough = (tag = "div") =>
  defineComponent({
    render() {
      return h(tag, this.$slots.default?.());
    },
  });

const IonInputStub = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue", "ionBlur"],
  render() {
    return h("input", {
      value: this.modelValue,
      onInput: (e: Event) => this.$emit("update:modelValue", (e.target as HTMLInputElement).value),
    });
  },
});

const IonButtonStub = defineComponent({
  props: { disabled: Boolean, color: { type: String, default: "" } },
  render() {
    return h(
      "button",
      { disabled: this.disabled, "data-color": this.color },
      this.$slots.default?.(),
    );
  },
});

const stubs = {
  IonModal: passthrough(),
  IonInput: IonInputStub,
  IonButton: IonButtonStub,
  IonSpinner: passthrough("i"),
};

const mountDanger = () =>
  mount(ConfirmDialog, {
    props: {
      isOpen: true,
      title: "Delete account?",
      confirmLabel: "Delete account",
      danger: true,
      requireText: "grower",
    },
    global: { stubs },
  });

const confirmButton = (wrapper: ReturnType<typeof mountDanger>) =>
  wrapper.findAll("button").find((button) => button.text() === "Delete account")!;

describe("disabled danger confirm button", () => {
  it("is disabled while the field is empty or does not match", async () => {
    const wrapper = mountDanger();
    expect(confirmButton(wrapper).attributes("disabled")).toBeDefined();
    await wrapper.find("input").setValue("grow");
    expect(confirmButton(wrapper).attributes("disabled")).toBeDefined();
  });

  it("is enabled and stays the danger color once the text matches", async () => {
    const wrapper = mountDanger();
    await wrapper.find("input").setValue("Grower");
    const button = confirmButton(wrapper);
    expect(button.attributes("disabled")).toBeUndefined();
    expect(button.attributes("data-color")).toBe("danger");
  });
});
