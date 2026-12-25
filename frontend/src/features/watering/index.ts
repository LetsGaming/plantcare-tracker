import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  routes: [{ path: "/water", redirect: "/tabs/plants/water" }],
  tabRoutes: [
    {
      name: "water-round",
      path: "plants/water",
      meta: titled("water.title"),
      component: () => import("@/features/watering/views/WaterRound.vue"),
    },
    { path: "water", redirect: "/tabs/plants/water" },
  ],
};

export default manifest;
