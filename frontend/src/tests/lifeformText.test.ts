import { describe, expect, it, vi } from "vitest";
import de from "@/features/plants/locales/de";
import { lifeformText } from "@/features/plants/utils/lifeform";

vi.mock("@/shared/services/general/LocalizationService", () => ({
  default: {
    t: (key: string, _vars?: unknown, fallback?: string) =>
      (de as Record<string, string>)[key] ?? fallback,
  },
}));

describe("lifeformText", () => {
  it("translates compound growth forms word by word", () => {
    expect(lifeformText("climbing epiphyte or lithophyte")).toBe(
      "Aufsitzerpflanze (kletternd) oder Felsenpflanze",
    );
  });

  it("keeps the Kew term when one word is unknown", () => {
    expect(lifeformText("pseudobulbous bamboo")).toBe("pseudobulbous bamboo");
  });
});
