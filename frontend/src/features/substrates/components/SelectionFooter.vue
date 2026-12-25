<template>
  <IonFooter class="ion-no-border">
    <div class="step-footer">
      <p v-if="!valid" class="selection-hint" role="status">
        {{ hint }}
      </p>
      <div class="action-buttons">
        <IonButton fill="outline" color="medium" :disabled="isLoading" @click="$emit('back')">
          {{ t("action.back") }}
        </IonButton>

        <IonButton
          class="save-button"
          color="primary"
          :disabled="isLoading || !valid"
          @click="$emit('save')"
        >
          <IonSpinner v-if="isLoading" name="crescent" />
          <span v-else>{{ t("substrate.save") }}</span>
        </IonButton>
      </div>
    </div>
  </IonFooter>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonFooter, IonButton, IonSpinner } from "@ionic/vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "SelectionFooter",
  components: { IonFooter, IonButton, IonSpinner },
  props: {
    valid: { type: Boolean, required: true },
    hint: { type: String, required: true },
    isLoading: { type: Boolean, default: false },
  },
  emits: ["back", "save"],
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.step-footer {
  display: grid;
  gap: var(--space-2);
  max-width: 720px;
  margin: 0 auto;
  padding: var(--space-3) var(--space-4);
  box-sizing: border-box;
  border-top: 1px solid var(--line);
  background: var(--ion-toolbar-background);
}

.selection-hint {
  margin: 0;
  color: var(--ion-text-color);
  font-size: var(--text-sm);
  font-weight: 600;
}

.action-buttons {
  display: flex;
  gap: var(--space-3);
}

.action-buttons ion-button {
  flex: 1;
  margin: 0;
}
</style>
