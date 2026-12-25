import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  nav: { tab: "plants", label: "tabs.plants" },
  tabRoutes: [
    {
      name: "plant-overview",
      path: "plants",
      meta: titled("plants.title"),
      component: () => import("@/features/plants/views/PlantOverview.vue"),
    },
    {
      name: "plant-details",
      path: "plants/details/:id/:public",
      meta: titled("page.plant_details"),
      props: true,
      component: () => import("@/features/plants/views/PlantDetails.vue"),
    },
  ],
};

export default manifest;
