import { defineStore } from "pinia";
import { markRaw } from "vue";
import ApiUtils from "@/shared/utils/apiUtils";
import ComponentMapper from "@/features/components/mapping/ComponentMapping";
import ImageService from "@/shared/services/ImageService";
import localizationService from "@/shared/services/general/LocalizationService";
import { compareText } from "@/shared/utils/intlCache";
import { finenessLabel } from "@/shared/utils/enumLabels";
import { handleRequest } from "@/shared/utils/requestFeedback";
import { coalesced, epoch, isStale } from "@/shared/stores/resource";
import { idIndexOf, removeItem, upsertItem } from "@/shared/stores/optimistic";
import { commitTracked } from "@/shared/stores/journal";
import { ensureList, pagedFetcher, replayOwned } from "@/shared/stores/scopedLists";
import { useSubstratesStore } from "@/features/substrates/stores/substrates";
import { loadAll, pagedPersistEntry, pagedState, type PagedState } from "@/shared/stores/paged";

const ENDPOINT = "/components";
const RESOURCE_NAME = "components.title";

export interface SelectableComponent {
  readonly id: number;
  readonly name: string;
  readonly fineness: string;
  readonly searchText: string;
}

const fetchCatalogue = pagedFetcher<APIComponentListItem, ComponentView>({
  endpoint: ENDPOINT,
  resourceKey: RESOURCE_NAME,
  map: ComponentMapper.mapListItem,
});

const catalogueEntry = (detail: ComponentView): ComponentView => {
  const { images: _images, ...entry } = detail;
  return Object.freeze(entry);
};

const withDetail = (
  details: Readonly<Record<number, ComponentView>>,
  detail: ComponentView,
): Readonly<Record<number, ComponentView>> =>
  Object.freeze(markRaw({ ...details, [detail.id]: detail }));

export const useComponentsStore = defineStore("components", {
  state: () => ({
    ...pagedState<ComponentView>("name"),
    details: markRaw({}) as Readonly<Record<number, ComponentView>>,
    finenessLevels: [] as APIFinenessLevel[],
    finenessFetchedAt: null as number | null,
    usageCounts: {} as Record<number, number>,
  }),

  persist: {
    entries: [
      pagedPersistEntry(
        "components_catalogue",
        (state) => state as PagedState<ComponentView>,
        "all",
        {
          dirtyOn: ["ensureLoaded", "upsert", "deleteComponent"],
        },
      ),
      {
        key: "components_fineness_levels",
        pick: (state) => state.finenessLevels,
        timestamp: (state) => state.finenessFetchedAt,
        version: (state) => state.finenessLevels,
        dirtyOn: ["ensureFinenessLevels"],
        apply: (state, data: APIFinenessLevel[], timestamp) => {
          state.finenessLevels = data;
          state.finenessFetchedAt = timestamp;
        },
      },
    ],
  },

  getters: {
    byId:
      (state) =>
      (id: number): ComponentView | undefined =>
        state.details[id] ?? idIndexOf(state.items).get(id),
    selectableComponents: (state): readonly SelectableComponent[] => {
      const compare = compareText(localizationService.getLocale());
      const rows = state.items.map((component): SelectableComponent => {
        const fineness = finenessLabel(component.fineness);
        return Object.freeze({
          id: component.id,
          name: component.name,
          fineness,
          searchText: ComponentMapper.searchTextOf(component.name, fineness),
        });
      });
      rows.sort((a, b) => compare(a.name, b.name) || a.id - b.id);
      return Object.freeze(rows);
    },
  },

  actions: {
    ensureLoaded({ force = false }: { force?: boolean } = {}): Promise<void> {
      return ensureList({
        owner: this,
        key: "components_catalogue",
        target: this as PagedState<ComponentView>,
        force,
        hydrate: () => this.$hydrate(["components_catalogue"]),
        load: (isCurrent) => loadAll(this, fetchCatalogue, { isCurrent }),
        replay: replayOwned(this as PagedState<ComponentView>),
      });
    },

    upsert(component: ComponentView): void {
      commitTracked(this, upsertItem(this.items, component));
    },

    async getComponent(id: number, force = false): Promise<ComponentView> {
      const cached = this.details[id];
      if (cached && !force) return cached;

      const started = epoch.current();
      const response = await handleRequest(
        ApiUtils.get<APIComponentDetail>(`${ENDPOINT}/${id}`),
        RESOURCE_NAME,
      );
      const component = ComponentMapper.mapDetail(response);
      if (!epoch.isStale(started)) {
        this.details = withDetail(this.details, component);
        if (idIndexOf(this.items).has(id)) this.upsert(catalogueEntry(component));
      }
      return component;
    },

    async loadUsage(id: number): Promise<number> {
      const response = await handleRequest(
        ApiUtils.get<APIComponentUsage>(`${ENDPOINT}/${id}/usage`),
        RESOURCE_NAME,
      );
      this.usageCounts = { ...this.usageCounts, [id]: response.substrate_count };
      return response.substrate_count;
    },

    /** Fineness levels change only with the backend schema, so they load once. */
    async ensureFinenessLevels(): Promise<void> {
      if (this.finenessLevels.length > 0 && !isStale(this.finenessFetchedAt)) return;
      await coalesced(this, "fineness", async (isCurrent) => {
        if (this.finenessLevels.length === 0 && (await this.$hydrate())) {
          if (this.finenessLevels.length > 0 && !isStale(this.finenessFetchedAt)) return;
        }
        const levels = await handleRequest(
          ApiUtils.get<APIFinenessLevel[]>(`${ENDPOINT}/fineness-levels`),
          RESOURCE_NAME,
        );
        if (!isCurrent()) return;
        this.finenessLevels = levels;
        this.finenessFetchedAt = Date.now();
      });
    },

    async addComponent(data: AddComponent): Promise<ComponentView> {
      const response = await handleRequest(
        ApiUtils.post<{ name: string; fineness: number }, APIComponentDetail>(ENDPOINT, {
          name: data.name,
          fineness: data.finenessId,
        }),
        RESOURCE_NAME,
        "error.action_failed",
      );
      const component = ComponentMapper.mapDetail(response);
      this.upsert(catalogueEntry(component));
      this.details = withDetail(this.details, component);
      return component;
    },

    /** Updates a component (admin only); substrates embed its name, so their list is invalidated. */
    async editComponent(id: number, data: EditComponent): Promise<ComponentView> {
      const response = await handleRequest(
        ApiUtils.put<EditComponent, APIComponentDetail>(`${ENDPOINT}/${id}`, data),
        RESOURCE_NAME,
        "error.action_failed",
      );
      const component = ComponentMapper.mapDetail(response);
      this.upsert(catalogueEntry(component));
      this.details = withDetail(this.details, component);
      useSubstratesStore().invalidate();
      return component;
    },

    /** Deletes a component (admin only); the server removes it from every substrate, so their list is invalidated. */
    async deleteComponent(id: number): Promise<void> {
      await handleRequest(
        ApiUtils.delete(`${ENDPOINT}/${id}`),
        RESOURCE_NAME,
        "error.action_failed",
      );
      commitTracked(this, removeItem(this.items, id));
      const { [id]: _removed, ...rest } = this.details;
      this.details = Object.freeze(markRaw(rest));
      const { [id]: _usage, ...otherUsage } = this.usageCounts;
      this.usageCounts = otherUsage;
      useSubstratesStore().invalidate();
    },

    async uploadComponentImage(id: number, image: File): Promise<unknown> {
      const response = await ImageService.uploadImage(image, "component", id);
      await this.getComponent(id, true);
      return response;
    },
  },
});
