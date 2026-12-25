import { describe, expect, it } from "vitest";
import { stripUrlQuery } from "@/features/plants/utils/stripUrlQuery";

describe("stripUrlQuery", () => {
  it("drops the query and fragment", () => {
    expect(stripUrlQuery("https://h.test/uploads/plant/a.webp?exp=1&v=2&sig=ab")).toBe(
      "https://h.test/uploads/plant/a.webp",
    );
    expect(stripUrlQuery("/uploads/plant/a.webp?exp=1#x")).toBe("/uploads/plant/a.webp");
  });

  it("keeps a url without a query and tolerates missing values", () => {
    expect(stripUrlQuery("/uploads/plant/a.webp")).toBe("/uploads/plant/a.webp");
    expect(stripUrlQuery(undefined)).toBeUndefined();
    expect(stripUrlQuery(null)).toBeUndefined();
    expect(stripUrlQuery("")).toBeUndefined();
  });
});
