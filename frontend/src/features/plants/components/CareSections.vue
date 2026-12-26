<template>
  <div class="care-sections">
    <section
      v-for="section in sections"
      :key="section.key"
      class="care-section"
      :data-field="section.key"
    >
      <h3 class="section-title">{{ t(`care.field.${section.key}`) }}</h3>

      <care-section-note v-for="(note, index) in section.notes" :key="index" :note="note" />

      <div :class="section.level ? ['tox', `tox-${section.level}`] : null">
        <p v-if="section.level" class="tox-label">{{ t(`care.toxicity.${section.level}`) }}</p>
        <p v-if="section.text" class="section-text">{{ section.text }}</p>
        <p v-else-if="section.notes.length === 0" class="section-missing">
          {{ t("care.no_source") }}
        </p>
      </div>

      <care-sources :sources="section.sources ?? []" />
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import CareSectionNote from "@/features/plants/components/CareSectionNote.vue";
import CareSources from "@/features/plants/components/CareSources.vue";
import {
  CARE_FIELD_KEYS,
  type CareField,
  type CareNote,
  type CareProfile,
} from "@/features/plants/types/care";

export default defineComponent({
  name: "CareSections",
  components: { CareSectionNote, CareSources },
  props: {
    fields: { type: Object as PropType<CareProfile["fields"]>, required: true },
    notes: { type: Array as PropType<CareNote[]>, default: () => [] },
  },
  computed: {
    sections() {
      return CARE_FIELD_KEYS.map((key) => {
        const field: CareField = this.fields[key] ?? { text: null, sources: [] };
        return { key, ...field, notes: this.notes.filter((note) => note.section === key) };
      });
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
.care-sections {
  display: grid;
  gap: var(--space-4);
}

.care-section {
  display: grid;
  gap: var(--space-1);
}

.section-title {
  margin: 0;
  color: var(--ion-text-color);
  font-family: var(--font-display);
  font-size: var(--text-md);
}

.section-text,
.section-missing,
.tox-label {
  max-width: 68ch;
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.55;
}

.section-missing {
  color: var(--ink-soft);
}

.tox {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
}

.tox-toxic,
.tox-unknown {
  background: var(--danger-wash);
}

.tox-label {
  font-weight: 650;
}
</style>
