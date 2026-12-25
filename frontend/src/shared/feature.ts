import type { RouteRecordRaw } from "vue-router";
export interface NavEntry {
  tab: string;
  label: string;
  order: number;
  icon: { idle: string; selected: string };
}

export interface FeatureManifest {
  routes?: RouteRecordRaw[];
  tabRoutes?: RouteRecordRaw[];
  nav?: NavEntry;
}

const authMeta = { requiresAuth: true };
export const adminMeta = { requiresAuth: true, requiresAdmin: true };
export const titled = (titleKey: string, base: Record<string, unknown> = authMeta) => ({
  ...base,
  titleKey,
});
