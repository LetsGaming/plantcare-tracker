import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import PlantTag from "@/features/plants/components/PlantTag.vue";
import DetailHero from "@/shared/components/ui/DetailHero.vue";
import DetailStates from "@/shared/components/details/DetailStates.vue";
import VisibilityChip from "@/shared/components/ui/VisibilityChip.vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";

const IonButtonStub = defineComponent({
  render() {
    return h("button", this.$slots.default?.());
  },
});

describe("detail header tags", () => {
  it("draws no punched hole on the plant tag", () => {
    const wrapper = mount(PlantTag, {
      props: { name: "Monty", species: "Monstera deliciosa" },
      global: { stubs: { IonIcon: true } },
    });
    expect(wrapper.find(".hole").exists()).toBe(false);
    expect(wrapper.find("h1").text()).toBe("Monty");
  });

  it("draws no punched hole on the detail hero and renders its meta slot", () => {
    const wrapper = mount(DetailHero, {
      props: { title: "Coco coir", kind: "component" },
      slots: { default: "<span>Fineness: fine</span>" },
      global: { stubs: { IonIcon: true, ProgressiveImage: true } },
    });
    expect(wrapper.find(".hole").exists()).toBe(false);
    expect(wrapper.find(".meta").text()).toBe("Fineness: fine");
  });
});

describe("StateBlock compact", () => {
  const mountBlock = (compact: boolean) =>
    mount(StateBlock, {
      props: { kind: "empty", title: "No photos yet", actionLabel: "Upload a photo", compact },
      global: { stubs: { IonButton: IonButtonStub, PlantPlaceholder: true } },
    });

  it("shows the illustration and a heading by default", () => {
    const wrapper = mountBlock(false);
    expect(wrapper.find(".art").exists()).toBe(true);
    expect(wrapper.find("h2.title").text()).toBe("No photos yet");
    expect(wrapper.classes()).not.toContain("state-compact");
  });

  it("drops the illustration and the heading level when compact, and keeps the action", async () => {
    const wrapper = mountBlock(true);
    expect(wrapper.find(".art").exists()).toBe(false);
    expect(wrapper.find("p.title").text()).toBe("No photos yet");
    expect(wrapper.classes()).toContain("state-compact");
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("action")).toHaveLength(1);
  });
});

describe("VisibilityChip", () => {
  it("marks public and private with their own class", () => {
    const chip = (isPublic: boolean) =>
      mount(VisibilityChip, { props: { isPublic }, global: { stubs: { IonIcon: true } } });
    expect(chip(true).classes()).toEqual(["chip", "chip-public"]);
    expect(chip(false).classes()).toEqual(["chip", "chip-private"]);
  });
});

describe("DetailStates", () => {
  const states = (phase: "loading" | "not-found" | "error") =>
    mount(DetailStates, {
      props: { phase, kind: "substrate" as const, loadingTitle: "Loading" },
    });

  it.each([
    ["loading", "loading"],
    ["not-found", "not-found"],
    ["error", "error"],
  ] as const)("shows the %s state", (phase, kind) => {
    expect(states(phase).findComponent(StateBlock).props("kind")).toBe(kind);
  });

  it("asks to go back when not found and to retry after an error", () => {
    const missing = states("not-found");
    missing.findComponent(StateBlock).vm.$emit("action");
    expect(missing.emitted("back")).toHaveLength(1);
    const failed = states("error");
    failed.findComponent(StateBlock).vm.$emit("action");
    expect(failed.emitted("retry")).toHaveLength(1);
  });
});
