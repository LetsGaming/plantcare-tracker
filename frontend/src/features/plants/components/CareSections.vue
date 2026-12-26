<template>
  <div class="care-sections">
    <section
      v-for="section in sections"
      :key="section.key"
      class="care-section"
      :data-field="section.key"
    >
      <h3 class="section-title">{{ t(`care.field.${section.key}`) }}</h3>

      <div :class="section.level ? ['tox', `tox-${section.level}`] : null">
        <p v-if="section.level" class="tox-label">{{ t(`care.toxicity.${section.level}`) }}</p>
        <p v-if="section.text" class="section-text">{{ section.text }}</p>
        <p v-else class="section-missing">{{ t("care.no_source") }}</p>
      </div>

      <details v-if="section.sources.length > 0" class="sources">
        <summary>{{ t("care.sources", { count: section.sources.length }) }}</summary>
        <ul>
          <li v-for="source in section.sources" :key="source">
            <a :href="source" target="_blank" rel="noopener noreferrer" class="break-words">
              {{ sourceLabel(source) }}
            </a>
          </li>
        </ul>
      </details>
    </section>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { CARE_FIELD_KEYS, type CareProfile } from "@/features/plants/types/care";
import { sourceLabel } from "@/features/plants/utils/careText";

export default defineComponent({
  name: "CareSections",
  props: {
    fields: { type: Object as PropType<CareProfile["fields"]>, required: true },
  },
  computed: {
    sections() {
      return CARE_FIELD_KEYS.map((key) => ({ key, ...this.fields[key] }));
    },
  },
  methods: {
    sourceLabel,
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

.sources {
  font-size: var(--text-xs);
}

/* A list item keeps the disclosure triangle, which a flex box drops. */
.sources summary {
  min-height: var(--tap-min);
  padding-block: var(--space-3);
  color: var(--ink-soft);
  cursor: pointer;
}

.sources ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.sources a {
  display: flex;
  align-items: center;
  min-height: var(--tap-min);
  color: var(--ion-color-primary);
}
</style>
