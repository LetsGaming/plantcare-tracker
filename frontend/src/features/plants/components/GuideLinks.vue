<template>
  <div class="guide-links">
    <h3 class="links-title">{{ t("moreinfo.links") }}</h3>
    <ul class="link-list">
      <li v-for="link in links" :key="link">
        <a
          class="link"
          :href="link"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="t('moreinfo2.open_link', { link })"
        >
          <span class="link-text break-words">{{ link }}</span>
          <ion-icon :icon="openOutline" aria-hidden="true" />
        </a>
      </li>
    </ul>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonIcon } from "@ionic/vue";
import { openOutline } from "ionicons/icons";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "GuideLinks",
  components: { IonIcon },
  props: {
    links: { type: Array as PropType<string[]>, required: true },
  },
  setup() {
    return { openOutline };
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.guide-links {
  display: grid;
  gap: var(--space-3);
}

.links-title {
  font-size: var(--text-md);
}

.link-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--tap-min);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  color: var(--ion-color-primary);
  font-size: var(--text-sm);
  text-decoration: none;
}

.link:hover {
  background: var(--surface-sunken);
}

.link ion-icon {
  flex: none;
}
</style>
