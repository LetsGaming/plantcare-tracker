import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  nav: { tab: "sales", label: "tabs.sales" },
  routes: [
    { path: "/sales", redirect: "/tabs/sales" },
    { path: "/sales/details/:id", redirect: (to) => `/tabs/sales/details/${to.params.id}` },
  ],
  tabRoutes: [
    {
      path: "sales",
      name: "sales",
      component: () => import("@/features/sales/views/SalesOverview.vue"),
      meta: titled("sales.title"),
    },
    {
      name: "sales-details",
      path: "sales/details/:id",
      meta: titled("sales.details.title"),
      props: true,
      component: () => import("@/features/sales/views/SalesDetails.vue"),
    },
  ],
};

export default manifest;
