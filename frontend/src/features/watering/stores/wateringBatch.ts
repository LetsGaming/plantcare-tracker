import ApiUtils from "@/shared/utils/apiUtils";
import WateringMapper from "@/features/watering/mapping/WateringMapping";
import { handleRequest, withoutErrorToasts } from "@/shared/utils/requestFeedback";
import { tzOffsetMinutes } from "@/shared/utils/localDate";
import { isTimeout } from "@/shared/utils/requestErrors";
import { epoch } from "@/shared/stores/resource";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { BASE_ENDPOINT, RESOURCE_KEY, noteWrite } from "@/features/watering/stores/wateringWindow";

const BATCH_LIMIT = 200;

/** What the batch writes need from the watering store. */
export interface BatchWindows {
  applyEntry(plantId: number, entry: WateringEntry): void;
  dropEntries(recordIds: number[]): void;
  refetchPlants(plantIds: number[]): Promise<void>;
  deleteChunks(recordIds: number[]): Promise<void>;
}

const chunked = <T>(items: T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / BATCH_LIMIT) }, (_, i) =>
    items.slice(i * BATCH_LIMIT, (i + 1) * BATCH_LIMIT),
  );

/**
 * Logs one watering per entry, in requests of at most `BATCH_LIMIT`; resolves with the new
 * record ids. If a request fails, the records created so far are deleted again.
 */
export async function createWateringBatch(
  store: BatchWindows,
  entries: WateringBatchEntry[],
): Promise<number[]> {
  const isCurrent = epoch.guard();
  const ids: number[] = [];
  try {
    for (const chunk of chunked(entries)) {
      const created = await handleRequest(
        ApiUtils.post<
          { entries: WateringBatchEntry[]; tz_offset: number },
          APIWateringBatchResponse
        >(`${BASE_ENDPOINT}/batch`, { entries: chunk, tz_offset: tzOffsetMinutes() }),
        RESOURCE_KEY,
        "watering.add",
      );
      ids.push(...created.records.map((record) => record.id));
      if (!isCurrent()) return ids;
      for (const record of created.records) {
        noteWrite(record.plant_id);
        store.applyEntry(record.plant_id, WateringMapper.mapEntry(record));
      }
      usePlantsStore().applySummaries(WateringMapper.mapSummaries(created.summaries));
    }
  } catch (error) {
    if (isCurrent() && isTimeout(error)) {
      // The timed-out chunk may have been applied, so deleting would guess wrong.
      try {
        await store.refetchPlants(entries.map((entry) => entry.plantId));
      } catch (refetchError) {
        console.error("Reloading after a timed-out watering batch failed:", refetchError);
      }
    } else if (isCurrent()) {
      try {
        await withoutErrorToasts(() => store.deleteChunks(ids));
      } catch (rollbackError) {
        console.error("Rolling back the watering batch failed:", rollbackError);
      }
    }
    throw error;
  }
  return ids;
}

export async function deleteWateringBatch(
  store: Pick<BatchWindows, "dropEntries">,
  recordIds: number[],
): Promise<void> {
  const isCurrent = epoch.guard();
  for (const chunk of chunked(recordIds)) {
    const response = await handleRequest(
      ApiUtils.post<{ ids: number[]; tz_offset: number }, APIWateringBatchDeleteResponse>(
        `${BASE_ENDPOINT}/batch/delete`,
        { ids: chunk, tz_offset: tzOffsetMinutes() },
      ),
      RESOURCE_KEY,
      "watering.delete",
    );
    if (!isCurrent()) return;
    store.dropEntries(chunk);
    usePlantsStore().applySummaries(WateringMapper.mapSummaries(response.summaries));
  }
}
