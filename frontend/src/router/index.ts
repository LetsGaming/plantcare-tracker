import { createRouter, createWebHashHistory } from "@ionic/vue-router";
import { RouteRecordRaw } from "vue-router";

import Utils from "@/shared/utils/utils";
import { pinia } from "@/shared/stores/pinia";
import { useSessionStore } from "@/features/account/stores/session";
import ToastService from "@/shared/services/general/ToastService";
import { resolveAccess } from "./guards";
import * as manifests from "@/features";
import { titled, type FeatureManifest } from "@/shared/feature";
import { updateDocumentTitle } from "@/shared/utils/pageTitle";

// Dynamic imports for lazy loading
const TabsPage = () => import("@/views/TabsPage.vue");
const NotFound = () => import("@/views/NotFound.vue");

const Debug =
  import.meta.env.DEV && import.meta.env.MODE === "development"
    ? () => import("@/views/Debug.vue")
    : null;

const features = Object.values<FeatureManifest>(manifests);

const routes: Array<RouteRecordRaw> = [
  {
    path: "/",
    redirect: "/login",
  },
  ...features.flatMap((feature) => feature.routes ?? []),
  {
    path: "/:catchAll(.*)",
    name: "not-found",
    component: NotFound,
    meta: titled("state.not_found_title", { requiresAuth: false }),
  },

  {
    path: "/tabs",
    component: TabsPage,
    name: "tabs",
    redirect: "/tabs/plants",
    children: [
      // The debug tools exist only in development builds.
      ...(Debug
        ? [{ name: "debug", path: "debug", meta: titled("tabs.debug"), component: Debug }]
        : []),
      ...features.flatMap((feature) => feature.tabRoutes ?? []),
      {
        name: "tabs-not-found",
        path: ":catchAll(.*)",
        meta: titled("state.not_found_title"),
        component: NotFound,
      },
    ],
  },
];

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
});

// Global navigation guard
router.beforeEach(async (to, from, next) => {
  await Utils.closeAllOpenModals();

  try {
    const session = useSessionStore(pinia);
    const decision = await resolveAccess(
      {
        requiresAuth: to.meta.requiresAuth === true,
        requiresAdmin: to.meta.requiresAdmin === true,
      },
      {
        isAuthenticated: () => session.ensureAuthenticated(),
        isAdmin: async () => session.isAdmin,
      },
    );

    if (decision === "login") {
      return next({ name: "login", query: { redirect: to.fullPath } });
    }
    if (decision === "home") {
      ToastService.showWarning({ key: "admin.no_access" });
      return next({ name: "plant-overview" });
    }

    next();
  } catch (error) {
    console.error("Auth check failed:", error);
    next({ name: "login", query: { redirect: to.fullPath } });
  }
});

router.afterEach((to) => updateDocumentTitle(to));

export default router;
