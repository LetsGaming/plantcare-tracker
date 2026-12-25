/**
 * stores/watering.ts
 *
 * Watering history of the plants being looked at, and the global list of
 * fertilizer types.
 *
 * Plant lists carry a watering summary of their own (features/plants/stores/plants.ts), so the
 * history is only loaded for a plant that is opened: its newest 50 records,
 * then older pages on request. Histories live in an LRU of 20 plants and are
 * not persisted.
 *
 * ## V2 API endpoints used
 *
 * | Method | Path                         | Purpose                             |
 * |--------|------------------------------|-------------------------------------|
 * | GET    | /watering/plant/:plantId     | One page of a plant's records       |
 * | GET    | /watering/fertilizer-types   | Fertilizer types                    |
 * | POST   | /watering/:plantId           | Add a record                        |
 * | PATCH  | /watering/:recordId          | Edit a record                       |
 * | DELETE | /watering/:recordId          | Delete a record                     |
 * | POST   | /watering/batch              | Add records for many plants         |
 * | POST   | /watering/batch/delete       | Delete many records                 |
 *
 * Every write answers with the changed records and the plants' new summaries.
 * They are applied to the loaded windows and to the plants store; histories
 * are never refetched after a write. Single writes are optimistic and only
 * their own record is rolled back on failure.
 */

import { markRaw, toRaw } from "vue";
import { defineStore } from "pinia";
import ApiUtils from "@/shared/utils/apiUtils";
import WateringMapper from "@/features/watering/mapping/WateringMapping";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { coalesced, isStale } from "@/shared/stores/resource";
import { usePlantsStore } from "@/features/plants/stores/plants";
import {
  BASE_ENDPOINT,
  RESOURCE_KEY,
  fetchHistoryPage,
  inserted,
  noteWrite,
  writeCount,
  type PlantHistory,
} from "@/features/watering/stores/wateringWindow";
import {
  addWateringRecord,
  deleteWateringRecord,
  editWateringRecord,
} from "@/features/watering/stores/wateringRecordWrites";
import { createWateringBatch, deleteWateringBatch } from "@/features/watering/stores/wateringBatch";

export type { PlantHistory };

export const HISTORY_CACHE_SIZE = 20;

const EMPTY_ENTRIES: readonly WateringEntry[] = Object.freeze([]);

const MAX_FIRST_PAGE_RETRIES = 2;

export const useWateringStore = defineStore("watering", {
  state: () => ({
    /** Loaded history windows by plant id; a missing key means "not loaded". Not persisted. */
    byPlantId: {} as Record<number, PlantHistory>,
    /** Plant ids in `byPlantId`, least recently used first. */
    order: [] as number[],
    fertilizerTypes: [] as FertilizerType[],
    typesFetchedAt: null as number | null,
  }),

  persist: {
    entries: [
      {
        key: "fertilizer_types_data",
        pick: (state) => state.fertilizerTypes,
        timestamp: (state) => state.typesFetchedAt,
        dirtyOn: ["ensureFertilizerTypes"],
        version: (state) => state.typesFetchedAt,
        apply: (state, data: FertilizerType[], timestamp) => {
          state.fertilizerTypes = data;
          state.typesFetchedAt = timestamp;
        },
      },
    ],
  },

  getters: {
    /** The loaded newest-first window of one plant; empty when not loaded. */
    recordsFor:
      (state) =>
      (plantId: number): readonly WateringEntry[] =>
        state.byPlantId[plantId]?.items ?? EMPTY_ENTRIES,
    isLoaded:
      (state) =>
      (plantId: number): boolean =>
        !!state.byPlantId[plantId],
    hasOlder:
      (state) =>
      (plantId: number): boolean =>
        (state.byPlantId[plantId]?.nextCursor ?? null) !== null,
    isFresh:
      (state) =>
      (plantId: number): boolean =>
        !!state.byPlantId[plantId] && !isStale(state.byPlantId[plantId].loadedAt),
  },

  actions: {
    /** Loads the newest page of one plant's history unless it is in memory and fresh. */
    ensureRecords(plantId: number, { force = false }: { force?: boolean } = {}): Promise<void> {
      if (!force && this.isFresh(plantId)) {
        this.touch(plantId);
        return Promise.resolve();
      }
      return coalesced(this, `records:${plantId}`, async (isCurrent) => {
        const request = () => handleRequest(fetchHistoryPage(plantId, null), RESOURCE_KEY);
        let seen = writeCount(plantId);
        let page = await request();
        for (
          let retry = 0;
          retry < MAX_FIRST_PAGE_RETRIES && isCurrent() && writeCount(plantId) !== seen;
          retry++
        ) {
          seen = writeCount(plantId);
          page = await request();
        }
        if (!isCurrent()) return;
        this.commitHistory(plantId, {
          items: markRaw(page.items),
          nextCursor: page.nextCursor,
          loadedAt: Date.now(),
        });
      });
    },

    /** Appends the next older page to a loaded window; no-op when everything is loaded. */
    loadOlder(plantId: number): Promise<void> {
      const cursor = this.byPlantId[plantId]?.nextCursor ?? null;
      if (cursor === null) return Promise.resolve();
      return coalesced(this, `older:${plantId}`, async (isCurrent) => {
        const page = await handleRequest(fetchHistoryPage(plantId, cursor), RESOURCE_KEY);
        if (!isCurrent()) return;
        const current = this.byPlantId[plantId];
        if (!current || current.nextCursor !== cursor) return;
        const known = new Set(current.items.map((item) => item.id));
        this.commitHistory(plantId, {
          items: markRaw([...current.items, ...page.items.filter((item) => !known.has(item.id))]),
          nextCursor: page.nextCursor,
          loadedAt: current.loadedAt,
        });
      });
    },

    /** Stores a window and makes the plant the most recently used; evicts beyond the cache size. */
    commitHistory(plantId: number, history: PlantHistory): void {
      const byPlantId = { ...toRaw(this.byPlantId), [plantId]: history };
      const order = [...toRaw(this.order).filter((id) => id !== plantId), plantId];
      while (order.length > HISTORY_CACHE_SIZE) {
        delete byPlantId[order.shift() as number];
      }
      this.byPlantId = byPlantId;
      this.order = order;
    },

    touch(plantId: number): void {
      const order = toRaw(this.order);
      if (order[order.length - 1] === plantId || !order.includes(plantId)) return;
      this.order = [...order.filter((id) => id !== plantId), plantId];
    },

    /** Loads the fertilizer types unless they are in memory and fresh. */
    ensureFertilizerTypes({ force = false }: { force?: boolean } = {}): Promise<void> {
      if (!force && this.fertilizerTypes.length > 0 && !isStale(this.typesFetchedAt)) {
        return Promise.resolve();
      }
      return coalesced(this, "types", async (isCurrent) => {
        if (!force && this.fertilizerTypes.length === 0) {
          await this.$hydrate();
          if (this.fertilizerTypes.length > 0 && !isStale(this.typesFetchedAt)) return;
        }
        const response = await handleRequest(
          ApiUtils.get<APIFertilizerType[]>(`${BASE_ENDPOINT}/fertilizer-types`),
          "watering.fertilizer_types",
        );
        if (!isCurrent()) return;
        this.fertilizerTypes = WateringMapper.convertToFertilizerTypes(response);
        this.typesFetchedAt = Date.now();
      });
    },

    /** Forgets a deleted plant's history. */
    dropPlant(plantId: number): void {
      if (!this.byPlantId[plantId]) return;
      const byPlantId = { ...toRaw(this.byPlantId) };
      delete byPlantId[plantId];
      this.byPlantId = byPlantId;
      this.order = toRaw(this.order).filter((id) => id !== plantId);
    },

    /**
     * Puts an entry into a loaded window at its place (nothing when the plant's window is not
     * loaded); `replacing` ids leave the window in the same commit.
     */
    applyEntry(
      plantId: number,
      entry: WateringEntry,
      replacing: number[] = [],
      boundary?: WateringEntry,
    ): void {
      const history = this.byPlantId[plantId];
      if (!history) return;
      this.touch(plantId);
      const items = inserted(
        history.items,
        entry,
        history.nextCursor !== null,
        new Set(replacing),
        boundary,
      );
      this.byPlantId = { ...toRaw(this.byPlantId), [plantId]: { ...history, items } };
    },

    /** Removes records from every loaded window with one commit. */
    dropEntries(recordIds: number[]): void {
      const ids = new Set(recordIds);
      const byPlantId = { ...toRaw(this.byPlantId) };
      let changed = false;
      for (const [key, history] of Object.entries(byPlantId)) {
        if (!history.items.some((item) => ids.has(item.id))) continue;
        byPlantId[Number(key)] = {
          ...history,
          items: markRaw(history.items.filter((item) => !ids.has(item.id))),
        };
        changed = true;
      }
      if (changed) this.byPlantId = byPlantId;
    },

    /** Adds a record (optimistic); resolves with the server record. */
    addRecord(plantId: number, data: AddWateringRecord): Promise<WateringEntry> {
      return addWateringRecord(this, plantId, data);
    },

    /** Edits a record (optimistic); the previous state returns if the request fails. */
    editRecord(
      plantId: number,
      recordId: number,
      data: EditWateringRecord,
    ): Promise<WateringEntry> {
      return editWateringRecord(this, plantId, recordId, data);
    },

    /** Deletes a record (optimistic); it returns to its position if the request fails. */
    deleteRecord(plantId: number, recordId: number): Promise<void> {
      return deleteWateringRecord(this, plantId, recordId);
    },

    /** Reloads the histories and the plant summaries after a write whose outcome is unknown. */
    async refetchPlants(plantIds: number[]): Promise<void> {
      await Promise.all([
        ...[...new Set(plantIds)].map((id) => this.ensureRecords(id, { force: true })),
        usePlantsStore().ensureMine({ force: true }),
      ]);
    },

    /** A loaded record and the oldest loaded record of its window (the paging boundary). */
    windowPosition(
      plantId: number,
      recordId: number,
    ): { existing?: WateringEntry; boundary?: WateringEntry } {
      const items = this.byPlantId[plantId]?.items;
      const existing = items?.find((item) => item.id === recordId);
      return existing ? { existing, boundary: items?.[items.length - 1] } : {};
    },

    /**
     * Logs one watering per entry, in requests of at most `BATCH_LIMIT`; resolves with the new
     * record ids. If a request fails, the records created so far are deleted again.
     */
    addBatch(entries: WateringBatchEntry[]): Promise<number[]> {
      return createWateringBatch(this, entries);
    },

    /** Deletes records created by `addBatch`. */
    async removeBatch(recordIds: number[], plantIds: number[] = []): Promise<void> {
      for (const plantId of plantIds) noteWrite(plantId);
      await this.deleteChunks(recordIds);
    },

    deleteChunks(recordIds: number[]): Promise<void> {
      return deleteWateringBatch(this, recordIds);
    },
  },
});
