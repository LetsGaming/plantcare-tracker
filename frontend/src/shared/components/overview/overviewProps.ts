import type { PropType } from "vue";
import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import type { PlaceholderKind } from "@/shared/components/ui/PlantPlaceholder.vue";

/** Bivariant, so a parent can declare the id type its own items use. */
type ItemHandler = { open(id: OverviewItem["id"]): void }["open"];

export const overviewProps = {
  /** View models; frozen objects let unchanged cards skip their re-render. */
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
};
