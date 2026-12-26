/** The component picker with a large catalogue: only a window of rows is mounted. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: {
    t: (key: string, vars?: Record<string, string | number>) =>
      vars ? `${key} ${Object.values(vars).join(",")}` : key,
    getLocale: () => "en",
  },
}));

import { SEARCH_DEBOUNCE_MS } from "@/shared/components/SearchBar.vue";
import { WINDOW_STEP } from "@/shared/components/overview/overviewList";
import { IonInfiniteScrollStub, mountPicker, rowNames } from "./helpers/componentPicker";

afterEach(() => {
  vi.useRealTimers();
});

describe("a catalogue of 2000 components", () => {
  type Picker = ReturnType<typeof mountPicker>["wrapper"];

  const scroll = async (wrapper: Picker) => {
    const complete = vi.fn();
    wrapper.findComponent(IonInfiniteScrollStub).vm.$emit("ionInfinite", { target: { complete } });
    await nextTick();
    return complete;
  };
  const checkboxOf = (wrapper: Picker, name: string) =>
    wrapper
      .findAll(".part-pick")
      .find((row) => row.text() === name)!
      .find('input[type="checkbox"]');
  const search = async (wrapper: Picker, query: string) => {
    await wrapper.find(".search-field").setValue(query);
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
  };

  it("mounts one window of rows and grows it on scroll", async () => {
    const { wrapper } = mountPicker({ count: 2000, selected: [], parts: {} });
    expect(wrapper.findAll(".part-row")).toHaveLength(WINDOW_STEP);
    const complete = await scroll(wrapper);
    expect(wrapper.findAll(".part-row")).toHaveLength(2 * WINDOW_STEP);
    expect(complete).toHaveBeenCalled();
  });

  it("selects a component that search brings in from far down the catalogue", async () => {
    vi.useFakeTimers();
    const { wrapper, selectedIds } = mountPicker({ count: 2000, selected: [], parts: {} });
    await search(wrapper, "component 1987");
    await checkboxOf(wrapper, "Component 1987").trigger("change");
    expect(wrapper.emitted("toggle-component")![0]).toEqual([1987]);
    selectedIds.push(1987);
    await search(wrapper, "");
    expect(wrapper.findAll(".part-row")).toHaveLength(WINDOW_STEP);
    expect(wrapper.findAll(".selected-chip").map((chip) => chip.text())).toEqual([
      "Component 1987",
    ]);
  });

  it("selects a component reached by scrolling", async () => {
    const { wrapper } = mountPicker({ count: 2000, selected: [], parts: {} });
    await scroll(wrapper);
    await checkboxOf(wrapper, "Component 75").trigger("change");
    expect(wrapper.emitted("toggle-component")![0]).toEqual([75]);
  });

  it("starts again from one window after a search", async () => {
    vi.useFakeTimers();
    const { wrapper } = mountPicker({ count: 2000, selected: [], parts: {} });
    await scroll(wrapper);
    await search(wrapper, "component");
    expect(wrapper.findAll(".part-row")).toHaveLength(WINDOW_STEP);
  });

  it("shows the selected rows when a save attempt has an error outside the window", async () => {
    const { wrapper } = mountPicker({ count: 2000, selected: [1500], parts: {} });
    await wrapper.setProps({ showErrors: true });
    expect(rowNames(wrapper)).toEqual(["Component 1500"]);
    expect(wrapper.findAll(".part-error")).toHaveLength(1);
  });

  it("stays on the whole list when the errors are already visible", async () => {
    const { wrapper } = mountPicker({ count: 2000, selected: [2], parts: {} });
    await wrapper.setProps({ showErrors: true });
    expect(wrapper.findAll(".part-row")).toHaveLength(WINDOW_STEP);
  });
});
