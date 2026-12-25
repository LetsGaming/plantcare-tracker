<template>
  <div class="count-row">
    <div class="count-text">
      <p v-if="showCount" class="count" aria-live="polite">
        {{ count }} {{ t("overview.items") }}
        <strong v-if="showNewCount" class="count-new">
          {{ t("sales3.new_total", { count: newInView }) }}
        </strong>
      </p>
      <slot name="count-note" />
    </div>
    <slot name="count-actions" />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "OverviewCountRow",
  props: {
    showCount: { type: Boolean, required: true },
    count: { type: Number, required: true },
    newInView: { type: Number, required: true },
    visibleCount: { type: Number, required: true },
  },
  computed: {
    showNewCount(): boolean {
      return this.newInView > 0 && this.newInView < this.visibleCount;
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.count-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.count-text {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.count {
  margin: 0;
  color: var(--ink-soft);
  font-size: var(--text-sm);
}

.count-new {
  margin-inline-start: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--new);
  color: var(--new-ink);
}
</style>
