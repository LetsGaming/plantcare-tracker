import { toRaw } from "vue";
import PlantMapper from "@/features/plants/mapping/PlantMapping";
import { stripUrlQuery } from "@/features/plants/utils/stripUrlQuery";
import { tzOffsetMinutes } from "@/shared/utils/localDate";
import { commitList, idIndexOf } from "@/shared/stores/optimistic";
import { type FetchPage, type PagedState } from "@/shared/stores/paged";
import { positionsOf, type ListEdit } from "@/shared/stores/journal";
import {
  editMine,
  editPublic,
  pagedFetcher,
  removing,
  replacing,
  type ListScope,
} from "@/shared/stores/scopedLists";

export const BASE_ENDPOINT = "/plants";
export const RESOURCE_KEY = "plants.title";
const DETAILS_LIMIT = 20;

export interface PlantLists {
  mine: PagedState<PlantView>;
  public: PagedState<PlantView>;
  details: PlantView[];
}

const carryImages = (item: PlantView, known: PlantView | undefined): PlantView =>
  item.images ||
  !known?.images ||
  known.imageCount !== item.imageCount ||
  stripUrlQuery(known.cover?.url) !== stripUrlQuery(item.cover?.url)
    ? item
    : Object.freeze({ ...item, images: known.images });

export const fetchScope = (scope: ListScope, target: PagedState<PlantView>): FetchPage<PlantView> =>
  pagedFetcher<APIPlantListItem, PlantView>({
    endpoint: BASE_ENDPOINT,
    resourceKey: RESOURCE_KEY,
    map: PlantMapper.mapListItem,
    extra: () =>
      scope === "mine"
        ? { scope, tz_offset: tzOffsetMinutes() }
        : ({ scope } as Record<string, string>),
    finish: (items) => {
      const known = idIndexOf(target.items);
      return items.map((item) => carryImages(item, known.get(item.id)));
    },
  });

export const applying =
  (summaries: ReadonlyMap<number, WateringSummary | null>): ListEdit<PlantView> =>
  (list) => {
    const raw = toRaw(list) as readonly PlantView[];
    const positions = positionsOf(raw);
    let next: PlantView[] | null = null;
    for (const [id, summary] of summaries) {
      const at = positions.get(id);
      if (at === undefined) continue;
      next ??= raw.slice();
      next[at] = PlantMapper.withWatering(raw[at], summary);
    }
    return next;
  };

export const patchingSubstrate =
  (substrateId: number, name: string | null): ListEdit<PlantView> =>
  (list) => {
    const raw = toRaw(list) as readonly PlantView[];
    let next: PlantView[] | null = null;
    raw.forEach((plant, at) => {
      if (plant.substrate?.id !== substrateId) return;
      if (name !== null && plant.substrate.name === name) return;
      next ??= raw.slice();
      next[at] = Object.freeze({
        ...plant,
        substrate: name === null ? null : Object.freeze({ id: substrateId, name }),
      });
    });
    return next;
  };

export const editDetails = (lists: PlantLists, edit: ListEdit<PlantView>): void => {
  const next = edit(lists.details);
  if (next) lists.details = commitList(next);
};

export const editEverywhere = (lists: PlantLists, edit: ListEdit<PlantView>): void => {
  editMine(lists.mine, edit);
  editPublic(lists.public, edit);
  editDetails(lists, edit);
};

/** Puts a freshly fetched plant wherever it already is, or among the details when it is in no list. */
export const mergeFetched = (lists: PlantLists, plant: PlantView): void => {
  const known =
    idIndexOf(lists.mine.items).has(plant.id) || idIndexOf(lists.public.items).has(plant.id);
  editEverywhere(lists, replacing(plant));
  if (known) {
    editDetails(lists, removing(plant.id));
    return;
  }
  const next = [...lists.details.filter((item) => item.id !== plant.id), plant];
  lists.details = commitList(next.length > DETAILS_LIMIT ? next.slice(-DETAILS_LIMIT) : next);
};

/** The details list is least recently used first: reading a plant moves it to the end. */
export const touchDetail = (lists: PlantLists, id: number): void => {
  const held = idIndexOf(lists.details).get(id);
  if (!held || lists.details[lists.details.length - 1] === held) return;
  lists.details = commitList([...lists.details.filter((item) => item.id !== id), held]);
};
