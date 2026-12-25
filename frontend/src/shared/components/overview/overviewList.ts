import type { OverviewItem } from "@/shared/components/overview/overviewItem";
import { compareText } from "@/shared/utils/intlCache";

/** Cards mounted at first and added per infinite-scroll event. */
export const WINDOW_STEP = 40;

const fallbackKeys = new WeakMap<OverviewItem, string>();

const searchKeyOf = (item: OverviewItem): string => {
  const text = item.searchText;
  if (text !== undefined) return text;
  let key = fallbackKeys.get(item);
  if (key === undefined) {
    key = `${item.name}\n${item.description ?? ""}`.toLowerCase();
    fallbackKeys.set(item, key);
  }
  return key;
};

/** `needle` is trimmed and lowercase; an empty needle returns `items` itself. */
export const filterOverviewItems = (
  items: readonly OverviewItem[],
  needle: string,
): readonly OverviewItem[] =>
  needle ? items.filter((item) => searchKeyOf(item).includes(needle)) : items;

/** Ascending `sortRank` first, then NEW items, then by name in the locale's order. */
export const sortOverviewItems = (
  items: readonly OverviewItem[],
  locale: string,
): readonly OverviewItem[] => {
  const byName = compareText(locale);
  return [...items].sort((a, b) => {
    const rankDelta = (a.sortRank ?? 0) - (b.sortRank ?? 0);
    if (rankDelta !== 0) return rankDelta;
    if (a.isNew && !b.isNew) return -1;
    if (!a.isNew && b.isNew) return 1;
    return byName(a.name, b.name);
  });
};

export interface GroupRun {
  key: string;
  label: string;
  count: number;
  items: readonly OverviewItem[];
}

/** Headed runs of adjacent cards, or null when the list shows as one grid. */
export const toGroupRuns = (
  filtered: readonly OverviewItem[],
  visible: readonly OverviewItem[],
  labels: Readonly<Record<string, string>> | null,
): readonly GroupRun[] | null => {
  if (!labels) return null;
  const counts = new Map<string, number>();
  for (const item of filtered) {
    if (item.group !== undefined && item.group in labels) {
      counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
    }
  }
  if (counts.size < 2) return null;
  const runs: { key: string; label: string; count: number; items: OverviewItem[] }[] = [];
  for (const item of visible) {
    const group = item.group !== undefined && item.group in labels ? item.group : "";
    const last = runs[runs.length - 1];
    if (last && last.key.startsWith(`${group}:`)) last.items.push(item);
    else {
      runs.push({
        key: `${group}:${runs.length}`,
        label: group ? labels[group] : "",
        count: counts.get(group) ?? 0,
        items: [item],
      });
    }
  }
  return runs;
};
