<template>
  <div class="round-fertilizer">
    <span :id="labelId" class="label">{{ t("water.round_fertilizer") }}</span>
    <ion-segment
      :value="value === null ? 'none' : String(value)"
      :aria-labelledby="labelId"
      scrollable
      @ionChange="onChange"
    >
      <ion-segment-button value="none">
        <ion-label>{{ t("water.fertilizer_none") }}</ion-label>
      </ion-segment-button>
      <ion-segment-button
        v-for="type in fertilizerTypes"
        :key="type.id"
        :value="String(type.id)"
        :data-kind="fertilizerKind(type.name)"
      >
        <ion-label>{{ fertilizerLabel(type.name) }}</ion-label>
      </ion-segment-button>
    </ion-segment>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { IonLabel, IonSegment, IonSegmentButton } from "@ionic/vue";
import { nextFieldId } from "@/shared/components/formcomponent/fieldShared";
import { fertilizerKind, fertilizerLabel } from "@/shared/utils/enumLabels";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "RoundFertilizer",
  components: { IonLabel, IonSegment, IonSegmentButton },
  props: {
    /** The fertilizer type of the whole round; null for plain water. */
    value: { type: Number as PropType<number | null>, default: null },
    fertilizerTypes: { type: Array as PropType<FertilizerType[]>, required: true },
  },
  emits: ["change"],
  data() {
    return { labelId: nextFieldId("round-fertilizer") };
  },
  methods: {
    fertilizerKind,
    fertilizerLabel,
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    onChange(event: CustomEvent<{ value?: string | number }>) {
      const value = event.detail.value;
      this.$emit("change", value === undefined || value === "none" ? null : Number(value));
    },
  },
});
</script>

<style scoped>
.round-fertilizer {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-4);
}

.label {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--ink-soft);
}
</style>
