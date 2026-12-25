<template>
  <ion-modal v-if="mounted" :is-open="isOpen" :aria-label="dialogLabel" @did-dismiss="closeModal">
    <editing-header
      :header-title="dialogLabel"
      :show-edit-button="showEditButton"
      @edit-click="onEditClick"
      @close="closeModal"
    />
    <ion-content class="ion-padding">
      <div class="zoom-toolbar">
        <icon-button
          :icon="icons.zoomOut"
          :label="zoomOutLabel"
          :class="{ 'is-limit': atMin }"
          :aria-disabled="atMin ? 'true' : undefined"
          @press="zoomOut"
        />
        <icon-button
          :icon="icons.zoomReset"
          :label="zoomResetLabel"
          :class="{ 'is-limit': atMin }"
          :aria-disabled="atMin ? 'true' : undefined"
          @press="resetZoom"
        />
        <icon-button
          :icon="icons.zoomIn"
          :label="zoomInLabel"
          :class="{ 'is-limit': atMax }"
          :aria-disabled="atMax ? 'true' : undefined"
          @press="zoomIn"
        />
      </div>
      <div class="enlarged-image-container">
        <div
          class="zoomable-image-wrapper"
          ref="imageContainer"
          tabindex="0"
          role="group"
          :aria-label="dialogLabel"
          @keydown="onKeyDown"
          @wheel.prevent="onWheelZoom"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @mouseup="onMouseUp"
          @mouseleave="onMouseUp"
          @touchstart="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchEnd"
        >
          <img
            :src="imageUrl"
            :alt="alt || label"
            class="enlarged-image"
            decoding="async"
            draggable="false"
            :style="{
              transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoomScale})`,
            }"
          />
        </div>
      </div>
    </ion-content>
  </ion-modal>
</template>

<script lang="ts">
import { IonModal, IonContent } from "@ionic/vue";
import { defineComponent, PropType } from "vue";
import EditingHeader from "@/features/plants/components/EditingHeader.vue";
import IconButton from "@/shared/components/ui/IconButton.vue";
import { icons } from "@/shared/theme/icons";
import { ZOOM_MAX, ZOOM_MIN } from "@/features/plants/utils/zoom";
import { useZoomPan } from "@/features/plants/utils/useZoomPan";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "ImageModal",
  emits: ["close"],
  components: {
    IonModal,
    IonContent,
    EditingHeader,
    IconButton,
  },
  props: {
    isOpen: {
      type: Boolean,
      required: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    label: {
      type: String,
      default: "",
    },
    alt: {
      type: String,
      default: "",
    },
    showEditButton: {
      type: Boolean,
      default: false,
    },
    onEditClick: {
      type: Function as PropType<() => void>,
      required: false,
    },
  },
  setup(props) {
    const { mounted, release } = useMountWhileOpen(() => props.isOpen);
    return {
      mounted,
      release,
      icons,
      zoomMin: ZOOM_MIN,
      zoomMax: ZOOM_MAX,
      ...useZoomPan(() => props.imageUrl),
    };
  },
  computed: {
    dialogLabel(): string {
      const key = this.label || "a11y.image_dialog";
      return localizationService.t(key, undefined, key);
    },
    atMin(): boolean {
      return this.zoomScale <= this.zoomMin;
    },
    atMax(): boolean {
      return this.zoomScale >= this.zoomMax;
    },
    zoomInLabel(): string {
      return localizationService.t("a11y.zoom_in", undefined, "a11y.zoom_in");
    },
    zoomOutLabel(): string {
      return localizationService.t("a11y.zoom_out", undefined, "a11y.zoom_out");
    },
    zoomResetLabel(): string {
      return localizationService.t("a11y.zoom_reset", undefined, "a11y.zoom_reset");
    },
  },
  methods: {
    closeModal() {
      this.resetZoom();
      this.$emit("close");
      this.release();
    },
  },
});
</script>

<style scoped>
.zoom-toolbar {
  display: flex;
  justify-content: center;
  gap: var(--space-2);
}

.zoom-toolbar .is-limit {
  opacity: 0.5;
}

.enlarged-image-container {
  height: calc(100% - var(--tap-min));
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.zoomable-image-wrapper {
  overflow: hidden;
  touch-action: none;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
  position: relative;
  cursor: grab;
}

.zoomable-image-wrapper:active {
  cursor: grabbing;
}

.enlarged-image {
  display: block;
  width: 90%;
  height: auto;
  transition: transform 0.2s ease-in-out;
}
</style>
