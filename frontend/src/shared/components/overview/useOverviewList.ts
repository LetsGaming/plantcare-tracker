import { computed, markRaw, ref } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";
import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import {
  filterOverviewItems,
  sortOverviewItems,
  toGroupRuns,
} from "@/shared/components/overview/overviewList";
import { useListWindow } from "@/shared/components/overview/useListWindow";

interface OverviewListProps {
  readonly items: readonly OverviewItem[];
  readonly presorted: boolean;
  readonly serverSearch: boolean;
  readonly total: number | null;
  readonly groupLabels: Readonly<Record<string, string>> | null;
  readonly active: boolean;
  readonly listKey: string | number;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
}

interface Memo {
  items: readonly OverviewItem[];
  filtered: readonly OverviewItem[];
}

/** Writes into the non-reactive memo that keeps the last result while the page is hidden. */
const remember = <K extends keyof Memo>(memo: Memo, key: K, value: Memo[K]): void => {
  memo[key] = value;
};

/** The searched, ordered, windowed and grouped view of the items an overview shows. */
export const useOverviewList = (props: OverviewListProps, loadMore: () => void) => {
  const query = ref("");
  const { windowSize, resetWindow, onInfinite } = useListWindow(props, loadMore);
  const memo = markRaw<Memo>({ items: props.items, filtered: props.items });

  const trimmedQuery = computed(() => query.value.trim());
  const sourceItems = computed(() => {
    if (!props.active) return memo.items;
    remember(memo, "items", props.items);
    return props.items;
  });
  const sortedItems = computed(() => {
    if (props.presorted) return sourceItems.value;
    return sortOverviewItems(sourceItems.value, localizationService.getLocale());
  });
  const filteredItems = computed(() => {
    if (!props.active) return memo.filtered;
    const filtered = props.serverSearch
      ? sourceItems.value
      : filterOverviewItems(sortedItems.value, trimmedQuery.value.toLowerCase());
    remember(memo, "filtered", filtered);
    return filtered;
  });
  const visibleItems = computed(() => {
    const filtered = filteredItems.value;
    return filtered.length > windowSize.value ? filtered.slice(0, windowSize.value) : filtered;
  });
  const groupRuns = computed(() =>
    toGroupRuns(filteredItems.value, visibleItems.value, props.groupLabels),
  );
  const canGrow = computed(() => windowSize.value < filteredItems.value.length || props.hasMore);
  /** Group headings carry their own counts, so the total would say the same thing twice. */
  const showCount = computed(() => {
    const headed = groupRuns.value?.some((run) => run.label) ?? false;
    return !headed || trimmedQuery.value !== "";
  });
  const itemCount = computed(() =>
    props.serverSearch && props.total !== null ? props.total : filteredItems.value.length,
  );
  const newInView = computed(() => {
    let count = 0;
    for (const item of filteredItems.value) if (item.isNew) count++;
    return count;
  });

  return {
    query,
    trimmedQuery,
    sourceItems,
    filteredItems,
    visibleItems,
    groupRuns,
    canGrow,
    showCount,
    itemCount,
    newInView,
    resetWindow,
    onInfinite,
  };
};
