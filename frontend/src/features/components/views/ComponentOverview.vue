<template>
  <ion-page>
    <overview-header
      :title="t('components.title')"
      :show-add-button="isAdmin"
      :add-icon="icons.add"
      @add-click="showAddingModal = true"
    />

    <items-overview
      :items="mapToOverviewItems"
      kind="component"
      list-key="components"
      :active="pageActive"
      :is-loading="isLoadingList"
      :has-error="hasError"
      :refresh-failed="refreshFailed"
      :empty-title="t('state.empty_components_title')"
      :empty-message="emptyMessage"
      :empty-action-label="emptyActionLabel"
      @item-click="navigateToComponent"
      @refresh-items="refreshComponents"
      @retry="refreshComponents"
      @empty-action="showAddingModal = true"
    />

    <component-adding-modal
      :is-open="showAddingModal"
      :is-loading="isAdding"
      @close="showAddingModal = false"
      @save="handleComponentSave"
    />
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonPage } from "@ionic/vue";
import { icons } from "@/shared/theme/icons";

import OverviewHeader from "@/shared/components/overview/OverviewHeader.vue";
import ItemsOverview, { type OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import ComponentAddingModal from "@/features/components/components/ComponentAddingModal.vue";

import { mapActions, mapState } from "pinia";
import { useComponentsStore } from "@/features/components/stores/components";
import { useSessionStore } from "@/features/account/stores/session";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";
import { finenessLabel } from "@/shared/utils/enumLabels";
import ComponentMapper from "@/features/components/mapping/ComponentMapping";
import { pageActive } from "@/shared/utils/pageActive";

const itemCache = new WeakMap<ComponentView, { locale: string; item: OverviewItem }>();

/** One stable overview item per catalogue entry and locale, so unchanged cards keep their props. */
const overviewItemOf = (component: ComponentView): OverviewItem => {
  const locale = localizationService.getLocale();
  const cached = itemCache.get(component);
  if (cached && cached.locale === locale) return cached.item;
  const description = finenessLabel(component.fineness);
  const item = Object.freeze({
    id: component.id,
    name: component.name,
    description,
    imageUrl: component.cover?.url,
    image: component.cover
      ? {
          url: component.cover.url,
          srcset: component.cover.srcset ?? undefined,
          width: component.cover.width ?? undefined,
          height: component.cover.height ?? undefined,
          placeholder: component.cover.placeholder ?? undefined,
        }
      : undefined,
    searchText: ComponentMapper.searchTextOf(component.name, description),
  });
  itemCache.set(component, { locale, item });
  return item;
};

export default defineComponent({
  name: "ComponentOverview",
  mixins: [pageActive],
  components: {
    IonPage,
    OverviewHeader,
    ItemsOverview,
    ComponentAddingModal,
  },
  data() {
    return {
      showAddingModal: false,
      isAdding: false,
    };
  },
  setup() {
    return { icons };
  },
  async ionViewWillEnter() {
    await this.fetchComponents();
  },
  computed: {
    ...mapState(useSessionStore, ["isAdmin"]),
    ...mapState(useComponentsStore, {
      components: "items",
      status: "status",
      refreshFailed: "refreshFailed",
    }),
    isLoadingList(): boolean {
      return this.status === "loading" || this.status === "idle";
    },
    hasError(): boolean {
      return this.status === "error";
    },
    emptyMessage(): string {
      return this.t(
        this.isAdmin ? "shell.empty_components_admin_message" : "state.empty_components_message",
      );
    },
    emptyActionLabel(): string {
      return this.isAdmin ? this.t("shell.empty_components_action") : "";
    },
    mapToOverviewItems(): readonly OverviewItem[] {
      return this.components.map(overviewItemOf);
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback);
    },

    ...mapActions(useComponentsStore, {
      ensureComponentsLoaded: "ensureLoaded",
      createComponent: "addComponent",
      uploadComponentImage: "uploadComponentImage",
    }),

    async loadComponents(forceUpdate = false) {
      try {
        await this.ensureComponentsLoaded({ force: forceUpdate });
      } catch (error) {
        console.error(`Error ${forceUpdate ? "refreshing" : "fetching"} components:`, error);
      }
    },

    async fetchComponents() {
      await this.loadComponents(false);
    },

    async refreshComponents() {
      await this.loadComponents(true);
    },

    navigateToComponent(id: number) {
      this.$router.push({
        name: "component-details",
        params: { id: id, public: 1 },
      });
    },
    async handleComponentSave(componentData: AddComponent) {
      this.isAdding = true;
      try {
        const created = await this.createComponent(componentData);
        let photoSaved = true;
        if (componentData.image) {
          try {
            await this.uploadComponentImage(created.id, componentData.image);
          } catch (error) {
            console.error("Component image upload failed:", error);
            photoSaved = false;
          }
        }
        this.showAddingModal = false;
        if (photoSaved) {
          ToastService.showSuccess({
            key: "components.add.success",
            fallback: "Component added successfully",
          });
        } else {
          ToastService.showWarning({ key: "shell.photo_failed_component" });
        }
      } catch {
        // The store already reported the failure.
      } finally {
        this.isAdding = false;
      }
    },
  },
});
</script>
