import { describe, it, expect, vi } from "vitest";
import { shallowMount } from "@vue/test-utils";

vi.mock("@/features/account/stores/session", () => ({
  useSessionStore: () => ({ isGuest: false, userId: 1, role: "user" }),
}));

vi.mock("@/shared/services/general/ToastService", () => ({
  default: {
    showError: vi.fn(),
    showSuccess: vi.fn(),
    showWarning: vi.fn(),
    showToastWithAction: vi.fn(),
  },
}));

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import ItemsOverview, { type OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import OverviewCard from "@/shared/components/overview/OverviewCard.vue";

const mountOverview = (items: OverviewItem[]) =>
  shallowMount(ItemsOverview, {
    props: { items, onItemClick: vi.fn(), onRefreshItems: vi.fn(async () => {}) },
    global: { renderStubDefaultSlot: true, stubs: { OverviewCountRow: false } },
  });

const mountCard = (item: OverviewItem) => shallowMount(OverviewCard, { props: { item } });

describe("ItemsOverview repeated text", () => {
  it("omits the new count when every visible item is new", () => {
    const wrapper = mountOverview([
      { id: 1, name: "A", isNew: true },
      { id: 2, name: "B", isNew: true },
    ]);
    expect(wrapper.find(".count-new").exists()).toBe(false);
  });

  it("keeps the new count when only some items are new", () => {
    const wrapper = mountOverview([
      { id: 1, name: "A", isNew: true },
      { id: 2, name: "B", isNew: false },
    ]);
    expect(wrapper.find(".count-new").exists()).toBe(true);
  });

  it("hides the status line of a never-watered plant but keeps the chip", () => {
    const wrapper = mountCard({
      id: 1,
      name: "A",
      statusLine: "Never watered",
      statusTone: "new",
      statusLabel: "Never watered",
    });
    expect(wrapper.find(".status-line").exists()).toBe(false);
    expect(wrapper.find(".status-chip").exists()).toBe(true);
  });

  it("shows the status line for a due plant", () => {
    const wrapper = mountCard({
      id: 1,
      name: "A",
      statusLine: "Due",
      statusTone: "due",
      statusLabel: "Due",
    });
    expect(wrapper.find(".status-line").exists()).toBe(true);
  });
});
