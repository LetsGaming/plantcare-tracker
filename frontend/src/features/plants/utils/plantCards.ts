import { toRaw } from "vue";
import type { OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { relativeDaysText, wateringStatus } from "@/shared/utils/wateringStats";

export const THIRSTY_GROUP = "attention";
export const FINE_GROUP = "rest";

interface CachedItem {
  stamp: string;
  watering: WateringSummary | null;
  item: OverviewItem;
}

export interface CardContext {
  stamp: string;
  now: number;
  userId: number | null;
  /** The viewer's own plants by id with their summaries; only needed in the public segment. */
  owned: ReadonlyMap<number, WateringSummary | null> | null;
}

/** One overview item per plant object and render context, so an unchanged plant keeps its card props. */
const itemCache = new WeakMap<PlantView, CachedItem>();
const ownedByList = new WeakMap<object, ReadonlyMap<number, WateringSummary | null>>();

const t = (key: string, vars?: Record<string, string | number>) => localizationService.t(key, vars);

/** The viewer's plants by id, built once per list array. */
export const ownedOf = (
  list: readonly PlantView[],
): ReadonlyMap<number, WateringSummary | null> => {
  const key = toRaw(list);
  let owned = ownedByList.get(key);
  if (!owned) {
    owned = new Map(key.map((plant) => [plant.id, plant.watering]));
    ownedByList.set(key, owned);
  }
  return owned;
};

export const plantCard = (
  plant: PlantView,
  { stamp, now, userId, owned }: CardContext,
): OverviewItem => {
  const watering =
    plant.userId === userId ? (plant.watering ?? owned?.get(plant.id) ?? null) : null;
  const cached = itemCache.get(plant);
  if (cached && cached.stamp === stamp && cached.watering === watering) return cached.item;

  const item: OverviewItem = {
    id: plant.id,
    name: plant.name,
    description: plant.speciesName ?? t("plant.species_unknown"),
    imageUrl: plant.cover?.url,
    image: plant.cover,
    searchText: plant.searchText,
  };
  if (watering) {
    const status = wateringStatus(watering, now);
    item.statusLine =
      status.daysSince === null
        ? t("plantlist.never")
        : t("plantlist.watered", {
            when: relativeDaysText(status.daysSince, localizationService.getLocale()),
          });
    item.statusTone = status.tone;
    item.statusLabel = status.tone === "ok" ? undefined : t(`plantlist.${status.tone}`);
    item.sortRank = status.rank;
    item.group = status.tone === "ok" ? FINE_GROUP : THIRSTY_GROUP;
  }
  itemCache.set(plant, { stamp, watering, item: Object.freeze(item) });
  return item;
};
