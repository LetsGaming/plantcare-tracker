import { describe, expect, it, vi } from "vitest";
import { mount, RouterLinkStub } from "@vue/test-utils";

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: {
    t: (key: string, vars?: Record<string, unknown>) =>
      vars?.count === undefined ? key : `${key} ${vars.count}`,
    getLocale: () => "en",
  },
}));

import SubstrateContainer from "@/features/substrates/components/SubstrateContainer.vue";

const component = (id: number, name: string, parts: number) => ({
  id,
  name,
  parts,
  fineness: "medium",
});

const substrate = (count = 4) =>
  ({
    id: 9,
    name: "Aroid chunky mix",
    isPublic: false,
    components: [
      component(1, "Pine bark", 3),
      component(2, "Perlite", 2),
      component(3, "Coco coir", 1),
      component(4, "Worm castings", 0.5),
    ].slice(0, count),
  }) as unknown as SubstrateView;

const mountContainer = (props: Record<string, unknown>) =>
  mount(SubstrateContainer, {
    props,
    global: { stubs: { PieChart: true, SearchBar: true, RouterLink: RouterLinkStub } },
  });

describe("SubstrateContainer", () => {
  it("shows the whole list and no toggle by default", () => {
    const wrapper = mountContainer({ substrate: substrate() });
    expect(wrapper.find(".toggle").exists()).toBe(false);
    expect(wrapper.find(".summary").exists()).toBe(false);
    expect(wrapper.find("#composition-list").isVisible()).toBe(true);
    expect(wrapper.findAll(".component-row")).toHaveLength(4);
    expect(wrapper.find(".substrate-name").exists()).toBe(false);
  });

  it("folds the list behind a summary of the largest shares when collapsible", async () => {
    const wrapper = mountContainer({ substrate: substrate(), collapsible: true });
    const toggle = wrapper.find(".toggle");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(toggle.text()).toBe("subdetail.show_components 4");
    expect(wrapper.find(".summary").text()).toBe(
      "Pine bark 46%, Perlite 31%, subdetail.summary_more 2",
    );
    expect(wrapper.find("#composition-list").attributes("style")).toContain("display: none");

    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(toggle.text()).toBe("subdetail.hide_components");
    expect(wrapper.find(".summary").exists()).toBe(false);
    expect(wrapper.find("#composition-list").attributes("style") ?? "").not.toContain("none");
  });

  it("does not fold a list that is as short as its summary", () => {
    const wrapper = mountContainer({ substrate: substrate(2), collapsible: true });
    expect(wrapper.find(".toggle").exists()).toBe(false);
    expect(wrapper.findAll(".component-row")).toHaveLength(2);
  });

  it("names the substrate and links to it when asked", () => {
    const wrapper = mountContainer({ substrate: substrate(), showName: true });
    const link = wrapper.findComponent(RouterLinkStub);
    expect(link.text()).toBe("Aroid chunky mix");
    expect(link.props("to")).toEqual({
      name: "substrate-details",
      params: { id: 9, public: "0" },
    });
    expect(wrapper.find(".section-title").text()).toBe("plant.field.substrate");
  });

  it("keeps the chart in a wrapper of its own, so the phone rule can hide it", () => {
    const wrapper = mountContainer({ substrate: substrate() });
    expect(wrapper.find("div.composition-pie").exists()).toBe(true);
  });
});
