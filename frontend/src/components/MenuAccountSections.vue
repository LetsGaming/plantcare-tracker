<template>
  <ion-list lines="none" class="section">
    <h2 v-if="!rail" class="section-title">{{ t("shell.section_account") }}</h2>
    <ion-item
      button
      :class="{ active: isActive('profile') }"
      :aria-current="isActive('profile') ? 'page' : undefined"
      :aria-label="rail ? t('shell.profile') : undefined"
      :title="rail ? t('shell.profile') : undefined"
      @click="$emit('navigate', { name: 'profile' })"
    >
      <ion-icon slot="start" :icon="personIcon" aria-hidden="true" />
      <ion-label>{{ t("shell.profile") }}</ion-label>
    </ion-item>
  </ion-list>

  <ion-list v-if="isAdmin" lines="none" class="section">
    <h2 v-if="!rail" class="section-title">{{ t("shell.section_admin") }}</h2>
    <ion-item
      button
      :class="{ active: isActive('admin-dashboard') }"
      :aria-current="isActive('admin-dashboard') ? 'page' : undefined"
      :aria-label="rail ? t('shell.admin_dashboard') : undefined"
      :title="rail ? t('shell.admin_dashboard') : undefined"
      @click="$emit('navigate', { name: 'admin-dashboard' })"
    >
      <ion-icon slot="start" :icon="settingsIcon" aria-hidden="true" />
      <ion-label>{{ t("shell.admin_dashboard") }}</ion-label>
    </ion-item>
    <ion-item
      button
      :class="{ active: isActive('admin-scrapers') }"
      :aria-current="isActive('admin-scrapers') ? 'page' : undefined"
      :aria-label="rail ? t('shell.admin_scrapers') : undefined"
      :title="rail ? t('shell.admin_scrapers') : undefined"
      @click="$emit('navigate', { name: 'admin-scrapers' })"
    >
      <ion-icon slot="start" :icon="pulseIcon" aria-hidden="true" />
      <ion-label>{{ t("shell.admin_scrapers") }}</ion-label>
      <ion-badge v-if="sourcesToCheck > 0" slot="end" :color="attentionColor">
        {{ t("shell.scrapers_attention", { count: sourcesToCheck }) }}
      </ion-badge>
    </ion-item>
  </ion-list>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonBadge, IonIcon, IonItem, IonLabel, IonList } from "@ionic/vue";
import { mapState } from "pinia";
import { useSessionStore } from "@/features/account/stores/session";
import { useAdminHealthStore } from "@/features/admin/stores/adminHealth";
import { statusIonColor } from "@/features/admin/utils/sourceStatus";
import { icons } from "@/shared/theme/icons";
import localizationService from "@/shared/services/general/LocalizationService";

/** The profile entry and, for admins, the admin pages. */
export default defineComponent({
  name: "MenuAccountSections",
  components: { IonBadge, IonIcon, IonItem, IonLabel, IonList },
  props: {
    /** Collapsed to icons only. */
    rail: { type: Boolean, required: true },
  },
  emits: ["navigate"],
  data() {
    return {
      personIcon: icons.profile,
      settingsIcon: icons.settings,
      pulseIcon: icons.pulse,
    };
  },
  computed: {
    ...mapState(useSessionStore, ["isAdmin"]),
    ...mapState(useAdminHealthStore, {
      sourcesToCheck: "needingAttention",
      anyFailing: "hasFailing",
    }),
    attentionColor(): string {
      return statusIonColor(this.anyFailing ? "failing" : "degraded");
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars);
    },
    isActive(name: string): boolean {
      return this.$route?.name === name;
    },
  },
});
</script>

<style scoped src="./menu.css"></style>
