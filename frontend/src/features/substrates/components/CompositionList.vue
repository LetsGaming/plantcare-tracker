<template>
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
              params: { id: item.id, public: isPublic ? '1' : '0' },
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
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import SearchBar from "@/shared/components/SearchBar.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import Utils from "@/shared/utils/utils";
import { finenessLabel, partsLabel } from "@/shared/utils/enumLabels";

const SEARCH_THRESHOLD = 5;
/** Below this the list is as short as its summary, so it is never collapsed. */
const COLLAPSE_THRESHOLD = 3;
const SUMMARY_NAMES = 2;

export interface CompositionRow extends SubstrateComponentView {
  colorIndex: number;
  percent: string;
  percentShort: string;
  share: number;
}

export default defineComponent({
  name: "CompositionList",
  components: { SearchBar },
  props: {
    components: { type: Array as PropType<CompositionRow[]>, required: true },
    isPublic: { type: Boolean, default: false },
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
  },
  methods: {
    finenessLabel,
    partsLabel,
    filterComponents(query: string) {
      this.query = query;
    },
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars);
    },
  },
});
</script>

<style scoped>
.list-column,
.list-body {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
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

.no-matches {
  margin: 0;
  color: var(--ink-soft);
}
</style>
