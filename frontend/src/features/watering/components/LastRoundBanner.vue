<template>
  <div class="last-round" role="status">
    <span>{{ t("water.last_round", { count }) }}</span>
    <ion-button
      class="last-round-undo"
      fill="clear"
      size="small"
      :disabled="undoing"
      @click="$emit('undo')"
    >
      {{ t("plantdetail.undo") }}
    </ion-button>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton } from "@ionic/vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "LastRoundBanner",
  components: { IonButton },
  props: {
    count: { type: Number, required: true },
    undoing: { type: Boolean, required: true },
  },
  emits: ["undo"],
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.last-round {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: var(--space-2) var(--space-4) 0;
  padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: var(--text-sm);
}
</style>
