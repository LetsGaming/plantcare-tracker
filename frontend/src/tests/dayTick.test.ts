import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount, shallowMount } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";

vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import { dayTick, msUntilNextMidnight } from "@/shared/utils/dayTick";
import Calendar from "@/features/watering/components/Calendar.vue";
import WateringRecordModal from "@/features/watering/components/WateringRecordModal.vue";

const Probe = defineComponent({
  mixins: [dayTick],
  render() {
    return h("span", this.todayKey);
  },
});

const setVisibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("dayTick mixin", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 1, 23, 59, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    setVisibility("visible");
  });

  it("measures the time until just after local midnight", () => {
    expect(msUntilNextMidnight()).toBe(61_000);
  });

  it("moves todayKey and bumps dayTick when midnight passes", async () => {
    const wrapper = mount(Probe);
    expect(wrapper.text()).toBe("2026-05-01");
    await vi.advanceTimersByTimeAsync(61_000);
    expect(wrapper.text()).toBe("2026-05-02");
    expect((wrapper.vm as unknown as { dayTick: number }).dayTick).toBe(1);
    wrapper.unmount();
  });

  it("schedules the next midnight after firing", async () => {
    const wrapper = mount(Probe);
    await vi.advanceTimersByTimeAsync(61_000);
    await vi.advanceTimersByTimeAsync(24 * 3600 * 1000);
    expect(wrapper.text()).toBe("2026-05-03");
    wrapper.unmount();
  });

  it("refreshes when the tab becomes visible and ignores hidden", async () => {
    const wrapper = mount(Probe);
    vi.setSystemTime(new Date(2026, 4, 3, 8, 0, 0));
    setVisibility("hidden");
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toBe("2026-05-01");
    setVisibility("visible");
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toBe("2026-05-03");
    wrapper.unmount();
  });

  it("clears the timer and the listener on unmount", async () => {
    const wrapper = mount(Probe);
    const vm = wrapper.vm as unknown as { dayTick: number };
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(120_000);
    setVisibility("visible");
    expect(vm.dayTick).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("refreshes todayKey in the calendar", async () => {
    const wrapper = shallowMount(Calendar, {
      props: { markerMode: "watering", dates: [] },
      global: { plugins: [createTestingPinia({ createSpy: vi.fn })] },
    });
    const vm = wrapper.vm as unknown as { todayKey: string };
    expect(vm.todayKey).toBe("2026-05-01");
    await vi.advanceTimersByTimeAsync(61_000);
    expect(vm.todayKey).toBe("2026-05-02");
    wrapper.unmount();
  });

  it("refreshes todayKey in the watering record modal", async () => {
    const wrapper = shallowMount(WateringRecordModal, {
      props: { isOpen: false, mode: "add", fertilizerOptions: [] },
      global: { plugins: [createTestingPinia({ createSpy: vi.fn })] },
    });
    const vm = wrapper.vm as unknown as { todayKey: string };
    expect(vm.todayKey).toBe("2026-05-01");
    await vi.advanceTimersByTimeAsync(61_000);
    expect(vm.todayKey).toBe("2026-05-02");
    wrapper.unmount();
  });
});
