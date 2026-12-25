import { markRaw } from "vue";
import ApiUtils from "@/shared/utils/apiUtils";
import WateringMapper from "@/features/watering/mapping/WateringMapping";
import { tzOffsetMinutes } from "@/shared/utils/localDate";
import { epoch } from "@/shared/stores/resource";
import type { ApiPage } from "@/shared/stores/paged";

export const BASE_ENDPOINT = "/watering";
export const RESOURCE_KEY = "watering.title";
export const HISTORY_PAGE_SIZE = 50;

const toSeconds = (millis: number): number => Math.floor(millis / 1000);

/** The loaded part of one plant's history, newest first. */
export interface PlantHistory {
  readonly items: readonly WateringEntry[];
  /** Cursor of the next older page; null when the whole history is loaded. */
  readonly nextCursor: string | null;
  readonly loadedAt: number;
}

export interface WriteBody {
  date?: number;
  usedFertilizer?: boolean;
  fertilizerTypeId?: number | null;
  tz_offset: number;
}

/**
 * Counts writes per plant so a first page requested before a write is requested again. Cleared
 * whenever the session changes, which also bounds its size.
 */
const writeCounts = new Map<number, number>();
let writeCountsEpoch = epoch.current();
const currentWriteCounts = (): Map<number, number> => {
  if (writeCountsEpoch !== epoch.current()) {
    writeCounts.clear();
    writeCountsEpoch = epoch.current();
  }
  return writeCounts;
};
export const writeCount = (plantId: number): number => currentWriteCounts().get(plantId) ?? 0;
export const noteWrite = (plantId: number): void => {
  currentWriteCounts().set(plantId, writeCount(plantId) + 1);
};

const sortsBefore = (a: WateringEntry, b: WateringEntry): boolean =>
  a.date !== b.date ? a.date > b.date : a.id > b.id;

/**
 * A new list with the entry in its place. An entry older than everything loaded is left out while
 * older pages remain: it arrives with them. `boundary` is the oldest loaded record before the
 * operation (the stand-in for the paging cursor): an entry that sorts after everything but is not
 * older than it still belongs to the window.
 */
export const inserted = (
  items: readonly WateringEntry[],
  entry: WateringEntry,
  hasOlder: boolean,
  replacing: ReadonlySet<number>,
  boundary?: WateringEntry,
): readonly WateringEntry[] => {
  const rest = items.filter((item) => item.id !== entry.id && !replacing.has(item.id));
  const index = rest.findIndex((item) => sortsBefore(entry, item));
  if (index === -1) {
    const withinWindow = !hasOlder || (boundary !== undefined && !sortsBefore(boundary, entry));
    return withinWindow ? markRaw([...rest, entry]) : markRaw(rest);
  }
  return markRaw([...rest.slice(0, index), entry, ...rest.slice(index)]);
};

export const entryOf = (
  id: number,
  plantId: number,
  date: number,
  data: { usedFertilizer?: boolean; fertilizerTypeId?: number | null },
): WateringEntry =>
  WateringMapper.mapEntry({
    id,
    plant_id: plantId,
    date,
    used_fertilizer: data.usedFertilizer ?? false,
    fertilizer_type_id: data.fertilizerTypeId ?? null,
  });

interface HistoryPage {
  items: WateringEntry[];
  nextCursor: string | null;
}

export const fetchHistoryPage = async (
  plantId: number,
  before: string | null,
): Promise<HistoryPage> => {
  const params = new URLSearchParams({ limit: String(HISTORY_PAGE_SIZE) });
  if (before !== null) params.set("before", before);
  try {
    const page = await ApiUtils.get<ApiPage<APIWateringItem>>(
      `${BASE_ENDPOINT}/plant/${plantId}?${params}`,
    );
    return { items: WateringMapper.mapEntries(page.items), nextCursor: page.next_cursor };
  } catch (error) {
    // An unknown plant id has no history.
    if (before === null && ApiUtils.isApiError(error) && error.status === 404) {
      return { items: [], nextCursor: null };
    }
    throw error;
  }
};

export const writeBody = (data: AddWateringRecord | EditWateringRecord): WriteBody => {
  const body: WriteBody = { tz_offset: tzOffsetMinutes() };
  if (data.date !== undefined) body.date = toSeconds(data.date);
  body.usedFertilizer = data.usedFertilizer;
  body.fertilizerTypeId = data.fertilizerTypeId;
  return body;
};

export const summaryOf = (plantId: number, summary: APIWateringSummary) =>
  new Map<number, WateringSummary | null>([[plantId, WateringMapper.mapSummary(summary)]]);
