<template>
  <details v-if="sources.length > 0" class="sources">
    <summary>{{ t("care.sources", { count: sources.length }) }}</summary>
    <ul>
      <li v-for="source in sources" :key="source">
        <a :href="source" target="_blank" rel="noopener noreferrer" class="break-words">
          {{ sourceLabel(source) }}
        </a>
      </li>
    </ul>
  </details>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { sourceLabel } from "@/features/plants/utils/careText";

export default defineComponent({
  name: "CareSources",
  props: {
    sources: { type: Array as PropType<string[]>, required: true },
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
