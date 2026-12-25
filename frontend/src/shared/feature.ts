import type { RouteRecordRaw } from "vue-router";
import type { NavDestination } from "@/shared/theme/icons";

export interface NavEntry {
  tab: NavDestination;
  label: string;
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
