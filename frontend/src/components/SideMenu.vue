<template>
  <ion-menu
    side="start"
    content-id="main"
    menu-id="main-menu"
    :class="{ rail }"
    :aria-label="t('shell.menu_label')"
    @ionWillOpen="bodyRequested = true"
  >
    <ion-header>
      <ion-toolbar>
        <ion-title v-if="!rail">{{ t("menu.title") }}</ion-title>
        <ion-buttons slot="end">
          <ion-menu-toggle auto-hide>
            <icon-button :icon="closeIcon" :label="t('shell.close_menu')" />
          </ion-menu-toggle>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <template v-if="showBody">
        <menu-nav-section :rail="rail" @navigate="navigate" />

        <menu-account-sections :rail="rail" @navigate="navigate" />

        <ion-list lines="none" class="section">
          <ion-item
            button
            :aria-label="rail ? t('shell.reminders') : undefined"
            :title="rail ? t('shell.reminders') : undefined"
            @click="openReminders"
          >
            <ion-icon slot="start" :icon="calendarIcon" aria-hidden="true" />
            <ion-label>{{ t("shell.reminders") }}</ion-label>
          </ion-item>
        </ion-list>

        <menu-preferences v-if="!rail" />
      </template>
    </ion-content>

    <ion-footer>
      <ion-toolbar v-if="showBody">
        <ion-item
          v-if="pinned"
          button
          lines="none"
          class="rail-toggle"
          :aria-label="rail ? t('menu.expand') : t('menu.collapse')"
          :title="rail ? t('menu.expand') : t('menu.collapse')"
          @click="toggleMenu"
        >
          <ion-icon slot="start" :icon="rail ? expandIcon : collapseIcon" aria-hidden="true" />
          <ion-label>{{ t("menu.collapse") }}</ion-label>
        </ion-item>
        <ion-item
          button
          lines="none"
          :aria-label="rail ? t('shell.logout') : undefined"
          :title="rail ? t('shell.logout') : undefined"
          @click="logout"
        >
          <ion-icon slot="start" :icon="logOutIcon" aria-hidden="true" />
          <ion-label>{{ t("shell.logout") }}</ion-label>
        </ion-item>
      </ion-toolbar>
    </ion-footer>
  </ion-menu>

  <ion-modal
    v-if="remindersMounted"
    :is-open="showReminders"
    :aria-label="t('shell.reminders')"
    @didDismiss="onRemindersDismiss"
  >
    <modal-header :header-title="t('shell.reminders')" @close="showReminders = false" />
    <ion-content>
      <div class="reminders-body">
        <menu-calendar :show-settings-button="true" @settings-click="openDateSettings" />
      </div>
    </ion-content>
  </ion-modal>

  <calendar-settings-modal
    v-if="dateSettingsOpened"
    :is-open="showDateSettings"
    @close="showDateSettings = false"
  />
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent, ref } from "vue";
import {
  IonMenu,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonList,
  IonItem,
  IonButtons,
  IonMenuToggle,
  IonIcon,
  IonLabel,
  IonFooter,
  IonModal,
  menuController,
} from "@ionic/vue";
import { icons } from "@/shared/theme/icons";

import IconButton from "@/shared/components/ui/IconButton.vue";
import MenuAccountSections from "@/components/MenuAccountSections.vue";
import MenuPreferences from "@/components/MenuPreferences.vue";
import MenuNavSection from "@/components/MenuNavSection.vue";
import ModalHeader from "@/shared/components/modal/ModalHeader.vue";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";

import localizationService from "@/shared/services/general/LocalizationService";
import { mapActions } from "pinia";
import { useCalendarStore } from "@/features/watering/stores/calendar";
import { useSessionStore } from "@/features/account/stores/session";
import { useLayoutStore } from "@/shared/stores/layout";
import { whenIdle } from "@/shared/utils/whenIdle";
import { confirmLogout } from "@/features/account/utils/confirmLogout";
import type { RouteLocationRaw } from "vue-router";

interface IonicNavManager {
  handleNavigate(to: RouteLocationRaw, action: "push" | "replace", direction: "none"): void;
}

export default defineComponent({
  name: "SideMenu",
  props: {
    pinned: { type: Boolean, default: false },
    rail: { type: Boolean, default: false },
  },
  components: {
    IonMenu,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonButtons,
    IonMenuToggle,
    IonIcon,
    IconButton,
    IonLabel,
    IonFooter,
    IonModal,
    ModalHeader,
    MenuCalendar: defineAsyncComponent(
      () => import("@/features/watering/components/MenuCalendar.vue"),
    ),
    CalendarSettingsModal: defineAsyncComponent(
      () => import("@/features/watering/components/CalendarSettingsModal.vue"),
    ),
    MenuAccountSections,
    MenuPreferences,
    MenuNavSection,
  },

  inject: {
    navManager: { from: "navManager", default: null },
  },

  setup() {
    const showReminders = ref(false);
    const { mounted, release } = useMountWhileOpen(() => showReminders.value);
    return { showReminders, remindersMounted: mounted, releaseReminders: release };
  },

  data() {
    return {
      closeIcon: icons.close,
      collapseIcon: icons.chevronBack,
      expandIcon: icons.chevronForward,
      logOutIcon: icons.logout,
      calendarIcon: icons.calendar,
      showDateSettings: false,
      dateSettingsOpened: false,
      bodyRequested: false,
    };
  },

  computed: {
    /** A closed menu is off screen: its content mounts when idle, a pinned one at once. */
    showBody(): boolean {
      return this.bodyRequested || this.pinned;
    },
  },

  async mounted() {
    void whenIdle(() => {
      this.bodyRequested = true;
    });
    await this.ensureCalendarLoaded();
    this.deleteOldDates();
  },

  methods: {
    ...mapActions(useSessionStore, { logUserOut: "logout" }),
    ...mapActions(useLayoutStore, ["toggleMenu"]),
    ...mapActions(useCalendarStore, {
      ensureCalendarLoaded: "ensureLoaded",
      deleteOldDates: "deleteOldDates",
    }),

    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback);
    },
    async navigate(to: RouteLocationRaw) {
      await menuController.close();
      // Direction none like the tab bar: no slide, and mounted pages stay mounted.
      const nav = this.navManager as IonicNavManager | null;
      if (nav) nav.handleNavigate(to, "push", "none");
      else await this.$router.push(to);
    },
    async logout() {
      await menuController.close();
      await confirmLogout(() => this.logUserOut());
    },

    async openReminders() {
      await menuController.close();
      this.showReminders = true;
    },
    onRemindersDismiss() {
      this.showReminders = false;
      this.releaseReminders();
    },
    openDateSettings() {
      this.showReminders = false;
      this.dateSettingsOpened = true;
      this.showDateSettings = true;
    },
  },
});
</script>

<style scoped src="./menu.css"></style>

<style scoped>
ion-menu {
  --width: var(--menu-width);
  --max-width: 88vw;
  --background: var(--ion-background-color);
}

ion-content {
  --background: var(--ion-background-color);
}

ion-toolbar {
  --background: var(--chrome-bg);
  --color: var(--ion-text-color);
  --border-color: var(--line);
  --border-width: 0 0 1px;
}

ion-header ion-title {
  color: var(--ion-text-color);
}

ion-header :deep(.icon-button) {
  color: var(--ion-color-primary);
  --color: var(--ion-color-primary);
}

ion-footer ion-toolbar {
  --background: var(--ion-background-color);
  --color: var(--ion-text-color);
  --border-width: 1px 0 0;
}

.reminders-body {
  padding: var(--space-3);
}
</style>
