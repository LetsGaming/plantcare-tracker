import type { RouteRecordRaw } from "vue-router";
export interface NavEntry {
  /** Path segment under /tabs. */
  tab: string;
  label: string;
  /** Position in the tab bar and the side menu; lowest first. */
  order: number;
  /** Outline glyph when idle, filled glyph when the tab is selected. */
  icon: { idle: string; selected: string };
}

export interface FeatureManifest {
  /** Routes outside the tab shell. */
  routes?: RouteRecordRaw[];
  /** Children of /tabs. */
  tabRoutes?: RouteRecordRaw[];
  /** Destination in the tab bar and the side menu, at /tabs/<tab>. */
  nav?: NavEntry;
}

const authMeta = { requiresAuth: true };
export const adminMeta = { requiresAuth: true, requiresAdmin: true };
export const titled = (titleKey: string, base: Record<string, unknown> = authMeta) => ({
  ...base,
  titleKey,
});
