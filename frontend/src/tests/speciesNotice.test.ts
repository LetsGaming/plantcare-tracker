/** The species field tells the user that species names are shared and get corrected. */

import { describe, expect, it } from "vitest";
import de from "@/features/plants/locales/de";
import en from "@/features/plants/locales/en";
import { plantFields } from "@/features/plants/utils/plantFields";

const hintKey = (): string =>
  (plantFields(false).find((field) => field.modelKey === "species") as InputField).hint ?? "";

describe("species notice", () => {
  it("is a field hint of the add and edit plant forms in both languages", () => {
    expect(hintKey()).toBe("plant.field.species_hint");
    expect((en as Record<string, string>)[hintKey()]).toBeTruthy();
    expect((de as Record<string, string>)[hintKey()]).toBeTruthy();
  });
});
