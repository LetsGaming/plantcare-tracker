import { describe, expect, it } from "vitest";
import {
  addCircleOutline,
  chevronBackOutline,
  chevronDownOutline,
  chevronForwardOutline,
  bug,
  bugOutline,
  calendarOutline,
  cameraOutline,
  closeOutline,
  cloudDoneOutline,
  cloudOfflineOutline,
  createOutline,
  filterOutline,
  leaf,
  leafOutline,
  lockClosedOutline,
  logOutOutline,
  optionsOutline,
  peopleOutline,
  personOutline,
  pricetag,
  pricetagOutline,
  pulseOutline,
  removeCircleOutline,
  scanOutline,
  settingsOutline,
  checkmarkCircleOutline,
  swapVerticalOutline,
  trendingDownOutline,
  waterOutline,
} from "ionicons/icons";
import { icons } from "@/shared/theme/icons";
import { debugEntry, tabDestinations } from "@/router/navigation";

describe("icon family", () => {
  it("uses outline glyphs for every semantic action", () => {
    expect(icons).toEqual({
      add: addCircleOutline,
      calendar: calendarOutline,
      camera: cameraOutline,
      plant: leafOutline,
      chevronBack: chevronBackOutline,
      chevronDown: chevronDownOutline,
      chevronForward: chevronForwardOutline,
      close: closeOutline,
      edit: createOutline,
      filter: filterOutline,
      cloudDone: cloudDoneOutline,
      cloudOffline: cloudOfflineOutline,
      water: waterOutline,
      lock: lockClosedOutline,
      logout: logOutOutline,
      profile: personOutline,
      settings: settingsOutline,
      sort: swapVerticalOutline,
      pulse: pulseOutline,
      segmentPublic: peopleOutline,
      segmentPrivate: personOutline,
      discount: trendingDownOutline,
      statusOk: checkmarkCircleOutline,
      tune: optionsOutline,
      zoomIn: addCircleOutline,
      zoomOut: removeCircleOutline,
      zoomReset: scanOutline,
    });
  });

  const navIcon = (tab: string) => tabDestinations().find((entry) => entry.tab === tab)!.icon;

  it("lists the destinations in their declared order", () => {
    const known = ["plants", "substrates", "components", "sales"];
    const tabs = tabDestinations().map((entry) => entry.tab);
    expect(tabs.filter((tab) => known.includes(tab))).toEqual(known);
  });

  it("pairs each navigation destination with an outline idle and filled selected glyph", () => {
    expect(navIcon("plants")).toEqual({ idle: leafOutline, selected: leaf });
    expect(navIcon("sales")).toEqual({ idle: pricetagOutline, selected: pricetag });
    expect(debugEntry.icon).toEqual({ idle: bugOutline, selected: bug });
  });

  it("draws substrates and components as authored glyphs in the ionicons format", () => {
    for (const tab of ["substrates", "components"]) {
      const { idle, selected } = navIcon(tab);
      for (const icon of [idle, selected]) {
        expect(icon.startsWith("data:image/svg+xml;utf8,<svg")).toBe(true);
        expect(icon).toContain("viewBox='0 0 512 512' class='ionicon'");
      }
      expect(idle).toContain("ionicon-stroke-width");
      expect(selected).not.toContain("ionicon-stroke-width");
      expect(idle).not.toBe(selected);
    }
  });
});
