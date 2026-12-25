<template>
  <div class="debug-section-title">Media & Clipboard</div>
  <ion-card class="ion-no-margin ion-margin-bottom">
    <ion-card-content>
      <div class="file-upload-container">
        <input
          ref="fileInput"
          type="file"
          @change="onFileChange"
          id="file-id"
          class="hidden-input"
        />
        <label for="file-id" class="custom-file-label">
          {{ selectedFile ? selectedFile.name : "Select Image..." }}
        </label>
        <ion-button :disabled="!selectedFile" @click="uploadImage" size="small">
          <ion-icon slot="icon-only" :icon="cloudUploadOutline"></ion-icon>
        </ion-button>
      </div>
      <ion-button expand="block" fill="clear" size="small" @click="copyClipboard">
        <ion-icon slot="start" :icon="copyOutline"></ion-icon>
        Copy Sample Text
      </ion-button>
    </ion-card-content>
  </ion-card>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton, IonCard, IonCardContent, IonIcon } from "@ionic/vue";
import { cloudUploadOutline, copyOutline } from "ionicons/icons";
import ToastService from "@/shared/services/general/ToastService";

/** File upload and clipboard buttons; reports what happened through `log`. */
export default defineComponent({
  name: "DebugMedia",
  components: { IonButton, IonCard, IonCardContent, IonIcon },
  emits: ["log"],
  setup() {
    return { cloudUploadOutline, copyOutline };
  },
  data() {
    return { selectedFile: null as File | null };
  },
  methods: {
    onFileChange(e: Event) {
      const target = e.target as HTMLInputElement;
      if (target.files?.[0]) {
        this.selectedFile = target.files[0];
        this.$emit("log", "File Selected", {
          name: this.selectedFile.name,
          size: this.selectedFile.size,
        });
      }
    },

    async uploadImage() {
      if (!this.selectedFile) return;
      this.$emit("log", "Upload Image", { name: this.selectedFile.name });
      ToastService.showSuccess("Image uploaded (debug)");
      this.selectedFile = null;
      if (this.$refs.fileInput) (this.$refs.fileInput as HTMLInputElement).value = "";
    },

    async copyClipboard() {
      await navigator.clipboard.writeText("PlantCare Debug sample text");
      this.$emit("log", "Clipboard", "copied");
      ToastService.addToast({ message: "Copied", color: "primary" });
    },
  },
});
</script>

<style scoped src="./debugSection.css"></style>

<style scoped>
.file-upload-container {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--ion-color-light);
  padding: 8px;
  border-radius: 8px;
  margin-bottom: 8px;
}

.hidden-input {
  display: none;
}

.custom-file-label {
  flex: 1;
  font-size: 13px;
  color: var(--ion-color-dark);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-left: 8px;
}
</style>
