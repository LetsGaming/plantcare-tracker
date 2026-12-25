<template>
  <ion-list lines="none" class="section nav-section" :aria-label="t('chrome.section_navigation')">
    <h2 v-if="!rail" class="section-title">{{ t("chrome.section_navigation") }}</h2>
    <ion-item
      v-for="dest in destinations"
      :key="dest.tab"
      button
      :class="{ active: isTabActive(dest.tab) }"
      :aria-current="isTabActive(dest.tab) ? 'page' : undefined"
      :aria-label="rail ? t(dest.label) : undefined"
      :title="rail ? t(dest.label) : undefined"
      @click="$emit('navigate', `/tabs/${dest.tab}`)"
    >
      <ion-icon slot="start" :icon="tabIcon(dest)" aria-hidden="true" />
      <ion-label>{{ t(dest.label) }}</ion-label>
      <ion-badge
        v-if="dest.tab === 'sales' && salesCount > 0"
        slot="end"
        class="sales-badge"
        :aria-label="t('tabs.sales_new', { count: salesCount })"
      >
        {{ salesCount }}
      </ion-badge>
    </ion-item>
  </ion-list>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonBadge, IonIcon, IonItem, IonLabel, IonList } from "@ionic/vue";
import { mapState } from "pinia";
import { useSalesStore } from "@/features/sales/stores/sales";
import { tabDestinations } from "@/router/navigation";
import type { NavEntry } from "@/shared/feature";
import localizationService from "@/shared/services/general/LocalizationService";

/** The tab destinations, shown where the tab bar is not. */
export default defineComponent({
  name: "MenuNavSection",
  components: { IonBadge, IonIcon, IonItem, IonLabel, IonList },
  props: {
    /** Collapsed to icons only. */
    rail: { type: Boolean, required: true },
  },
  emits: ["navigate"],
  computed: {
    ...mapState(useSalesStore, { salesCount: "newCount" }),
    destinations: () => tabDestinations(),
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars);
    },
    isTabActive(tab: string): boolean {
      return (this.$route?.path ?? "").startsWith(`/tabs/${tab}`);
    },
    tabIcon({ tab, icon }: NavEntry): string {
      return this.isTabActive(tab) ? icon.selected : icon.idle;
    },
  },
});
</script>

<style scoped src="./menu.css"></style>

<style scoped>
.sales-badge {
  --background: var(--new);
  --color: var(--new-ink);
}

.nav-section {
  display: none;
}

@media (min-width: 992px) {
  .nav-section {
    display: block;
  }
}
</style>
