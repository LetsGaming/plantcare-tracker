<template>
  <section v-if="substrate" class="composition" aria-labelledby="composition-heading">
    <h2 id="composition-heading" class="section-title">
      {{ showName ? t("plant.field.substrate") : t("subdetail.composition") }}
    </h2>
    <router-link
      v-if="showName"
      class="substrate-name"
      :to="{
        name: 'substrate-details',
        params: { id: substrate.id, public: substrate.isPublic ? '1' : '0' },
      }"
    >
      {{ substrate.name }}
    </router-link>

    <div v-if="components.length === 0" class="empty">
      <h3 class="empty-title">{{ t("subdetail.no_components_title") }}</h3>
      <p class="empty-message">{{ t("subdetail.no_components_message") }}</p>
    </div>

    <div v-else class="composition-grid">
      <div class="composition-pie">
        <PieChart :data="chartData" :show-legend="false" class="chart" />
      </div>
      <div class="composition-bar" role="img" :aria-label="barLabel">
        <span
          v-for="item in components"
          :key="item.id"
          class="bar-segment"
          :class="`swatch-${item.colorIndex}`"
          :style="{ width: `${item.share}%` }"
        />
      </div>

      <composition-list
        :components="components"
        :is-public="substrate.isPublic"
        :collapsible="collapsible"
      />
    </div>
  </section>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { compareText, numberFormat } from "@/shared/utils/intlCache";
import { finenessLabel } from "@/shared/utils/enumLabels";
import { seriesSlots } from "@/features/substrates/utils/seriesColors";
import CompositionList, {
  type CompositionRow,
} from "@/features/substrates/components/CompositionList.vue";

export default defineComponent({
  name: "SubstrateContainer",
  components: {
    PieChart: defineAsyncComponent(() => import("@/features/substrates/components/PieChart.vue")),
    CompositionList,
  },
  props: {
    substrate: {
      type: Object as () => SubstrateView,
    },
    /** Names the substrate and links to it, for a page that is about something else. */
    showName: { type: Boolean, default: false },
    /** Starts with the component list folded behind a summary line. */
    collapsible: { type: Boolean, default: false },
  },
  computed: {
    components(): CompositionRow[] {
      const locale = localizationService.getLocale();
      const compareNames = compareText(locale);
      const list = [...(this.substrate?.components ?? [])].sort((a, b) =>
        a.parts !== b.parts ? b.parts - a.parts : compareNames(a.name, b.name),
      );
      const total = list.reduce((sum, c) => sum + c.parts, 0);
      const formatter = numberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 0,
      });
      const slots = seriesSlots(list.length);
      return list.map((component, index) => ({
        ...component,
        colorIndex: slots[index] + 1,
        share: total > 0 ? (component.parts / total) * 100 : 0,
        percentShort: formatter.format(total > 0 ? component.parts / total : 0),
        percent: this.t("subdetail.share_value", {
          percent: formatter.format(total > 0 ? component.parts / total : 0),
        }),
      }));
    },
    barLabel(): string {
      return this.components.map((c) => `${c.name} ${c.percent}`).join(", ");
    },
    chartData(): { name: string; parts: number }[] {
      return this.components.map((component) => ({
        name: `${component.name} (${finenessLabel(component.fineness)})`,
        parts: component.parts,
      }));
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback);
    },
  },
});
</script>

<style scoped>
.composition {
  display: grid;
  gap: var(--space-4);
  container-type: inline-size;
}

.section-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
}

.composition-grid {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}

.substrate-name {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  min-height: var(--tap-min);
  margin-top: calc(var(--space-3) * -1);
  color: var(--ion-color-primary);
  font-weight: 650;
  overflow-wrap: anywhere;
}

:deep(.swatch-1) {
  background: var(--series-1);
}
:deep(.swatch-2) {
  background: var(--series-2);
}
:deep(.swatch-3) {
  background: var(--series-3);
}
:deep(.swatch-4) {
  background: var(--series-4);
}
:deep(.swatch-5) {
  background: var(--series-5);
}

.empty {
  padding: var(--space-4);
  background: var(--surface-sunken);
  border-radius: var(--radius-md);
}

.empty-title {
  margin: 0 0 var(--space-1);
  font-size: var(--text-md);
}

.empty-message {
  margin: 0;
  color: var(--ink-soft);
}

.composition-bar {
  display: none;
  height: 24px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--surface-sunken);
}

.bar-segment {
  height: 100%;
}

@media (max-width: 575px) {
  .composition-pie {
    display: none;
  }

  .composition-bar {
    display: flex;
  }
}

@container (min-width: 600px) {
  .composition-grid {
    grid-template-columns: minmax(200px, 280px) minmax(0, 1fr);
  }
}
</style>
