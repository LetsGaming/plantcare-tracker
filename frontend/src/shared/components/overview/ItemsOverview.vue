<template>
  <ion-content ref="contentRef" :scroll-events="true" @ionScroll="handleScroll($event)">
    <ion-refresher slot="fixed" @ionRefresh="handleRefresh($event)">
      <ion-refresher-content
        :pulling-icon="chevronDown"
        :pulling-text="t('pullToRefresh.pull')"
        refreshing-spinner="circles"
        :refreshing-text="t('pullToRefresh.refreshing')"
      />
    </ion-refresher>

    <scroll-top-button v-if="showScrollTop" @press="scrollToTop" />

    <div class="overview">
      <div v-if="showSearch" class="search-row">
        <search-bar
          ref="search"
          class="search-field"
          :placeholder="t('search.placeholder')"
          @search="onSearch"
        />
        <icon-button
          :icon="refreshIcon"
          :label="t('a11y.refresh')"
          :disabled="isRefreshing"
          class="refresh-action"
          @press="manualRefresh"
        />
      </div>

      <refresh-error-banner
        v-if="refreshFailed && sourceItems.length"
        :busy="isRefreshing || isLoading"
        @retry="$emit('retry')"
      />

      <slot name="filters" />

      <overview-count-row
        v-if="sourceItems.length && (showCount || $slots['count-actions'])"
        :show-count="showCount"
        :count="itemCount"
        :new-in-view="newInView"
        :visible-count="filteredItems.length"
      >
        <template #count-note>
          <slot name="count-note" />
        </template>
        <template #count-actions>
          <slot
            name="count-actions"
            :new-in-view="newInView"
            :visible-count="filteredItems.length"
          />
        </template>
      </overview-count-row>

      <overview-results
        :kind="kind"
        :is-loading="isLoading"
        :has-error="hasError"
        :has-source-items="sourceItems.length > 0"
        :has-matches="filteredItems.length > 0"
        :server-query="serverSearch ? trimmedQuery : ''"
        :query="query"
        :empty-title="emptyTitle"
        :empty-message="emptyMessage"
        :empty-action-label="emptyActionLabel"
        :group-runs="groupRuns"
        :visible-items="visibleItems"
        :can-grow="canGrow"
        @retry="$emit('retry')"
        @empty-action="$emit('empty-action')"
        @clear-search="clearSearch"
        @select="navigateToItem"
        @infinite="onInfinite($event, filteredItems.length)"
      />
    </div>
  </ion-content>
</template>

<script lang="ts">
import { defineComponent, PropType, ref } from "vue";
import {
  IonContent,
  IonRefresher,
  IonRefresherContent,
  type RefresherCustomEvent,
} from "@ionic/vue";
import { chevronDownCircleOutline, reload } from "ionicons/icons";

import SearchBar from "@/shared/components/SearchBar.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import IconButton from "@/shared/components/ui/IconButton.vue";
import OverviewCountRow from "@/shared/components/overview/OverviewCountRow.vue";
import OverviewResults from "@/shared/components/overview/OverviewResults.vue";
import ScrollTopButton from "@/shared/components/overview/ScrollTopButton.vue";
import RefreshErrorBanner from "@/shared/components/RefreshErrorBanner.vue";
import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import type { PlaceholderKind } from "@/shared/components/ui/PlantPlaceholder.vue";
import { useOverviewList } from "@/shared/components/overview/useOverviewList";

export type { OverviewImage, OverviewItem } from "@/shared/components/overview/overviewItem";
export {
  WINDOW_STEP,
  filterOverviewItems,
  sortOverviewItems,
} from "@/shared/components/overview/overviewList";

/** Bivariant, so a parent can declare the id type its own items use. */
type ItemHandler = { open(id: OverviewItem["id"]): void }["open"];

export default defineComponent({
  name: "ItemsOverview",
  components: {
    SearchBar,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IconButton,
    OverviewCountRow,
    OverviewResults,
    ScrollTopButton,
    RefreshErrorBanner,
  },
  props: {
    /** View models; frozen objects let unchanged cards skip their re-render. */
    items: {
      type: Array as PropType<readonly OverviewItem[]>,
      required: true,
    },
    onItemClick: {
      type: Function as PropType<ItemHandler>,
      required: true,
    },
    onRefreshItems: {
      type: Function as PropType<() => Promise<void>>,
      required: true,
    },
    kind: {
      type: String as PropType<PlaceholderKind>,
      default: "plant",
    },
    isLoading: {
      type: Boolean,
      default: false,
    },
    hasError: {
      type: Boolean,
      default: false,
    },
    /** A refresh failed while older items stay on screen. */
    refreshFailed: {
      type: Boolean,
      default: false,
    },
    emptyTitle: {
      type: String,
      default: "",
    },
    emptyMessage: {
      type: String,
      default: "",
    },
    emptyActionLabel: {
      type: String,
      default: "",
    },
    /** Heading per `group` key of the items. Headings show only when two or more groups are in the list. */
    groupLabels: {
      type: Object as PropType<Readonly<Record<string, string>> | null>,
      default: null,
    },
    /** The parent already orders the items; keep its order instead of the default one. */
    presorted: {
      type: Boolean,
      default: false,
    },
    /** More items exist beyond `items`; reaching the end of the window emits `load-more`. */
    hasMore: {
      type: Boolean,
      default: false,
    },
    loadingMore: {
      type: Boolean,
      default: false,
    },
    /** The parent searches (and orders) on the server: no local filter, `query-change` instead. */
    serverSearch: {
      type: Boolean,
      default: false,
    },
    /** Count shown in server mode, where `items` holds only the loaded pages. */
    total: {
      type: Number as PropType<number | null>,
      default: null,
    },
    /** A change (for example a segment switch) resets the window to its first step. */
    listKey: {
      type: [String, Number],
      default: "",
    },
    /** False while the page is hidden: the list keeps its last result and recomputes on return. */
    active: {
      type: Boolean,
      default: true,
    },
  },
  emits: ["retry", "empty-action", "load-more", "query-change"],
  setup(props, { emit }) {
    const contentRef = ref<InstanceType<typeof IonContent> | null>(null);
    return { contentRef, ...useOverviewList(props, () => emit("load-more")) };
  },
  data() {
    return {
      chevronDown: chevronDownCircleOutline,
      refreshIcon: reload,
      isRefreshing: false,
      showScrollTop: false,
    };
  },
  computed: {
    showSearch(): boolean {
      return (
        this.sourceItems.length > 0 || this.query !== "" || (this.serverSearch && this.isLoading)
      );
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback || key);
    },
    handleScroll(event: CustomEvent) {
      this.showScrollTop = event.detail.scrollTop > 300;
    },
    async scrollToTop() {
      if (this.contentRef) {
        await this.contentRef.$el.scrollToTop(500);
      }
    },
    handleRefresh(event: RefresherCustomEvent) {
      this.isRefreshing = true;
      this.onRefreshItems().finally(() => {
        event.target.complete();
        this.isRefreshing = false;
      });
    },
    manualRefresh() {
      this.isRefreshing = true;
      this.onRefreshItems().finally(() => {
        this.isRefreshing = false;
      });
    },
    onSearch(query: string) {
      if (query === this.query) return;
      const previous = this.trimmedQuery;
      this.query = query;
      this.resetWindow();
      if (this.serverSearch && this.trimmedQuery !== previous) {
        this.$emit("query-change", { q: this.trimmedQuery });
      }
    },
    clearSearch() {
      (this.$refs.search as InstanceType<typeof SearchBar> | undefined)?.clearSearch();
    },
    navigateToItem(id: number | string) {
      if (typeof id !== "number" && typeof id !== "string") {
        console.warn("Invalid item id type:", id);
        return;
      }
      this.onItemClick(id);
    },
  },
});
</script>

<style scoped>
ion-content {
  --padding-top: 0;
  --padding-bottom: 0;
  --background: var(--ion-background-color);
}

/* Vertical clipping keeps the shadow bleed of the last card row (ItemsGrid) from adding scroll
   space below the bottom padding. */
.overview {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  overflow-y: clip;
}

.search-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.search-field {
  flex: 1;
}
</style>
