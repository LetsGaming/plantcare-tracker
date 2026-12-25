<template>
  <state-block
    v-if="isLoading && !hasSourceItems"
    kind="loading"
    :title="t('state.loading')"
    :skeletons="6"
  />

  <state-block
    v-else-if="hasError && !hasSourceItems"
    kind="error"
    :placeholder-kind="kind"
    :title="t('state.error_title')"
    :message="t('state.error_message')"
    :action-label="t('state.retry')"
    @action="$emit('retry')"
  />

  <state-block
    v-else-if="!hasSourceItems && !serverQuery"
    kind="empty"
    :placeholder-kind="kind"
    :title="emptyTitle || t('overview.no_entries')"
    :message="emptyMessage"
    :action-label="emptyActionLabel"
    @action="$emit('empty-action')"
  />

  <state-block
    v-else-if="!hasMatches"
    kind="empty"
    :placeholder-kind="kind"
    :title="t('state.no_results_title', { query })"
    :message="t('state.no_results_message')"
    :action-label="t('state.clear_search')"
    @action="$emit('clear-search')"
  />

  <template v-else>
    <template v-if="groupRuns">
      <section v-for="run in groupRuns" :key="run.key" class="group">
        <h2 v-if="run.label" class="group-title">
          {{ run.label }}
          <span class="group-count">{{ run.count }}</span>
        </h2>
        <items-grid :items="run.items" :kind="kind" @select="$emit('select', $event)" />
      </section>
    </template>
    <items-grid v-else :items="visibleItems" :kind="kind" @select="$emit('select', $event)" />
    <ion-infinite-scroll :disabled="!canGrow" @ionInfinite="$emit('infinite', $event)">
      <ion-infinite-scroll-content :loading-text="t('list.loading_more')" />
    </ion-infinite-scroll>
  </template>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonInfiniteScroll, IonInfiniteScrollContent } from "@ionic/vue";

import StateBlock from "@/shared/components/ui/StateBlock.vue";
import ItemsGrid from "@/shared/components/overview/ItemsGrid.vue";
import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import type { GroupRun } from "@/shared/components/overview/overviewList";
import type { PlaceholderKind } from "@/shared/components/ui/PlantPlaceholder.vue";
import localizationService from "@/shared/services/general/LocalizationService";

/** What sits below the filters: the loading, error or empty state, or the cards. */
export default defineComponent({
  name: "OverviewResults",
  components: { IonInfiniteScroll, IonInfiniteScrollContent, StateBlock, ItemsGrid },
  props: {
    kind: { type: String as PropType<PlaceholderKind>, required: true },
    isLoading: { type: Boolean, required: true },
    hasError: { type: Boolean, required: true },
    hasSourceItems: { type: Boolean, required: true },
    hasMatches: { type: Boolean, required: true },
    /** The search the server answers; with one, an empty list means no results. */
    serverQuery: { type: String, required: true },
    query: { type: String, required: true },
    emptyTitle: { type: String, required: true },
    emptyMessage: { type: String, required: true },
    emptyActionLabel: { type: String, required: true },
    groupRuns: { type: Array as PropType<readonly GroupRun[] | null>, default: null },
    visibleItems: { type: Array as PropType<readonly OverviewItem[]>, required: true },
    canGrow: { type: Boolean, required: true },
  },
  emits: ["retry", "empty-action", "clear-search", "select", "infinite"],
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.group-title {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  font-family: var(--font-display);
  font-size: var(--text-md);
  color: var(--ion-text-color);
}

.group-count {
  font-family: var(--ion-font-family);
  font-size: var(--text-sm);
  font-weight: 400;
  color: var(--ink-soft);
}
</style>
