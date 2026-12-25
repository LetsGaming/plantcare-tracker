import { titled, type FeatureManifest } from "@/shared/feature";

const manifest: FeatureManifest = {
  routes: [
    {
      path: "/login",
      name: "login",
      component: () => import("@/features/account/views/Login.vue"),
      meta: titled("login2.heading_login", { requiresAuth: false }),
    },
    {
      path: "/profile",
      name: "profile",
      component: () => import("@/features/account/views/Profile.vue"),
      meta: titled("profile.title"),
    },
  ],
};

export default manifest;
