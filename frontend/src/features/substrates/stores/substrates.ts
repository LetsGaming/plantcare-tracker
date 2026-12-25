import { defineStore } from "pinia";
import { markRaw } from "vue";
import ApiUtils from "@/shared/utils/apiUtils";
import SubstrateMapper from "@/features/substrates/mapping/SubstrateMapping";
import ImageService from "@/shared/services/ImageService";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { useSessionStore } from "@/features/account/stores/session";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { epoch, isStale } from "@/shared/stores/resource";
import { commitList, idIndexOf, upsertItem } from "@/shared/stores/optimistic";
import { commitTracked } from "@/shared/stores/journal";
import {
  editMine,
  editPublic,
  leavePublic,
  pagedFetcher,
  removing,
  replacing,
  scopedListActions,
  syncPublicMembership,
  type ListScope,
} from "@/shared/stores/scopedLists";
import {
  invalidateInFlight,
  pagedPersistEntry,
  pagedState,
  type FetchPage,
  type PagedState,
} from "@/shared/stores/paged";
import {
  BASE_ENDPOINT,
  RESOURCE_KEY,
  fetchUsedIn,
  type UsedInSubstrate,
} from "@/features/substrates/stores/usedIn";

const MINE_KEY = "substrates_mine";
const PUBLIC_KEY = "substrates_public";

export type { UsedInSubstrate };

export interface SubstrateWrite {
  name?: string;
  isPublic?: boolean;
  components?: BaseSubstrateComponent[];
}

const fetchScope = (scope: ListScope): FetchPage<SubstrateView> =>
  pagedFetcher<APISubstrateListItem, SubstrateView>({
    endpoint: BASE_ENDPOINT,
    resourceKey: RESOURCE_KEY,
    map: SubstrateMapper.mapListItem,
    extra: () => ({ scope }),
  });

const lightOf = (detail: SubstrateView): SubstrateView => {
  const { images: _images, ...entry } = detail;
  return Object.freeze({ ...entry, components: null });
};

const detailFetchedAt = new WeakMap<SubstrateView, number>();

const withDetail = (
  details: Readonly<Record<number, SubstrateView>>,
  detail: SubstrateView,
): Readonly<Record<number, SubstrateView>> => {
  detailFetchedAt.set(detail, Date.now());
  return Object.freeze(markRaw({ ...details, [detail.id]: detail }));
};

const withoutKey = <T>(
  record: Readonly<Record<number, T>>,
  id: number,
): Readonly<Record<number, T>> => {
  const { [id]: _removed, ...rest } = record;
  return Object.freeze(markRaw(rest));
};

export const useSubstratesStore = defineStore("substrates", {
  state: () => ({
    mine: pagedState<SubstrateView>("name"),
    public: pagedState<SubstrateView>("name"),
    details: markRaw({}) as Readonly<Record<number, SubstrateView>>,
    usedByComponent: markRaw({}) as Readonly<Record<number, readonly UsedInSubstrate[]>>,
  }),

  persist: {
    entries: [
      pagedPersistEntry(MINE_KEY, (state) => state.mine as PagedState<SubstrateView>, "all", {
        dirtyOn: [
          "ensureMine",
          "fetchOne",
          "addSubstrate",
          "editSubstrate",
          "deleteSubstrate",
          "invalidate",
        ],
      }),
      pagedPersistEntry(
        PUBLIC_KEY,
        (state) => state.public as PagedState<SubstrateView>,
        "firstPage",
      ),
    ],
  },

  getters: {
    byId:
      (state) =>
      (id: number): SubstrateView | undefined =>
        idIndexOf(state.mine.items).get(id) ??
        idIndexOf(state.public.items).get(id) ??
        state.details[id],
    detailOf:
      (state) =>
      (id: number): SubstrateView | undefined =>
        state.details[id],
  },

  actions: {
    ...scopedListActions<SubstrateView>({
      mineKey: MINE_KEY,
      publicKey: PUBLIC_KEY,
      fetch: fetchScope,
    }),

    /**
     * The persisted snapshots are rewritten as expired so a cached list cannot come back as fresh, and a
     * load in flight is dropped so it cannot commit old data with a new timestamp.
     */
    invalidate(): void {
      invalidateInFlight(this.mine);
      invalidateInFlight(this.public);
      this.mine.fetchedAt = 0;
      this.public.fetchedAt = 0;
      if (this.mine.items.length > 0) this.mine.items = commitList(this.mine.items.slice());
      const first = this.public.firstPage;
      if (first) this.public.firstPage = Object.freeze({ ...first, fetchedAt: 0 });
      this.details = Object.freeze(markRaw({}));
      this.usedByComponent = Object.freeze(markRaw({}));
    },

    invalidateMine(): void {
      invalidateInFlight(this.mine);
      this.mine.fetchedAt = 0;
      if (this.mine.items.length > 0) this.mine.items = commitList(this.mine.items.slice());
    },

    async fetchOne(id: number): Promise<SubstrateView> {
      const isCurrent = epoch.guard();
      const response = await handleRequest(
        ApiUtils.get<APISubstrateDetail>(`${BASE_ENDPOINT}/${id}`),
        RESOURCE_KEY,
      );
      const substrate = SubstrateMapper.mapDetail(response);
      if (isCurrent()) this.commitDetail(substrate);
      return substrate;
    },

    async getSubstrate(id: number, force = false): Promise<SubstrateView> {
      const cached = this.details[id];
      if (cached && !force && !isStale(detailFetchedAt.get(cached) ?? null)) return cached;
      return this.fetchOne(id);
    },

    commitDetail(substrate: SubstrateView): void {
      const light = lightOf(substrate);
      editMine(this.mine, replacing(light));
      editPublic(this.public, replacing(light));
      this.details = withDetail(this.details, substrate);
    },

    async loadUsedByComponent(componentId: number): Promise<void> {
      const isCurrent = epoch.guard();
      const used = await fetchUsedIn(componentId, useSessionStore().isGuest);
      if (!isCurrent()) return;
      this.usedByComponent = Object.freeze(
        markRaw({ ...this.usedByComponent, [componentId]: used }),
      );
    },

    async addSubstrate(data: SubstrateWrite): Promise<SubstrateView> {
      const isCurrent = epoch.guard();
      const response = await handleRequest(
        ApiUtils.post<SubstrateWrite, APISubstrateDetail>(BASE_ENDPOINT, data),
        RESOURCE_KEY,
        "error.action_failed",
      );
      const substrate = SubstrateMapper.mapDetail(response);
      if (isCurrent()) this.commitWritten(substrate);
      return substrate;
    },

    async editSubstrate(substrateId: number, data: SubstrateWrite): Promise<SubstrateView> {
      const isCurrent = epoch.guard();
      const response = await handleRequest(
        ApiUtils.patch<SubstrateWrite, APISubstrateDetail>(`${BASE_ENDPOINT}/${substrateId}`, data),
        RESOURCE_KEY,
        "error.action_failed",
      );
      const substrate = SubstrateMapper.mapDetail(response);
      if (isCurrent()) this.commitWritten(substrate);
      return substrate;
    },

    commitWritten(substrate: SubstrateView): void {
      const light = lightOf(substrate);
      if (substrate.userId === useSessionStore().userId) {
        commitTracked(this.mine, upsertItem(this.mine.items, light));
      } else {
        editMine(this.mine, replacing(light));
      }
      editPublic(this.public, replacing(light));
      this.details = withDetail(this.details, substrate);
      syncPublicMembership(this.public, light);
      usePlantsStore().patchSubstrate(substrate.id, substrate.name);
    },

    async deleteSubstrate(substrateId: number): Promise<void> {
      const isCurrent = epoch.guard();
      await handleRequest(
        ApiUtils.delete(`${BASE_ENDPOINT}/${substrateId}`),
        RESOURCE_KEY,
        "error.action_failed",
      );
      if (!isCurrent()) return;
      editMine(this.mine, removing(substrateId));
      leavePublic(this.public, substrateId);
      this.details = withoutKey(this.details, substrateId);
      usePlantsStore().patchSubstrate(substrateId, null);
    },

    async uploadSubstrateImage(
      substrateId: number,
      image: File,
      date?: string | number | Date,
      refresh = true,
    ): Promise<unknown> {
      const response = await ImageService.uploadImage(image, "substrate", substrateId, date);
      if (refresh) await this.fetchOne(substrateId);
      return response;
    },
  },
});
