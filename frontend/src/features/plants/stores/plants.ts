import { defineStore } from "pinia";
import { markRaw } from "vue";
import ApiUtils from "@/shared/utils/apiUtils";
import PlantMapper from "@/features/plants/mapping/PlantMapping";
import ImageService from "@/shared/services/ImageService";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { tzOffsetMinutes } from "@/shared/utils/localDate";
import { useSessionStore } from "@/features/account/stores/session";
import { useSubstratesStore } from "@/features/substrates/stores/substrates";
import { useWateringStore } from "@/features/watering/stores/watering";
import { idIndexOf, optimisticRemove, optimisticUpsert } from "@/shared/stores/optimistic";
import { pagedPersistEntry, pagedState, type PagedState } from "@/shared/stores/paged";
import {
  editPublic,
  leavePublic,
  removing,
  replacing,
  scopedListActions,
  syncPublicMembership,
  trackedAccess,
} from "@/shared/stores/scopedLists";
import {
  BASE_ENDPOINT,
  RESOURCE_KEY,
  applying,
  editDetails,
  editEverywhere,
  fetchScope,
  mergeFetched,
  patchingSubstrate,
  touchDetail,
} from "@/features/plants/stores/plantLists";
import { epoch } from "@/shared/stores/resource";

const MINE_KEY = "plants_mine";
const PUBLIC_KEY = "plants_public";
const neverWatered = (): WateringSummary =>
  Object.freeze({ lastWateredAt: null, lastFertilizedAt: null, avgIntervalDays: null });

export const usePlantsStore = defineStore("plants", {
  state: () => ({
    mine: pagedState<PlantView>("created"),
    public: pagedState<PlantView>("created"),
    details: markRaw([]) as PlantView[],
  }),

  persist: {
    entries: [
      pagedPersistEntry(MINE_KEY, (state) => state.mine as PagedState<PlantView>, "all", {
        dirtyOn: [
          "ensureMine",
          "fetchOne",
          "addPlant",
          "editPlant",
          "deletePlant",
          "applySummaries",
          "patchSubstrate",
        ],
      }),
      pagedPersistEntry(PUBLIC_KEY, (state) => state.public as PagedState<PlantView>, "firstPage"),
    ],
  },

  getters: {
    personalPlants: (state): PlantView[] => state.mine.items,
    byId:
      (state) =>
      (id: number): PlantView | undefined =>
        idIndexOf(state.mine.items).get(id) ??
        idIndexOf(state.public.items).get(id) ??
        idIndexOf(state.details).get(id),
  },

  actions: {
    ...scopedListActions<PlantView>({
      mineKey: MINE_KEY,
      publicKey: PUBLIC_KEY,
      fetch: fetchScope,
    }),

    async fetchOne(id: number): Promise<PlantView> {
      const isCurrent = epoch.guard();
      const response = await handleRequest(
        ApiUtils.get<APIPlantDetail>(`${BASE_ENDPOINT}/${id}?tz_offset=${tzOffsetMinutes()}`),
        RESOURCE_KEY,
      );
      const plant = PlantMapper.mapDetail(response);
      if (isCurrent()) mergeFetched(this, plant);
      return plant;
    },

    async getPlant(id: number, force = false): Promise<PlantView> {
      const cached = this.byId(id);
      if (cached?.images && !force) {
        touchDetail(this, id);
        return cached;
      }
      return this.fetchOne(id);
    },

    /** One copy-on-write commit per list, and the persisted public first page follows. */
    applySummaries(summaries: ReadonlyMap<number, WateringSummary | null>): void {
      if (summaries.size === 0) return;
      editEverywhere(this, applying(summaries));
    },

    patchSubstrate(substrateId: number, name: string | null): void {
      editEverywhere(this, patchingSubstrate(substrateId, name));
    },

    async substrateName(substrateId: number): Promise<string | null> {
      const substrates = useSubstratesStore();
      try {
        await substrates.ensureLoaded();
      } catch {
        // The failed request already showed its error toast; the card just lacks the name.
      }
      return substrates.byId(substrateId)?.name ?? null;
    },

    async substrateRef(substrateId: number): Promise<PlantView["substrate"]> {
      const name = await this.substrateName(substrateId);
      return name === null ? null : Object.freeze({ id: substrateId, name });
    },

    /**
     * Picking another user's public substrate makes the server store a private copy, so the returned id
     * differs from the requested one and the own substrate list is out of date.
     */
    refreshSubstratesAfterCopy(requestedId: number | null | undefined, plant: PlantView): void {
      if (typeof requestedId !== "number" || !plant.substrate) return;
      if (plant.substrate.id !== requestedId) useSubstratesStore().invalidateMine();
    },

    async addPlant(plantToAdd: AddPlant): Promise<PlantView> {
      // `image` is handled by uploadPlantImage after creation, never sent here.
      const { image: _image, substrateId, ...rest } = plantToAdd;
      const body = substrateId === null ? rest : { ...rest, substrateId };

      const substrate = substrateId === null ? null : await this.substrateRef(substrateId);
      const species = plantToAdd.species?.trim() || null;
      const name = plantToAdd.name;

      const optimistic: PlantView = Object.freeze({
        id: -Date.now(),
        name,
        userId: useSessionStore().userId,
        isPublic: plantToAdd.isPublic ?? false,
        createdAt: Date.now(),
        speciesName: species,
        substrate,
        cover: null,
        imageCount: 0,
        watering: neverWatered(),
        searchText: PlantMapper.searchTextOf(name, species),
      });

      const created = await optimisticUpsert(
        trackedAccess(this.mine),
        optimistic,
        async () =>
          PlantMapper.mapDetail(
            await handleRequest(
              ApiUtils.post<typeof body & { tz_offset: number }, APIPlantDetail>(BASE_ENDPOINT, {
                ...body,
                tz_offset: tzOffsetMinutes(),
              }),
              RESOURCE_KEY,
              "error.action_failed",
            ),
          ),
        (plant) => plant,
        { onIndeterminate: () => this.ensureMine({ force: true }) },
      );
      syncPublicMembership(this.public, created);
      this.refreshSubstratesAfterCopy(substrateId, created);
      return created;
    },

    async editPlant(plantId: number, updatedPlantData: EditPlant): Promise<PlantView> {
      await this.ensureMine();
      const existing = this.byId(plantId) ?? (await this.fetchOne(plantId));

      let substrate = existing.substrate;
      const { substrateId } = updatedPlantData;
      if (substrateId === null) {
        substrate = null;
      } else if (substrateId !== undefined) {
        substrate = await this.substrateRef(substrateId);
      }

      const species =
        updatedPlantData.species === undefined
          ? existing.speciesName
          : updatedPlantData.species?.trim() || null;
      const name = updatedPlantData.name ?? existing.name;

      const optimistic: PlantView = Object.freeze({
        ...existing,
        name,
        speciesName: species,
        isPublic: updatedPlantData.isPublic ?? existing.isPublic,
        substrate,
        searchText: PlantMapper.searchTextOf(name, species),
      });

      const updated = await optimisticUpsert(
        trackedAccess(this.mine),
        optimistic,
        async () =>
          PlantMapper.mapDetail(
            await handleRequest(
              ApiUtils.patch<EditPlant & { tz_offset: number }, APIPlantDetail>(
                `${BASE_ENDPOINT}/${plantId}`,
                { ...updatedPlantData, tz_offset: tzOffsetMinutes() },
              ),
              RESOURCE_KEY,
              "error.action_failed",
            ),
          ),
        (plant) => plant,
      );
      editPublic(this.public, replacing(updated));
      editDetails(this, replacing(updated));
      syncPublicMembership(this.public, updated);
      this.refreshSubstratesAfterCopy(updatedPlantData.substrateId, updated);
      return updated;
    },

    /**
     * The plant returns to its position if the request fails. Its watering records are dropped only after
     * the server confirmed.
     */
    async deletePlant(plantId: number): Promise<void> {
      await optimisticRemove(trackedAccess(this.mine), plantId, () =>
        handleRequest(
          ApiUtils.delete<void>(`${BASE_ENDPOINT}/${plantId}`),
          RESOURCE_KEY,
          "error.action_failed",
        ),
      );
      leavePublic(this.public, plantId);
      editDetails(this, removing(plantId));
      useWateringStore().dropPlant(plantId);
    },

    async uploadPlantImage(
      plantId: number,
      image: File,
      date?: string | number | Date,
    ): Promise<unknown> {
      const response = await ImageService.uploadImage(image, "plant", plantId, date);
      await this.fetchOne(plantId);
      return response;
    },
  },
});
