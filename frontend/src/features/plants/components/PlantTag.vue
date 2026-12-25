<template>
  <header class="tag">
    <div class="tag-text">
      <h1 class="tag-name break-words">{{ name }}</h1>
      <p class="tag-species break-words">{{ species || t("plant.species_unknown") }}</p>
    </div>
    <visibility-chip :is-public="isPublic" />
  </header>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import VisibilityChip from "@/shared/components/ui/VisibilityChip.vue";

/** The plant's painted tag: name in the display face, species and visibility. */
export default defineComponent({
  name: "PlantTag",
  components: { VisibilityChip },
  props: {
    name: { type: String, required: true },
    species: { type: String as PropType<string | null>, default: null },
    isPublic: { type: Boolean, default: false },
  },
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.tag {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-md) var(--radius-lg) var(--radius-lg) var(--radius-md);
  background: var(--leaf-wash);
  color: var(--ion-text-color);
  box-shadow: var(--shadow-card);
}

.tag-text {
  min-width: 0;
}

.tag-name {
  font-size: var(--text-xl);
  hyphens: manual;
}

.tag-species {
  margin: var(--space-1) 0 0;
  font-style: italic;
  color: var(--ink-soft);
}

.chip {
  justify-self: start;
}

@media (min-width: 900px) {
  .tag {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }

  .tag-name {
    font-size: var(--text-2xl);
  }
}
</style>
