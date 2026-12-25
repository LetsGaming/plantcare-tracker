/** The price history chart with no, one and unordered price points. */

import type { ChartData } from "chart.js";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";

vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import PriceHistoryChart from "@/features/sales/components/PriceHistoryChart.vue";

const LineChartStub = defineComponent({
  name: "LineChart",
  props: { data: { type: Object, required: true }, options: { type: Object, default: () => ({}) } },
  render() {
    return h("canvas");
  },
});

const point = (observedAt: number, price: number): SalePricePoint => ({ observedAt, price });

const mountChart = (props: Record<string, unknown>) =>
  mount(PriceHistoryChart, {
    props: { history: [], ...props },
    global: { stubs: { LineChart: LineChartStub } },
  });

const chart = (wrapper: ReturnType<typeof mount>) => wrapper.findComponent(LineChartStub);

describe("PriceHistoryChart edge cases", () => {
  it("renders no points, no table rows and an empty summary for an empty history", () => {
    const wrapper = mountChart({ history: [] });

    expect((chart(wrapper).props("data") as ChartData<"line">).datasets[0].data).toEqual([]);
    expect((chart(wrapper).props("data") as ChartData<"line">).labels).toEqual([]);
    expect(chart(wrapper).attributes("aria-label")).toBe("");
    expect(wrapper.findAll("tbody tr")).toHaveLength(0);
  });

  it("draws one point with a summary and one table row for a single price", () => {
    const wrapper = mountChart({ history: [point(1741150800000, 14.99)] });

    const data = chart(wrapper).props("data") as ChartData<"line">;
    expect(data.datasets[0].data).toEqual([14.99]);
    expect(data.labels).toHaveLength(1);
    expect(chart(wrapper).attributes("aria-label")).not.toBe("");
    expect(wrapper.findAll("tbody tr")).toHaveLength(1);
    expect(wrapper.find("tbody td:last-child").text()).toContain("14.99");
  });

  it("emphasises only the last point of a single price", () => {
    const wrapper = mountChart({ history: [point(1741150800000, 14.99)] });
    const radius = (chart(wrapper).props("data") as ChartData<"line">).datasets[0]
      .pointRadius as (ctx: { dataIndex: number }) => number;

    expect(radius({ dataIndex: 0 })).toBe(5);
  });

  it("orders the points by time and adds a flat reference line when a reference price is given", () => {
    const wrapper = mountChart({
      history: [point(3000, 12), point(1000, 20), point(2000, 15)],
      referencePrice: 19.99,
    });

    const data = chart(wrapper).props("data") as ChartData<"line">;
    expect(data.datasets[0].data).toEqual([20, 15, 12]);
    expect(data.datasets).toHaveLength(2);
    expect(data.datasets[1].data).toEqual([19.99, 19.99, 19.99]);
  });

  it("adds no reference line without a reference price", () => {
    const wrapper = mountChart({ history: [point(1000, 20), point(2000, 15)] });

    expect((chart(wrapper).props("data") as ChartData<"line">).datasets).toHaveLength(1);
  });
});
