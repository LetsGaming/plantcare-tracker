import { devToken } from "./devToken";
import { createApp } from "vue";
import App from "./App.vue";
import router from "./router";
import { reloadOnExternalHashChange } from "@/shared/utils/externalNavigation";
import { IonicVue } from "@ionic/vue";
import { pinia } from "@/shared/stores/pinia";
import { connectSessionToTransport, setLoginRedirect } from "@/features/account/stores/session";

/* Ionic & Theme CSS */
import "@ionic/vue/css/core.css";
import "@ionic/vue/css/normalize.css";
import "@ionic/vue/css/structure.css";
import "@ionic/vue/css/typography.css";
import "@ionic/vue/css/padding.css";
import "@ionic/vue/css/float-elements.css";
import "@ionic/vue/css/text-alignment.css";
import "@ionic/vue/css/text-transformation.css";
import "@ionic/vue/css/flex-utils.css";
import "@ionic/vue/css/display.css";
import "@ionic/vue/css/palettes/dark.class.css";
import "@/shared/theme/fonts";
import "@/shared/theme/variables.css";
import "@/shared/theme/custom.css";
import "@/shared/theme/scrollbar.css";

/* Services */
import Utils from "@/shared/utils/utils";
import { ionicConfig } from "@/shared/utils/motion";
import TokenUtils from "@/shared/utils/tokenUtils";
import { applyInitialTheme } from "@/shared/theme/darkMode";
import { registerServiceWorker } from "./pwa";
import localizationService from "@/shared/services/general/LocalizationService";

/**
 * Auto-register locale loaders from the `src/locales` directory.
 * Uses Vite's `import.meta.glob` to maintain code-splitting (lazy-loading).
 * Only the required language bundle is downloaded on startup.
 */
const localeLoaders = import.meta.glob("./locales/*.{ts,js}");

for (const path in localeLoaders) {
  const loader = localeLoaders[path] as () => Promise<{ default: Record<string, string> }>;
  const match = path.match(/\.\/locales\/([^\.\/]+)\./);

  if (match) {
    const localeKey = match[1];
    localizationService.registerLoader(localeKey, () => loader().then((mod) => mod.default));
  }
}

/**
 * Initializes the application core.
 * Ensures the router, theme, and initial localization are ready before mounting
 * to prevent Layout Shift or "flickering" translation keys.
 */
async function initializeApp() {
  document.title = Utils.getAppTitle();
  const localeReady = localizationService.resolveInitialLocale();
  localeReady.catch(() => undefined);
  void applyInitialTheme();
  if (devToken) await TokenUtils.setToken(devToken);
  connectSessionToTransport(pinia);
  // Once the local session is gone: leave for the login screen and reload so no
  // account data survives in memory. Nothing to do when already there.
  setLoginRedirect(async () => {
    if (router.currentRoute.value.name === "login") return;
    await router.replace({ name: "login" });
    window.location.reload();
  });

  const app = createApp(App).use(IonicVue, ionicConfig()).use(pinia).use(router);

  // We provide the service globally
  app.config.globalProperties.$i18n = localizationService;

  // We create a global helper that explicitly depends on the reactive locale
  app.config.globalProperties.$t = (
    key: string,
    vars?: Record<string, string | number>,
    fallback?: string,
  ) => {
    // Accessing .value here registers this function in Vue's dependency tracker
    void localizationService.locale.value;
    return localizationService.t(key, vars, fallback);
  };

  await Promise.all([router.isReady(), localeReady]);

  app.mount("#app");
  reloadOnExternalHashChange();
  void registerServiceWorker();
}

initializeApp();
