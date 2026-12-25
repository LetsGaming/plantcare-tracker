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

      <div class="list-column">
        <template v-if="canCollapse">
          <p v-if="!expanded" class="summary">{{ summary }}</p>
          <button
            type="button"
            class="toggle"
            :aria-expanded="expanded"
            aria-controls="composition-list"
            @click="expanded = !expanded"
          >
            {{
              expanded
                ? t("subdetail.hide_components")
                : t("subdetail.show_components", { count: components.length })
            }}
          </button>
        </template>
        <div v-show="!canCollapse || expanded" id="composition-list" class="list-body">
          <SearchBar
            v-if="components.length > SEARCH_THRESHOLD"
            :placeholder="t('component.search.placeholder')"
            :aria-label="t('subdetail.search_label')"
            @search="filterComponents"
          />
          <ul class="component-list">
            <li v-for="item in visibleComponents" :key="item.id" class="component-row">
              <span class="swatch" :class="`swatch-${item.colorIndex}`" aria-hidden="true" />
              <router-link
                class="component-link"
                :to="{
                  name: 'component-details',
                  params: { id: item.id, public: substrate.isPublic ? '1' : '0' },
                }"
              >
                <span class="component-name">{{ item.name }}</span>
                <span class="component-fineness">{{ finenessLabel(item.fineness) }}</span>
              </router-link>
              <span class="component-amount">
                <span class="amount-parts">{{ partsLabel(item.parts) }}</span>
                <span class="amount-share">{{ item.percent }}</span>
              </span>
            </li>
          </ul>
          <p v-if="visibleComponents.length === 0" class="no-matches">
            {{ t("subdetail.no_matches") }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent } from "vue";
import SearchBar from "@/shared/components/SearchBar.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { compareText, numberFormat } from "@/shared/utils/intlCache";
import Utils from "@/shared/utils/utils";
import { finenessLabel, partsLabel } from "@/shared/utils/enumLabels";
import { seriesSlots } from "@/features/substrates/utils/seriesColors";

const SEARCH_THRESHOLD = 5;
/** Below this the list is as short as its summary, so it is never collapsed. */
const COLLAPSE_THRESHOLD = 3;
const SUMMARY_NAMES = 2;

interface CompositionRow extends SubstrateComponentView {
  colorIndex: number;
  percent: string;
  percentShort: string;
  share: number;
}

export default defineComponent({
  name: "SubstrateContainer",
  components: {
    PieChart: defineAsyncComponent(() => import("@/features/substrates/components/PieChart.vue")),
    SearchBar,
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
  data() {
    return {
      expanded: false,
      query: "",
      SEARCH_THRESHOLD,
    };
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
    canCollapse(): boolean {
      return this.collapsible && this.components.length >= COLLAPSE_THRESHOLD;
    },
    summary(): string {
      const named = this.components
        .slice(0, SUMMARY_NAMES)
        .map((c) => `${c.name} ${c.percentShort}`);
      const rest = this.components.length - named.length;
      if (rest > 0) named.push(this.t("subdetail.summary_more", { count: rest }));
      return named.join(", ");
    },
    visibleComponents(): CompositionRow[] {
      return Utils.baseSearchFilter(this.query, this.components);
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
    finenessLabel,
    partsLabel,
    filterComponents(query: string) {
      this.query = query;
    },
    t(key: string, vars?: Record<string, any>, fallback?: string) {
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

.list-column,
.list-body {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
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

.summary {
  margin: 0;
  color: var(--ink-soft);
}

.toggle {
  justify-self: start;
  min-height: var(--tap-min);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ion-color-primary);
  font: inherit;
  font-weight: 650;
  text-align: start;
  cursor: pointer;
}

.component-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-2);
}

.component-row {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--tap-min);
  padding: var(--space-2) var(--space-3);
  background: var(--surface-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}

.swatch {
  width: 14px;
  height: 14px;
  border-radius: 4px;
}

.swatch-1 {
  background: var(--series-1);
}
.swatch-2 {
  background: var(--series-2);
}
.swatch-3 {
  background: var(--series-3);
}
.swatch-4 {
  background: var(--series-4);
}
.swatch-5 {
  background: var(--series-5);
}

.component-link {
  display: grid;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.component-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.component-fineness,
.amount-share {
  font-size: var(--text-xs);
  color: var(--ink-soft);
}

.component-amount {
  display: grid;
  justify-items: end;
  font-variant-numeric: tabular-nums;
}

.amount-parts {
  font-weight: 600;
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

.empty-message,
.no-matches {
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
