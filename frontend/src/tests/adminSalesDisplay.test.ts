/**
 * Source health re-check results, shared status helpers and sale price formatting.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { apiSale, resetStore } from "./helpers";

vi.mock("@/shared/services/general/StorageService", async () =>
  (await import("./helpers")).storageModule(),
);
vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  isApiError: () => false,
  configureAuth: vi.fn(),
}));
vi.mock("@/shared/utils/apiUtils", () => ({ default: api }));

import { describeOutcome } from "@/features/admin/stores/adminHealth";
import SaleMapper from "@/features/sales/mapping/SaleMapping";
import {
  countByStatus,
  failureCause,
  statusRank,
  statusTone,
} from "@/features/admin/utils/sourceStatus";
import { discountPercent, formatDiscount, formatPrice } from "@/features/sales/utils/formatPrice";
// Loaded while collecting so the first test does not pay for importing @ionic/vue.
import "@/shared/stores/pinia";

beforeEach(() => {
  resetStore();
  vi.clearAllMocks();
});

describe("recheck results", () => {
  it("describes outcomes from the status before and after", () => {
    expect(describeOutcome("failing", "failing")).toBe("still_failing");
    expect(describeOutcome("ok", "failing")).toBe("now_failing");
    expect(describeOutcome("degraded", "ok")).toBe("recovered");
    expect(describeOutcome("ok", "ok")).toBe("ok");
    expect(describeOutcome("ok", "degraded")).toBe("degraded");
  });
});

describe("source status helpers", () => {
  it("maps one tone per status and ranks failing first", () => {
    expect(statusTone("failing")).toBe("danger");
    expect(statusTone("degraded")).toBe("warning");
    expect(statusTone("ok")).toBe("success");
    expect(statusRank("failing")).toBeLessThan(statusRank("degraded"));
    expect(statusRank("degraded")).toBeLessThan(statusRank("ok"));
  });

  it("counts sources by status", () => {
    expect(countByStatus([{ status: "ok" }, { status: "ok" }, { status: "failing" }])).toEqual({
      ok: 2,
      degraded: 0,
      failing: 1,
      unknown: 0,
    });
  });

  it("guesses a friendly cause from the raw error", () => {
    expect(failureCause("HTTP 403 Forbidden")).toBe("blocked");
    expect(failureCause("request timed out")).toBe("timeout");
    expect(failureCause("No strategy produced usable data")).toBe("layout");
    expect(failureCause(undefined)).toBe("layout");
  });
});

describe("sale prices", () => {
  it("formats currency with the locale so whole and fractional prices match", () => {
    expect(formatPrice(31, "de")).toBe("31,00 €");
    expect(formatPrice(15.2, "de")).toBe("15,20 €");
    expect(formatPrice(15.2, "en")).toBe("€15.20");
  });

  it("derives a whole-number discount only when the old price is higher", () => {
    expect(discountPercent(15.2, 26.7)).toBe(43);
    expect(discountPercent(10, 10)).toBe(0);
    expect(discountPercent(10, 0)).toBe(0);
    expect(formatDiscount(15.2, 26.7, "en")).toBe("-43%");
    expect(formatDiscount(10, 10, "en")).toBe("");
  });

  it("treats generated letter tiles as no photo", () => {
    const sale = (url: string | null) => SaleMapper.mapSale(apiSale({ sale_image_url: url }));
    expect(sale("data:image/svg+xml;base64,AAA").imageUrl).toBeUndefined();
    expect(sale("https://cdn.example.com/a.webp").imageUrl).toBe("https://cdn.example.com/a.webp");
    expect(sale(null).imageUrl).toBeUndefined();
  });

  it("asks for a shop photo over https, the only remote scheme the security policy allows", () => {
    const sale = SaleMapper.mapSale(apiSale({ sale_image_url: "http://cdn.example.com/a.webp" }));
    expect(sale.imageUrl).toBe("https://cdn.example.com/a.webp");
  });

  it("keeps the address of a photo the own server cached, also over plain HTTP", () => {
    const url = "http://192.168.0.5:8088/uploads/sales/abc.webp";
    const sale = SaleMapper.mapSale(apiSale({ sale_image_url: url }));
    expect(sale.imageUrl).toBe(url);
  });
});
