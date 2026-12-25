import { adminMeta, titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  tabRoutes: [
    {
      name: "admin-dashboard",
      path: "admin",
      meta: titled("admin.title", adminMeta),
      component: () => import("@/features/admin/views/AdminDashboard.vue"),
    },
    {
      name: "admin-scrapers",
      path: "admin/scrapers",
      meta: titled("admin.scrapers.title", adminMeta),
      component: () => import("@/features/admin/views/ScraperHealth.vue"),
    },
  ],
};

export default manifest;
