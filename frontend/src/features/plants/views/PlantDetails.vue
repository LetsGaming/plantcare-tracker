<template>
  <ion-page>
    <details-header
      :show-edit-button="!isPublic"
      @edit-click="dialogs().openEdit()"
      :show-upload-button="!isPublic"
      @uploadClick="dialogs().openUpload()"
      default-back-href="/tabs/plants"
    />

    <ion-content>
      <ion-refresher slot="fixed" @ionRefresh="onRefresh">
        <ion-refresher-content />
      </ion-refresher>

      <plant-states v-if="!plant" :phase="phase" @retry="loadPlantData()" @back="goToList" />

      <article v-else class="plant-page" :class="{ 'is-public': isPublic }">
        <plant-tag
          class="area-tag"
          :name="plant.name"
          :species="plant.speciesName"
          :is-public="plant.isPublic"
        />

        <watering-status
          v-if="!isPublic"
          class="area-status"
          :plant-id="plant.id"
          :plant-name="plant.name"
          :can-water="canEdit"
          @add-details="openWateringForm"
        />
        <p v-else class="area-status history-private" role="note">
          <ion-icon :icon="icons.lock" aria-hidden="true" />
          {{ t("plantdetail.history_private") }}
        </p>

        <div class="area-photo" :class="{ 'has-gallery': hasGallery }">
          <div class="hero">
            <details-banner
              :banner-title="plant.name"
              :image="plant.cover"
              :seed="String(plant.id)"
              image-only
            />
          </div>
          <horizontal-gallery
            :images="galleryImages"
            :is-public="isPublic"
            :plant-name="plant.name"
            @edit-click="dialogs().editImage($event)"
            @upload-click="dialogs().openUpload()"
          />
        </div>

        <watering-records
          v-if="!isPublic"
          ref="records"
          class="area-calendar"
          :plantId="plant.id"
          :showAddButton="canEdit"
          :showEditButton="canEdit"
        />

        <plant-substrate class="area-substrate" :substrate-id="substrateRefId" />

        <more-info class="area-guide" :plantName="plant.name" :active="pageActive" />
      </article>

      <plant-dialogs ref="dialogs" :plant-id="plantId" :plant="plant" />
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { IonPage, IonContent, IonIcon, IonRefresher, IonRefresherContent } from "@ionic/vue";
import { defineComponent } from "vue";

import { mapActions, mapState } from "pinia";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useSessionStore } from "@/features/account/stores/session";
import { useWateringStore } from "@/features/watering/stores/watering";
import localizationService from "@/shared/services/general/LocalizationService";
import { icons } from "@/shared/theme/icons";
import { pageActive } from "@/shared/utils/pageActive";
import { type LoadPhase, phaseFromError } from "@/shared/utils/loadPhase";

import DetailsHeader from "@/shared/components/details/DetailsHeader.vue";
import DetailsBanner from "@/features/plants/components/DetailsBanner.vue";
import HorizontalGallery from "@/features/plants/components/HorizontalGallery.vue";
import PlantStates from "@/features/plants/components/PlantStates.vue";
import PlantTag from "@/features/plants/components/PlantTag.vue";
import PlantSubstrate from "@/features/plants/components/PlantSubstrate.vue";
import WateringStatus from "@/features/watering/components/WateringStatus.vue";
import WateringRecords from "@/features/watering/components/WateringRecords.vue";
import MoreInfo from "@/features/plants/components/MoreInfo.vue";
import PlantDialogs from "@/features/plants/components/PlantDialogs.vue";

const NO_IMAGES: readonly ImageView[] = Object.freeze([]);

export default defineComponent({
  name: "PlantDetails",
  components: {
    IonPage,
    IonContent,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    DetailsHeader,
    DetailsBanner,
    HorizontalGallery,
    PlantStates,
    PlantTag,
    PlantSubstrate,
    WateringStatus,
    WateringRecords,
    MoreInfo,
    PlantDialogs,
  },
  mixins: [pageActive],

  props: {
    id: { type: String, required: true },
    public: { type: String, default: "0" },
  },

  data() {
    return {
      icons,
      phase: "loading" as LoadPhase,
      hasEntered: false,
    };
  },

  async ionViewWillEnter() {
    // A re-entry refreshes in the background; the cached plant stays on screen meanwhile.
    const refetch = this.hasEntered;
    this.hasEntered = true;
    await this.loadPlantData(refetch);
  },

  computed: {
    ...mapState(usePlantsStore, ["byId"]),
    ...mapState(useSessionStore, ["isGuest", "userId"]),
    /** This page's plant, straight from the store so every update repaints it. */
    hasGallery(): boolean {
      return (this.plant?.images?.length ?? 0) > 0;
    },
    plant(): PlantView | null {
      return this.byId(this.plantId) ?? null;
    },
    substrateRefId(): number | undefined {
      return this.plant?.substrate?.id;
    },
    plantId() {
      return Number.parseInt(this.id);
    },
    isPublic() {
      return this.plant ? this.plant.userId !== this.userId : this.public === "1";
    },
    canEdit(): boolean {
      return !this.isPublic && !this.isGuest;
    },
    galleryImages(): readonly ImageView[] {
      return this.plant?.images ?? NO_IMAGES;
    },
  },

  methods: {
    ...mapActions(usePlantsStore, { loadPlant: "getPlant" }),
    ...mapActions(useWateringStore, { reloadRecords: "ensureRecords" }),

    t(key: string, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key, vars, fallback ?? key);
    },

    /* -------------------- DATA -------------------- */

    async loadPlantData(force = false) {
      // A plant that is already on screen stays; only an empty page shows loading or failure.
      if (!this.plant) this.phase = "loading";
      try {
        await this.loadPlant(this.plantId, force);
        this.phase = "ready";
      } catch (error) {
        this.phase = phaseFromError(error);
        console.error("Error fetching plant details:", error);
      }
    },

    async onRefresh(event: CustomEvent) {
      try {
        await Promise.all([
          this.loadPlantData(true),
          this.reloadRecords(this.plantId, { force: true }).catch(() => undefined),
        ]);
      } finally {
        (event.target as HTMLIonRefresherElement).complete();
      }
    },

    goToList() {
      this.$router.replace({ name: "plant-overview" });
    },

    dialogs() {
      return this.$refs.dialogs as InstanceType<typeof PlantDialogs>;
    },

    openWateringForm() {
      (this.$refs.records as InstanceType<typeof WateringRecords> | undefined)?.openAdd();
    },
  },
});
</script>

<style scoped>
.plant-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
}

.plant-page > * {
  min-width: 0;
}

.history-private {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--text-sm);
  color: var(--ink-soft);
}

.area-photo {
  display: grid;
  gap: var(--space-4);
  align-content: start;
}

@media (max-width: 899px) {
  .has-gallery .hero {
    display: none;
  }
}

@media (min-width: 900px) {
  .plant-page {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-areas:
      "tag tag"
      "photo status"
      "photo calendar"
      "substrate guide";
    align-items: start;
    gap: var(--space-5);
    padding: var(--space-5);
  }

  .plant-page.is-public {
    grid-template-areas:
      "tag tag"
      "photo status"
      "photo guide"
      "substrate substrate";
  }

  .area-tag {
    grid-area: tag;
  }

  .area-status {
    grid-area: status;
  }

  .area-photo {
    grid-area: photo;
  }

  .area-calendar {
    grid-area: calendar;
  }

  .area-substrate {
    grid-area: substrate;
  }

  .area-guide {
    grid-area: guide;
  }
}
</style>
