<template>
  <section class="nature" :aria-labelledby="headingId">
    <h3 :id="headingId" class="nature-title">{{ t("care.nature.title") }}</h3>
    <p class="nature-note">{{ t("care.nature.not_indoor") }}</p>

    <dl class="facts">
      <template v-for="fact in facts" :key="fact.label">
        <dt>{{ t(fact.label) }}</dt>
        <dd>{{ fact.value }}</dd>
      </template>
    </dl>

    <p v-if="basis" class="nature-note">{{ basis }}</p>

    <ul v-if="attribution.length > 0" class="attribution">
      <li v-for="source in attribution" :key="source.name">
        <a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.name }}</a>
        ({{ source.license }}). <span class="break-words">{{ source.citation }}</span>
      </li>
    </ul>
  </section>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { lifeformText } from "@/features/plants/utils/lifeform";
import localizationService from "@/shared/services/general/LocalizationService";
import type { CareAttribution, CareNature } from "@/features/plants/types/care";

let natureCount = 0;

export default defineComponent({
  name: "CareNature",
  props: {
    nature: { type: Object as PropType<CareNature>, required: true },
    attribution: { type: Array as PropType<CareAttribution[]>, required: true },
    genus: { type: String, required: true },
  },
  data() {
    return { headingId: `care-nature-${++natureCount}` };
  },
  computed: {
    facts(): { label: string; value: string }[] {
      const { family, lifeform, areas, climate, tempC, humidity } = this.nature;
      return [
        { label: "care.nature.family", value: family },
        { label: "care.nature.lifeform", value: lifeform && this.lifeform(lifeform) },
        { label: "care.nature.areas", value: areas?.join(", ") },
        { label: "care.nature.climate", value: climate && this.term("climate", climate) },
        { label: "care.nature.temperature", value: tempC && this.range(tempC, "°C") },
        { label: "care.nature.humidity", value: humidity && this.range(humidity, "%") },
      ].filter((fact): fact is { label: string; value: string } => !!fact.value);
    },
    basis(): string {
      const { scope, records, speciesCount } = this.nature;
      if (scope === null) return "";
      if (scope === "species")
        return this.t("care.nature.basis_species", { records: records ?? 0 });
      return this.t("care.nature.basis_genus", {
        species: speciesCount ?? 0,
        records: records ?? 0,
        genus: this.genus,
      });
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    range([min, max]: [number, number], unit: string): string {
      return this.t("care.range", { min, max, unit });
    },
    lifeform(value: string): string {
      const whole = this.term("lifeform", value);
      return whole === value ? lifeformText(value) : whole;
    },
    /** Kew's English terms; one without a translation is shown as it is. */
    term(kind: "climate" | "lifeform", value: string): string {
      const key = `care.${kind}.${value.replace(/ /g, "_")}`;
      const translated = localizationService.t(key, undefined, key);
      return translated === key ? value : translated;
    },
  },
});
</script>

<style scoped>
.nature {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}

.nature-title {
  margin: 0;
  font-size: var(--text-md);
}

.nature-note {
  margin: 0;
  color: var(--ink-soft);
  font-size: var(--text-xs);
}

.facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-1) var(--space-3);
  margin: 0;
  font-size: var(--text-sm);
}

.facts dt {
  color: var(--ink-soft);
}

.facts dd {
  margin: 0;
}

.attribution {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  color: var(--ink-soft);
  font-size: var(--text-xs);
  list-style: none;
}

.attribution a {
  color: var(--ion-color-primary);
}
</style>
