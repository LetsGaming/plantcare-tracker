import { potOutline, pot } from "@/shared/theme/icons";
import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  nav: {
    tab: "substrates",
    label: "tabs.substrates",
    order: 20,
    icon: { idle: potOutline, selected: pot },
  },
  tabRoutes: [
    {
      name: "substrate-overview",
      path: "substrates",
      meta: titled("substrate.title"),
      component: () => import("@/features/substrates/views/SubstrateOverview.vue"),
    },
    {
      name: "substrate-details",
      path: "substrates/details/:id/:public",
      meta: titled("page.substrate_details"),
      props: true,
      component: () => import("@/features/substrates/views/SubstrateDetails.vue"),
    },
  ],
};

export default manifest;
