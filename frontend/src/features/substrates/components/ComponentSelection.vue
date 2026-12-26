<template>
  <section class="selection">
    <h3 class="selection-title">{{ t(title) }}</h3>
    <SearchBar :placeholder="t('component.search.placeholder')" @search="filterComponents" />

    <IonItem lines="none" class="only-selected">
      <IonCheckbox v-model="showSelectedOnly" label-placement="end" justify="start">
        {{ t("component.selection.only_selected") }}
      </IonCheckbox>
    </IonItem>

    <div class="selected-block">
      <p class="selected-count" role="status">
        {{ t("components.selected_count", { count: selectedComponentIds.length }) }}
      </p>
      <ul
        v-if="selectedComponents.length > 0"
        class="selected-chips"
        tabindex="0"
        :aria-label="t('component.selection.selected_list')"
      >
        <li v-for="component in selectedComponents" :key="component.id" class="selected-chip">
          {{ component.name }}
        </li>
      </ul>
    </div>

    <ul v-if="filteredComponents.length > 0" class="parts-list">
      <ComponentPartRow
        v-for="component in visibleComponents"
        :key="component.id"
        :component="component"
        :selected="selectedSet.has(component.id)"
        :part="selectedSet.has(component.id) ? componentParts[component.id] : undefined"
        :error="partError(component.id)"
        @toggle="toggleSelectedComponent"
        @update-part="updatePart"
        @touch="touchPart"
      />
    </ul>
    <p v-else-if="loading" class="no-matches">{{ t("state.loading") }}</p>
    <p v-else class="no-matches">{{ t("subdetail.no_matches") }}</p>

    <IonInfiniteScroll v-if="canGrow" @ionInfinite="onInfinite($event, filteredComponents.length)">
      <IonInfiniteScrollContent :loading-text="t('list.loading_more')" />
    </IonInfiniteScroll>
  </section>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonCheckbox, IonInfiniteScroll, IonInfiniteScrollContent, IonItem } from "@ionic/vue";
import { useListWindow } from "@/shared/components/overview/useListWindow";
import SearchBar from "@/shared/components/SearchBar.vue";
import ComponentPartRow from "@/features/substrates/components/ComponentPartRow.vue";
import { parsePart } from "@/features/substrates/utils/substrateParts";
import localizationService from "@/shared/services/general/LocalizationService";

interface PickableComponent {
  id: number;
  name: string;
  fineness: string;
  searchText?: string;
}

/** Rows keep the order of `components`, so ticking never moves a row. */
export default defineComponent({
  name: "ComponentSelection",
  emits: ["toggle-component", "update-part"],
  components: {
    IonCheckbox,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonItem,
    SearchBar,
    ComponentPartRow,
  },
  props: {
    title: {
      type: String,
      required: true,
    },
    components: {
      type: Array as PropType<readonly PickableComponent[]>,
      required: true,
    },
    selectedComponentIds: {
      type: Array as PropType<number[]>,
      required: true,
    },
    componentParts: {
      type: Object as PropType<Record<number, number | string>>,
      required: true,
    },
    showSelectedOnlyDefault: {
      type: Boolean,
      default: false,
    },
    /** Show part errors for every selected component, not only the ones already visited. */
    showErrors: {
      type: Boolean,
      default: false,
    },
    /** The catalogue is still loading: an empty list is not "no matches" yet. */
    loading: {
      type: Boolean,
      default: false,
    },
  },
  setup(props) {
    const catalogue = {
      get items() {
        return props.components;
      },
      listKey: "",
      hasMore: false,
      loadingMore: false,
    };
    return useListWindow(catalogue, () => {});
  },
  data() {
    return {
      searchQuery: "",
      showSelectedOnly: this.showSelectedOnlyDefault,
      touched: {} as Record<number, boolean>,
    };
  },
  computed: {
    selectedSet(): ReadonlySet<number> {
      return new Set(this.selectedComponentIds);
    },
    componentsById(): ReadonlyMap<number, PickableComponent> {
      return new Map(this.components.map((component) => [component.id, component]));
    },
    selectedComponents(): PickableComponent[] {
      const known = this.componentsById;
      return this.selectedComponentIds
        .map((id) => known.get(id))
        .filter((component): component is PickableComponent => component !== undefined);
    },
    filteredComponents(): readonly PickableComponent[] {
      const needle = this.searchQuery.trim().toLowerCase();
      let list = this.components;
      if (needle !== "") {
        list = list.filter((component) =>
          (component.searchText ?? component.name.toLowerCase()).includes(needle),
        );
      }
      if (this.showSelectedOnly) {
        const selected = this.selectedSet;
        list = list.filter((component) => selected.has(component.id));
      }
      return list;
    },
    visibleComponents(): readonly PickableComponent[] {
      return this.filteredComponents.slice(0, this.windowSize);
    },
    canGrow(): boolean {
      return this.windowSize < this.filteredComponents.length;
    },
  },
  watch: {
    searchQuery() {
      this.resetWindow();
    },
    showSelectedOnly() {
      this.resetWindow();
    },
    /** A failed save must not leave the offending amount in an unmounted row. */
    showErrors(show: boolean) {
      if (!show) return;
      const mounted = new Set(this.visibleComponents.map((component) => component.id));
      if (this.selectedComponentIds.some((id) => !mounted.has(id) && this.partError(id))) {
        this.showSelectedOnly = true;
      }
    },
  },
  methods: {
    partError(id: number): boolean {
      if (!this.selectedSet.has(id)) return false;
      if (!this.showErrors && !this.touched[id]) return false;
      return parsePart(this.componentParts[id]) === null;
    },
    toggleSelectedComponent(id: number) {
      this.$emit("toggle-component", id);
    },
    updatePart(id: number, value: string) {
      this.$emit("update-part", id, value);
    },
    touchPart(id: number) {
      this.touched[id] = true;
    },
    filterComponents(query: string) {
      this.searchQuery = query;
    },
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.selection {
  display: grid;
  gap: var(--space-3);
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
}

.selection-title {
  font-size: var(--text-lg);
}

.only-selected {
  --padding-start: 0;
}

.selected-block {
  display: grid;
  gap: var(--space-2);
}

.selected-count {
  margin: 0;
  font-weight: 650;
}

.selected-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  max-height: calc(var(--tap-min) * 3);
  overflow-y: auto;
  list-style: none;
}

.selected-chip {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--leaf-wash);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}

.parts-list {
  margin: 0;
  padding: 0;
  overflow: hidden;
  list-style: none;
  border: 1.5px solid var(--control-border);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
}

.no-matches {
  margin: 0;
  color: var(--ink-soft);
}
</style>
