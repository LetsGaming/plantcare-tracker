/** The menu calendar only shows inside the reminders dialog, so app start does not load it. */

import { describe, expect, it } from "vitest";
import SideMenu from "@/components/SideMenu.vue";

describe("side menu", () => {
  it("loads the reminder calendar on first use", () => {
    const components = (SideMenu as unknown as { components: Record<string, object> }).components;
    expect(components.MenuCalendar).toHaveProperty("__asyncLoader");
  });
});
