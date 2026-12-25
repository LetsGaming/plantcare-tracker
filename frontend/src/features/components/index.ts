import { pebblesOutline, pebbles } from "@/shared/theme/icons";
import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  nav: {
    tab: "components",
    label: "tabs.components",
    order: 30,
    icon: { idle: pebblesOutline, selected: pebbles },
  },
  tabRoutes: [
    {
      name: "component-overview",
      path: "components",
      meta: titled("components.title"),
      component: () => import("@/features/components/views/ComponentOverview.vue"),
    },
    {
      name: "component-details",
      path: "components/details/:id/:public",
      meta: titled("component.details.title"),
      props: true,
      component: () => import("@/features/components/views/ComponentDetails.vue"),
    },
  ],
};

export default manifest;
