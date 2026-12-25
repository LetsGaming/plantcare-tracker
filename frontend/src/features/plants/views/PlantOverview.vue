<template>
  <ion-page>
    <overview-header
      :title="t('plants.title')"
      :segments="segments"
      :addIcon="icons.add"
      starting-segment="private"
      @segment-change="handleSegmentChange"
      @add-click="openAddModal"
    />

    <items-overview
      ref="overview"
      :items="overviewItems"
      kind="plant"
      :is-loading="isLoadingList"
      :has-error="hasError"
      :refresh-failed="refreshFailed"
      :empty-title="emptyTitle"
      :empty-message="emptyMessage"
      :empty-action-label="emptyActionLabel"
      :active="pageActive"
      :has-more="hasMore"
      :loading-more="loadingMore"
      :server-search="isPublic"
      :total="listTotal"
      :list-key="showPublic"
      :group-labels="groupLabels"
      @item-click="navigateToPlant"
      @refresh-items="refreshItems"
      @retry="refreshItems"
      @empty-action="openAddModal"
      @load-more="loadMoreItems"
      @query-change="changeQuery"
    >
      <template #filters>
        <ion-button
          v-if="showRoundButton"
          class="round-button"
          color="primary"
          :fill="thirstyCount ? 'solid' : 'outline'"
          :aria-label="
            thirstyCount ? t('plants.water_round_aria', { count: thirstyCount }) : undefined
          "
          @click="openRound"
        >
          <ion-icon slot="start" :icon="icons.water" aria-hidden="true" />
          {{
            thirstyCount
              ? t("plants.water_round_count", { count: thirstyCount })
              : t("plants.water_round")
          }}
        </ion-button>
      </template>
    </items-overview>

    <plant-adding-modal
      :isOpen="showAddingModal"
      :isLoading="isAddingLoading"
      @save="addPlant"
      @close="closeAddModal"
    />
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton, IonIcon, IonPage } from "@ionic/vue";
import { icons } from "@/shared/theme/icons";

import OverviewHeader from "@/shared/components/overview/OverviewHeader.vue";
import ItemsOverview from "@/shared/components/overview/ItemsOverview.vue";
import PlantAddingModal from "@/features/plants/components/PlantAddingModal.vue";

import { mapActions, mapState } from "pinia";
import { segmentedList } from "@/shared/utils/segmentedList";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useSessionStore } from "@/features/account/stores/session";
import { dayTick } from "@/shared/utils/dayTick";
import { isActive, pageActive } from "@/shared/utils/pageActive";
import { FINE_GROUP, THIRSTY_GROUP, ownedOf, plantCard } from "@/features/plants/utils/plantCards";
import type { OverviewItem } from "@/shared/components/overview/ItemsOverview.vue";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";

const overviewList = segmentedList<PlantView>({
  useStore: usePlantsStore,
  initialSegment: () => (useSessionStore().isGuest ? "public" : "private"),
  noun: "plants",
  keys: {
    publicSegment: "segment.public",
    privateSegment: "segment.private",
    emptyPublicTitle: "state.empty_plants_public_title",
    emptyPrivateTitle: "state.empty_plants_title",
    emptyPublicMessage: "state.empty_plants_public_message",
    emptyPrivateMessage: "state.empty_plants_message",
    emptyAction: "state.empty_plants_action",
  },
  onRefreshed: (isPublic) => {
    const typeLabel = localizationService.t(
      isPublic ? "plants.type_public" : "plants.type_private",
    );
    ToastService.showSuccess({
      key: "plants.updated",
      vars: { type: typeLabel },
      fallback: `${typeLabel} plants updated.`,
    });
  },
});

const NO_ITEMS: readonly OverviewItem[] = Object.freeze([]);

const lastItems = new WeakMap<object, readonly OverviewItem[]>();

export default defineComponent({
  name: "PlantOverview",
  components: {
    IonButton,
    IonIcon,
    IonPage,
    OverviewHeader,
    ItemsOverview,
    PlantAddingModal,
  },
  mixins: [pageActive, dayTick, overviewList],

  data() {
    return {
      showAddingModal: false,
      isAddingLoading: false,
    };
  },

  setup() {
    return { icons };
  },

  async ionViewWillEnter() {
    await this.fetchItems();
  },

  computed: {
    ...mapState(useSessionStore, ["userId"]),
    showRoundButton(): boolean {
      return !this.isPublic && !this.isGuest && this.mineList.items.length > 0;
    },
    /**
     * Cards of the segment. The owner's plants carry their watering state, built in O(1) from the
     * summary; a plant of someone else, or an owner plant without a summary yet, shows none. A
     * hidden page keeps its last cards and recomputes once when it is shown again.
     */
    overviewItems(): readonly OverviewItem[] {
      if (!isActive(this)) return lastItems.get(this.$) ?? NO_ITEMS;
      void this.dayTick;
      const now = Date.now();
      const stamp = [
        localizationService.getLocale(),
        new Date(now).toDateString(),
        this.t("plant.species_unknown"),
      ].join("|");
      const owned = this.isPublic ? ownedOf(this.mineList.items) : null;
      const context = { stamp, now, userId: this.userId, owned };
      const items = this.activeList.items.map((plant) => plantCard(plant, context));
      lastItems.set(this.$, items);
      return items;
    },
    /** Own plants that are due, overdue or never watered: the ones the watering round pre-ticks. */
    thirstyCount(): number {
      if (this.isPublic) return 0;
      let count = 0;
      for (const item of this.overviewItems) if (item.group === THIRSTY_GROUP) count++;
      return count;
    },
    groupLabels(): Readonly<Record<string, string>> | null {
      if (this.isPublic) return null;
      return {
        [THIRSTY_GROUP]: this.t("plantlist.group_attention"),
        [FINE_GROUP]: this.t("plantlist.group_ok"),
      };
    },
  },

  methods: {
    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback);
    },

    ...mapActions(usePlantsStore, {
      addPlantToStore: "addPlant",
      uploadPlantImage: "uploadPlantImage",
    }),

    openRound() {
      this.$router.push("/tabs/plants/water");
    },

    navigateToPlant(id: number) {
      this.$router.push({
        name: "plant-details",
        params: { id, public: this.isPublic ? 1 : 0 },
      });
    },

    /* -------------------- ADD PLANT -------------------- */
    openAddModal() {
      this.showAddingModal = true;
    },

    closeAddModal() {
      this.showAddingModal = false;
    },

    async addPlant(plantData: AddPlant) {
      if (!plantData.name.trim()) {
        ToastService.showError({
          key: "plant.add.error_required",
          fallback: "Please fill in all required fields.",
        });
        return;
      }

      try {
        this.isAddingLoading = true;

        // Optimistic: the plant is already painted into the store and the
        // list has re-rendered. The resolved value is the reconciled server
        // plant, carrying the real id for the upload.
        const plant = await this.addPlantToStore(plantData);

        if (plantData.image) {
          try {
            await this.uploadPlantImage(plant.id, plantData.image);
            ToastService.showSuccess({
              key: "plant.add.upload_success",
              fallback: "Image uploaded successfully.",
            });
          } catch (error) {
            console.error("Plant image upload failed:", error);
            ToastService.showWarning({ key: "shell.photo_failed_plant" });
          }
        }

        this.closeAddModal();
      } catch (error) {
        // handleRequest has shown the error toast; the optimistic
        // wrapper has rolled the store back. Keep the modal open for retry.
        console.error("Add plant failed:", error);
      } finally {
        this.isAddingLoading = false;
      }
    },
  },
});
</script>

<style scoped>
.round-button {
  min-height: var(--tap-min);
  width: 100%;
  margin: 0;
}

@media (min-width: 768px) {
  .round-button {
    width: auto;
    min-width: 240px;
    align-self: flex-start;
  }
}
</style>
