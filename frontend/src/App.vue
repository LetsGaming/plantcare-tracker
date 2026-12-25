<template>
  <ion-app>
    <button v-if="showShell" type="button" class="skip-link" @click="skipToContent">
      {{ t("a11y.skip_to_content") }}
    </button>
    <offline-banner />
    <ion-split-pane
      content-id="main"
      when="(min-width: 992px)"
      :disabled="!showShell"
      :class="{ 'menu-rail': rail }"
      @ionSplitPaneVisible="pinned = $event.detail.visible"
    >
      <side-menu v-if="showShell" :pinned="pinned" :rail="rail" />
      <ion-router-outlet id="main" />
    </ion-split-pane>
  </ion-app>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonApp, IonRouterOutlet, IonSplitPane } from "@ionic/vue";
import { mapState } from "pinia";
import SideMenu from "./components/SideMenu.vue";
import { useLayoutStore } from "@/shared/stores/layout";
import { useSnapSettingsStore } from "@/features/watering/stores/snapSettings";
import OfflineBanner from "@/shared/components/ui/OfflineBanner.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { updateDocumentTitle } from "@/shared/utils/pageTitle";

export default defineComponent({
  name: "App",
  components: { IonApp, IonRouterOutlet, IonSplitPane, SideMenu, OfflineBanner },
  data() {
    return { pinned: false };
  },
  computed: {
    ...mapState(useLayoutStore, ["menuCollapsed"]),
    /** Pinned beside the content and collapsed to icons by the user. */
    rail(): boolean {
      return this.pinned && this.menuCollapsed;
    },
    /** The menu belongs to signed-in screens only: not login, not the top-level 404. */
    showShell(): boolean {
      return this.$route?.meta?.requiresAuth === true;
    },
  },
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
    /** Moves focus past the menu and the page header to the content of the page on screen. */
    skipToContent() {
      const pages = document.querySelectorAll<HTMLElement>(
        "#main .ion-page:not(.ion-page-hidden) ion-content",
      );
      const content = pages[pages.length - 1];
      if (!content) return;
      content.setAttribute("tabindex", "-1");
      content.focus();
    },
  },
  created() {
    useLayoutStore().ensureLoaded().catch(console.error);
    useSnapSettingsStore().ensureLoaded().catch(console.error);
    this.$watch(
      () => localizationService.locale.value,
      () => updateDocumentTitle(this.$route),
    );
  },
});
</script>

<style scoped>
.skip-link {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  z-index: 1000;
  min-height: var(--tap-min);
  padding: 0 var(--space-4);
  border: 0;
  border-radius: var(--radius-md);
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
  font: inherit;
  font-weight: 650;
  transform: translateY(-200%);
}

.skip-link:focus-visible {
  transform: none;
}

ion-split-pane {
  --side-width: var(--menu-width);
  --side-min-width: var(--menu-width);
  --side-max-width: var(--menu-width);
}

ion-split-pane.menu-rail {
  --side-width: var(--menu-rail-width);
  --side-min-width: var(--menu-rail-width);
  --side-max-width: var(--menu-rail-width);
}
</style>
