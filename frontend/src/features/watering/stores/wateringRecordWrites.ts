import ApiUtils from "@/shared/utils/apiUtils";
import WateringMapper from "@/features/watering/mapping/WateringMapping";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { tzOffsetMinutes } from "@/shared/utils/localDate";
import { optimisticWrite } from "@/shared/stores/optimistic";
import { epoch } from "@/shared/stores/resource";
import { usePlantsStore } from "@/features/plants/stores/plants";
import {
  BASE_ENDPOINT,
  RESOURCE_KEY,
  entryOf,
  noteWrite,
  summaryOf,
  writeBody,
  type WriteBody,
} from "@/features/watering/stores/wateringWindow";

/** What the single record writes need from the watering store. */
export interface RecordWindows {
  applyEntry(
    plantId: number,
    entry: WateringEntry,
    replacing?: number[],
    boundary?: WateringEntry,
  ): void;
  dropEntries(recordIds: number[]): void;
  refetchPlants(plantIds: number[]): Promise<void>;
  windowPosition(
    plantId: number,
    recordId: number,
  ): { existing?: WateringEntry; boundary?: WateringEntry };
}

let tempSeq = 0;

/** Adds a record (optimistic); resolves with the server record. */
export async function addWateringRecord(
  store: RecordWindows,
  plantId: number,
  data: AddWateringRecord,
): Promise<WateringEntry> {
  const optimistic = entryOf(-++tempSeq, plantId, data.date ?? Date.now(), data);
  const response = await optimisticWrite({
    isCurrent: epoch.guard(),
    paint: () => {
      noteWrite(plantId);
      store.applyEntry(plantId, optimistic);
    },
    request: () =>
      handleRequest(
        ApiUtils.post<WriteBody, APIWateringRecordResponse>(
          `${BASE_ENDPOINT}/${plantId}`,
          writeBody(data),
        ),
        RESOURCE_KEY,
        "watering.add",
      ),
    commit: (saved) => {
      store.applyEntry(plantId, WateringMapper.mapEntry(saved.record), [optimistic.id]);
      usePlantsStore().applySummaries(summaryOf(plantId, saved.summary));
    },
    rollback: () => store.dropEntries([optimistic.id]),
    onIndeterminate: () => store.refetchPlants([plantId]),
  });
  return WateringMapper.mapEntry(response.record);
}

/** Edits a record (optimistic); the previous state returns if the request fails. */
export async function editWateringRecord(
  store: RecordWindows,
  plantId: number,
  recordId: number,
  data: EditWateringRecord,
): Promise<WateringEntry> {
  const { existing, boundary } = store.windowPosition(plantId, recordId);
  const response = await optimisticWrite({
    isCurrent: epoch.guard(),
    paint: () => {
      noteWrite(plantId);
      if (existing) {
        store.applyEntry(
          plantId,
          entryOf(recordId, plantId, data.date ?? existing.date, data),
          [],
          boundary,
        );
      }
    },
    request: () =>
      handleRequest(
        ApiUtils.patch<WriteBody, APIWateringRecordResponse>(
          `${BASE_ENDPOINT}/${recordId}`,
          writeBody(data),
        ),
        RESOURCE_KEY,
        "watering.update",
      ),
    commit: (saved) => {
      store.applyEntry(plantId, WateringMapper.mapEntry(saved.record), [], boundary);
      usePlantsStore().applySummaries(summaryOf(plantId, saved.summary));
    },
    rollback: () => {
      if (existing) store.applyEntry(plantId, existing, [], boundary);
    },
    onIndeterminate: () => store.refetchPlants([plantId]),
  });
  return WateringMapper.mapEntry(response.record);
}

/** Deletes a record (optimistic); it returns to its position if the request fails. */
export async function deleteWateringRecord(
  store: RecordWindows,
  plantId: number,
  recordId: number,
): Promise<void> {
  const { existing, boundary } = store.windowPosition(plantId, recordId);
  await optimisticWrite({
    isCurrent: epoch.guard(),
    paint: () => {
      noteWrite(plantId);
      store.dropEntries([recordId]);
    },
    request: () =>
      handleRequest(
        ApiUtils.delete<APIWateringDeleteResponse>(
          `${BASE_ENDPOINT}/${recordId}?tz_offset=${tzOffsetMinutes()}`,
        ),
        RESOURCE_KEY,
        "watering.delete",
      ),
    commit: (response) => usePlantsStore().applySummaries(summaryOf(plantId, response.summary)),
    rollback: () => {
      if (existing) store.applyEntry(plantId, existing, [], boundary);
    },
    onIndeterminate: () => store.refetchPlants([plantId]),
  });
}
