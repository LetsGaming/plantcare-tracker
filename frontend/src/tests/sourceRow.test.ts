import { describe, it, expect, vi } from "vitest";
import { shallowMount } from "@vue/test-utils";

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: { t: (key: string) => key, getLocale: () => "en" },
}));

import SourceRow from "@/features/admin/components/SourceRow.vue";

const source = (status: SourceStatus): SourceHealth =>
  ({
    key: "k",
    kind: "sales",
    seller: "Shop",
    status,
    strategy: null,
    itemCount: null,
    consecutiveFailures: 0,
    checking: false,
    issues: [],
  }) as SourceHealth;

const mountRow = (status: SourceStatus, checkable = true) =>
  shallowMount(SourceRow, {
    props: { source: source(status), checkable },
    global: { renderStubDefaultSlot: true },
  });

describe("SourceRow re-check", () => {
  it("is offered only for degraded and failing sources", () => {
    expect(mountRow("ok").find(".check").exists()).toBe(false);
    expect(mountRow("unknown").find(".check").exists()).toBe(false);
    expect(mountRow("degraded").find(".check").exists()).toBe(true);
    expect(mountRow("failing").find(".check").exists()).toBe(true);
  });

  it("is never offered when the source is not checkable", () => {
    expect(mountRow("failing", false).find(".check").exists()).toBe(false);
    expect(mountRow("degraded", false).find(".check").exists()).toBe(false);
  });

  it("keeps the button, disabled, while a working source is being checked", () => {
    const wrapper = shallowMount(SourceRow, {
      props: { source: source("ok"), checkable: true, checking: true },
      global: { renderStubDefaultSlot: true },
    });
    expect(wrapper.find(".check").attributes("disabled")).toBeDefined();
  });

  it("emits recheck with the source", async () => {
    const wrapper = mountRow("failing");
    await wrapper.find(".check").trigger("click");
    expect(wrapper.emitted("recheck")?.[0]).toEqual([wrapper.props("source")]);
  });
});
