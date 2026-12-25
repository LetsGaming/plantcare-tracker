<template>
  <ul class="candidates">
    <li v-for="(candidate, index) in candidates" :key="candidate.plantId">
      <button
        type="button"
        class="candidate"
        :class="{ highlight: confident && index === 0 }"
        :disabled="busy"
        @click="$emit('pick', candidate.plantId)"
      >
        <span class="thumb" aria-hidden="true">
          <progressive-image
            :image="candidate.image"
            sizes="64px"
            :seed="String(candidate.plantId)"
          />
        </span>
        <span class="text">
          <span class="name break-words">{{ candidate.name }}</span>
          <span v-if="candidate.tone !== 'ok'" class="tone-chip" :class="`tone-${candidate.tone}`">
            {{ t(`plantlist.${candidate.tone}`) }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import ProgressiveImage from "@/shared/components/ProgressiveImage.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import type { SnapCandidate } from "@/features/watering/components/SnapMatchSheet.vue";

export default defineComponent({
  name: "SnapCandidateList",
  components: { ProgressiveImage },
  props: {
    candidates: { type: Array as PropType<SnapCandidate[]>, required: true },
    confident: { type: Boolean, required: true },
    busy: { type: Boolean, required: true },
  },
  emits: ["pick"],
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.candidates {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.candidate {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 64px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--ion-border-color);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.candidate.highlight {
  border-color: var(--ion-color-primary);
  border-width: 2px;
}

.candidate:disabled {
  opacity: 0.5;
  cursor: default;
}

.thumb {
  display: block;
  width: 48px;
  height: 48px;
  flex: none;
  overflow: hidden;
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
}

.text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-1);
  min-width: 0;
}

.name {
  font-weight: 600;
}
</style>
