<template>
  <section class="care-links">
    <h3 class="links-title">{{ t("care.links.title") }}</h3>

    <p v-if="status === 'loading'" class="links-note">
      <ion-spinner name="dots" aria-hidden="true" />
      {{ t("care.links.loading") }}
    </p>
    <div v-else-if="status === 'error' || status === 'idle'" class="links-retry">
      <p v-if="status === 'error'" class="links-note" role="alert">{{ t("care.links.error") }}</p>
      <ion-button size="small" fill="outline" @click="$emit('load')">
        {{ t(status === "error" ? "state.retry" : "care.links.find") }}
      </ion-button>
    </div>
    <p v-else-if="links.length === 0" class="links-note">{{ t("care.links.none") }}</p>

    <template v-if="links.length > 0">
      <ul class="link-list">
        <li v-for="link in links" :key="link.url">
          <a class="link" :href="link.url" target="_blank" rel="noopener noreferrer">
            <span class="link-text">
              <span class="link-source">{{ link.sourceName }}</span>
              <span class="break-words">{{ link.title }}</span>
              <span v-if="link.onSale && link.price !== undefined" class="link-price">
                {{ t("care.links.on_sale", { price: formatPrice(link.price) }) }}
              </span>
            </span>
            <ion-icon :icon="openOutline" aria-hidden="true" />
            <span class="sr-only">{{ t("care.links.new_tab") }}</span>
          </a>
        </li>
      </ul>
      <p class="links-note">{{ t("care.links.disclaimer") }}</p>
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonButton, IonIcon, IonSpinner } from "@ionic/vue";
import { openOutline } from "ionicons/icons";
import localizationService from "@/shared/services/general/LocalizationService";
import { formatPrice } from "@/features/sales/utils/formatPrice";
import type { CareLink } from "@/features/plants/types/care";

export default defineComponent({
  name: "CareLinks",
  components: { IonButton, IonIcon, IonSpinner },
  props: {
    links: { type: Array as PropType<CareLink[]>, required: true },
    status: { type: String as PropType<"idle" | "loading" | "error" | "ready">, required: true },
  },
  emits: ["load"],
  setup() {
    return { openOutline };
  },
  methods: {
    formatPrice,
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.care-links,
.link-list {
  display: grid;
  gap: var(--space-2);
}

.links-title {
  margin: 0;
  font-size: var(--text-md);
}

.links-note {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  color: var(--ink-soft);
  font-size: var(--text-xs);
}

.links-note ion-spinner {
  width: 24px;
  height: 24px;
  color: var(--ion-color-primary);
}

.links-retry {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
}

.link-list {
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

.link-text {
  display: grid;
  min-width: 0;
}

.link-source {
  color: var(--ion-text-color);
  font-weight: 650;
}

.link-price {
  color: var(--ion-text-color);
}

.link ion-icon {
  flex: none;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
