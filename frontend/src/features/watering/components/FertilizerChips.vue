<template>
  <p :id="labelId" class="chips-label">
    {{ t("water.fertilizer_prompt") }}
  </p>
  <div
    class="chips chips-group"
    role="group"
    :aria-labelledby="labelId"
  >
    <button
      v-for="type in fertilizerTypes"
      :key="type.id"
      type="button"
      class="fertilizer-chip"
      :data-kind="fertilizerKind(type.name)"
      :class="{ selected: type.id === selectedId }"
      :aria-pressed="type.id === selectedId"
      :disabled="busy"
      @click="$emit('select', type.id)"
    >
      {{ fertilizerLabel(type.name) }}
    </button>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { nextFieldId } from "@/shared/components/formcomponent/fieldShared";
import { fertilizerKind, fertilizerLabel } from "@/shared/utils/enumLabels";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "FertilizerChips",
  props: {
    fertilizerTypes: { type: Array as PropType<FertilizerType[]>, required: true },
    selectedId: { type: Number as PropType<number | null>, default: null },
    busy: { type: Boolean, required: true },
  },
  emits: ["select"],
  data() {
    return { labelId: nextFieldId("snap-chips") };
  },
  methods: {
    fertilizerKind,
    fertilizerLabel,
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.chips-label {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--ink-soft);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.fertilizer-chip {
  min-height: var(--tap-min);
  padding: 0 var(--space-4);
  border: 1px solid var(--ion-color-primary);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ion-color-primary);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.fertilizer-chip.selected {
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast);
}

.fertilizer-chip[data-kind="organic"] {
  border-color: var(--feed-organic);
  color: var(--feed-organic);
}

.fertilizer-chip[data-kind="organic"].selected {
  background: var(--feed-organic);
  color: var(--feed-organic-contrast);
}

.fertilizer-chip[data-kind="mineral"] {
  border-color: var(--feed-mineral);
  color: var(--feed-mineral);
}

.fertilizer-chip[data-kind="mineral"].selected {
  background: var(--feed-mineral);
  color: var(--feed-mineral-contrast);
}

.fertilizer-chip:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
