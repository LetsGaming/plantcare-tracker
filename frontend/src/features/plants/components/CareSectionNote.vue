<template>
  <div class="care-note">
    <p class="note-marks">
      <span class="note-scope break-words">{{ t("care.note_for", { name: note.appliesTo }) }}</span>
      <span v-if="note.kind === 'grower'" class="note-grower">{{ t("care.grower_advice") }}</span>
    </p>
    <p class="note-text break-words">{{ note.text }}</p>
    <care-sources :sources="note.sources ?? []" />
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import CareSources from "@/features/plants/components/CareSources.vue";
import type { CareNote } from "@/features/plants/types/care";

export default defineComponent({
  name: "CareSectionNote",
  components: { CareSources },
  props: {
    note: { type: Object as PropType<CareNote>, required: true },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.care-note {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--control-border);
  border-radius: var(--radius-sm);
}

.note-marks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--text-xs);
}

.note-scope {
  font-weight: 650;
}

.note-grower {
  padding: 0 var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--surface-sunken);
  color: var(--ink-soft);
}

.note-text {
  max-width: 68ch;
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
}
</style>
