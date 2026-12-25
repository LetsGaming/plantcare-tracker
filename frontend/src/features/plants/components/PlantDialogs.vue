<template>
  <PlantEditingModal
    v-if="plant"
    :is-open="showEditModal"
    :plant="plant"
    :is-loading="isEditLoading"
    @close="showEditModal = false"
    @save="handlePlantSave"
    @delete="handlePlantDelete"
  />
  <ImageUploadModal
    :is-open="showUploadModal"
    :card-title="t('image.upload.for_name', { name: plant?.name ?? '' })"
    @close="showUploadModal = false"
    @submit="onImageUpload"
    :is-loading="isImageLoading"
  />
  <ImageEditingModal
    v-if="editableImage"
    :is-open="showImageEditModal"
    :image="editableImage"
    entity-type="plant"
    @close="showImageEditModal = false"
    @edited="handleImageEdited"
  />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { mapActions } from "pinia";
import { usePlantsStore } from "@/features/plants/stores/plants";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";
import PlantEditingModal from "@/features/plants/components/PlantEditingModal.vue";
import ImageUploadModal from "@/shared/components/images/ImageUploadModal.vue";
import ImageEditingModal from "@/features/plants/components/ImageEditingModal.vue";

export default defineComponent({
  name: "PlantDialogs",
  components: {
    PlantEditingModal,
    ImageUploadModal,
    ImageEditingModal,
  },
  props: {
    plantId: { type: Number, required: true },
    plant: { type: Object as PropType<PlantView | null>, default: null },
  },
  data() {
    return {
      showEditModal: false,
      showUploadModal: false,

      enlargedImage: null as ImageView | null,
      showImageEditModal: false,

      isEditLoading: false,
      isImageLoading: false,
    };
  },
  computed: {
    /** The image editor still reads the legacy image shape. */
    editableImage(): Image | null {
      const image = this.enlargedImage;
      if (!image) return null;
      return {
        id: image.id,
        url: image.url,
        date: new Date(image.dateMs).toISOString(),
        date_millis: image.dateMs,
      };
    },
  },
  methods: {
    ...mapActions(usePlantsStore, {
      loadPlant: "getPlant",
      savePlant: "editPlant",
      removePlant: "deletePlant",
      uploadPlantImage: "uploadPlantImage",
    }),

    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },

    /* -------------------- EDIT -------------------- */

    openEdit() {
      this.showEditModal = true;
    },

    async handlePlantSave(payload: EditPlant) {
      if (!this.plant) return;

      this.isEditLoading = true;
      try {
        // Optimistic: the page has already re-rendered from the store.
        await this.savePlant(this.plant.id, payload);
        ToastService.showSuccess({ key: "plant.edit.success" });
        this.showEditModal = false;
      } catch (error) {
        // handleRequest has shown the toast; the store was rolled back and
        // the page shows the previous state. Keep the modal open.
        console.error("Edit plant failed:", error);
      } finally {
        this.isEditLoading = false;
      }
    },

    async handlePlantDelete() {
      if (!this.plant) return;
      const plantId = this.plant.id;

      // Optimistic: the plant is removed from the cache immediately, so
      // navigate right away; the overview already renders without it.
      this.showEditModal = false;
      this.$router.replace({ name: "plant-overview" });

      try {
        await this.removePlant(plantId);
        ToastService.showSuccess({ key: "plant.delete.success" });
      } catch (error) {
        // handleRequest has shown the toast; the rollback re-inserted the
        // plant, and the overview re-derived it back into the list.
        console.error("Delete plant failed:", error);
      }
    },

    /* -------------------- IMAGES -------------------- */

    openUpload() {
      this.showUploadModal = true;
    },

    async onImageUpload(fileItem: AddImage) {
      if (!this.plant) return;

      try {
        this.isImageLoading = true;
        // The store refreshes this plant itself; the gallery re-renders from it.
        await this.uploadPlantImage(this.plant.id, fileItem.file, fileItem.date);
        this.showUploadModal = false;
      } catch (error) {
        console.error("Error uploading image:", error);
      } finally {
        this.isImageLoading = false;
      }
    },

    editImage(image: ImageView) {
      this.enlargedImage = image;
      this.showImageEditModal = true;
    },

    async handleImageEdited() {
      // Images are edited via ImageService and are embedded in the plant
      // object: force-refresh this plant; the gallery re-renders from the store.
      await this.loadPlant(this.plantId, true).catch(() => undefined);
      this.showImageEditModal = false;
    },
  },
});
</script>
