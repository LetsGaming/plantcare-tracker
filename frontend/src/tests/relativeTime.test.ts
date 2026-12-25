import { describe, it, expect } from "vitest";
import { relativePhrase } from "@/features/admin/utils/relativeTime";

describe("relativePhrase", () => {
  const now = Date.parse("2026-10-08T12:00:00Z");

  it("is null under ten seconds", () => {
    expect(relativePhrase("2026-10-08T11:59:55Z", "de", now)).toBeNull();
    expect(relativePhrase("2026-10-08T12:00:00Z", "en", now)).toBeNull();
  });

  it("is a phrase from ten seconds on", () => {
    expect(relativePhrase("2026-10-08T11:59:30Z", "en", now)).toBe("30 seconds ago");
    expect(relativePhrase("2026-10-08T11:00:00Z", "de", now)).toBe("vor 1 Stunde");
  });
});
