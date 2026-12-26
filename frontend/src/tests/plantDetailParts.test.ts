/**
 * Tests for the small parts of the plant page: the assigned substrate, the load states and the gallery
 * tile, plus the source labels and link retry of the care guide.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { flushPromises, mount, shallowMount } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";

vi.mock("@/shared/services/general/ToastService", () => ({
  default: { showSuccess: vi.fn(), showError: vi.fn(), showToastWithAction: vi.fn() },
}));
vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import PlantSubstrate from "@/features/plants/components/PlantSubstrate.vue";
import PlantStates from "@/features/plants/components/PlantStates.vue";
import GalleryTile from "@/features/plants/components/GalleryTile.vue";
import { careLink } from "./careFixtures";
import CareLinks from "@/features/plants/components/CareLinks.vue";
import { useSubstratesStore } from "@/features/substrates/stores/substrates";
import { sourceLabel } from "@/features/plants/utils/careText";

const mountSubstrate = async (substrateId: number | undefined, load: () => Promise<unknown>) => {
  const pinia = createTestingPinia({ createSpy: vi.fn });
  vi.mocked(useSubstratesStore(pinia).getSubstrate).mockImplementation(load as never);
  const wrapper = shallowMount(PlantSubstrate, {
    props: { substrateId },
    global: { plugins: [pinia] },
  });
  await flushPromises();
  return wrapper;
};

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));

describe("PlantSubstrate", () => {
  it("shows the assigned substrate and drops it when the plant loses it", async () => {
    const wrapper = await mountSubstrate(3, async () => ({ id: 3 }));
    expect(wrapper.findComponent({ name: "SubstrateContainer" }).exists()).toBe(true);
    await wrapper.setProps({ substrateId: undefined });
    await flushPromises();
    expect(wrapper.find(".no-substrate").text()).toBe("plantdetail.no_substrate");
  });

  it("stays quiet when the substrate cannot be loaded", async () => {
    const wrapper = await mountSubstrate(3, () => Promise.reject(new Error("down")));
    expect(wrapper.findComponent({ name: "SubstrateContainer" }).exists()).toBe(false);
    expect(wrapper.find(".no-substrate").exists()).toBe(false);
  });
});

describe("PlantStates", () => {
  it.each([
    ["loading", "loading", undefined],
    ["error", "error", "retry"],
    ["not-found", "not-found", "back"],
  ])("renders the %s state with its action", async (phase, kind, event) => {
    const wrapper = shallowMount(PlantStates, { props: { phase: phase as never } });
    const block = wrapper.findComponent({ name: "StateBlock" });
    expect(block.props("kind")).toBe(kind);
    if (!event) return;
    block.vm.$emit("action");
    expect(wrapper.emitted(event)).toHaveLength(1);
  });
});

describe("GalleryTile", () => {
  it("opens its photo and shows the caption", async () => {
    const wrapper = shallowMount(GalleryTile, {
      props: { image: {} as ImageView, caption: "May" },
    });
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("open")).toHaveLength(1);
    expect(wrapper.text()).toContain("May");
  });
});

describe("care links", () => {
  it.each(["idle", "error"] as const)("asks to load again when %s", async (status) => {
    const wrapper = mount(CareLinks, {
      props: { links: [], status },
      global: {
        stubs: { IonButton: { template: "<button><slot /></button>" }, IonIcon: true },
      },
    });
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("load")).toHaveLength(1);
  });

  it("labels a source by site and page, and shows an unreadable one as it is", () => {
    expect(sourceLabel("https://www.example.org/")).toBe("example.org");
    expect(sourceLabel("not a url")).toBe("not a url");
  });
});

describe("care link matches", () => {
  const mountLinks = (links: ReturnType<typeof careLink>[]) =>
    mount(CareLinks, {
      props: { links, status: "ready" as const },
      global: { stubs: { IonButton: true, IonSpinner: true, IonIcon: true } },
    });

  it("lists exact hits first and heads the related ones as not the exact plant", () => {
    const wrapper = mountLinks([
      careLink({ url: "https://a.example/1", title: "Cousin", match: "related" }),
      careLink({ url: "https://a.example/2", title: "Mine", match: "exact" }),
    ]);
    const html = wrapper.html();
    expect(html.indexOf("Mine")).toBeLessThan(html.indexOf("care.links.related"));
    expect(html.indexOf("care.links.related")).toBeLessThan(html.indexOf("Cousin"));
  });

  it("treats a link without a match as exact", () => {
    const wrapper = mountLinks([careLink()]);
    expect(wrapper.findAll(".link")).toHaveLength(1);
    expect(wrapper.text()).not.toContain("care.links.related");
  });

  it("heads related links also when there is no exact hit", () => {
    const wrapper = mountLinks([careLink({ match: "related" })]);
    expect(wrapper.find("h4").text()).toBe("care.links.related");
    expect(wrapper.findAll(".link")).toHaveLength(1);
  });
});
