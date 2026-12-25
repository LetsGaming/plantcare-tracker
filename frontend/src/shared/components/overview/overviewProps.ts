import type { PropType } from "vue";
import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import type { PlaceholderKind } from "@/shared/components/ui/PlantPlaceholder.vue";

/** Bivariant, so a parent can declare the id type its own items use. */
type ItemHandler = { open(id: OverviewItem["id"]): void }["open"];

export const overviewProps = {
  items: {
    type: Array as PropType<readonly OverviewItem[]>,
    required: true as const,
  },
  onItemClick: {
    type: Function as PropType<ItemHandler>,
    required: true as const,
  },
  onRefreshItems: {
    type: Function as PropType<() => Promise<void>>,
    required: true as const,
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
  groupLabels: {
    type: Object as PropType<Readonly<Record<string, string>> | null>,
    default: null,
  },
  presorted: {
    type: Boolean,
    default: false,
  },
  hasMore: {
    type: Boolean,
    default: false,
  },
  loadingMore: {
    type: Boolean,
    default: false,
  },
  serverSearch: {
    type: Boolean,
    default: false,
  },
  total: {
    type: Number as PropType<number | null>,
    default: null,
  },
  listKey: {
    type: [String, Number],
    default: "",
  },
  active: {
    type: Boolean,
    default: true,
  },
};
