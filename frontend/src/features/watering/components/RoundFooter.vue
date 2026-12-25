<template>
  <ion-footer>
    <ion-toolbar>
      <div class="footer-actions">
        <p v-if="hiddenCheckedCount" class="hidden-ticked" role="status">
          {{ t("water.hidden_ticked", { hidden: hiddenCheckedCount }) }}
        </p>
        <div class="action-row">
          <snap-button
            v-if="showSnap"
            ref="snap"
            fill="outline"
            :disabled="snapDisabled"
            @photo="$emit('photo', $event)"
            @invalid="$emit('invalid', $event)"
          />
          <ion-button
            class="log-button"
            size="large"
            color="tertiary"
            :disabled="saveDisabled"
            @click="$emit('save')"
          >
            <ion-spinner v-if="saving" name="crescent" slot="start" />
            <ion-icon v-else :icon="icons.water" slot="start" aria-hidden="true" />
            {{ saveLabel }}
          </ion-button>
        </div>
      </div>
    </ion-toolbar>
  </ion-footer>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton, IonFooter, IonIcon, IonSpinner, IonToolbar } from "@ionic/vue";
import SnapButton from "@/features/watering/components/SnapButton.vue";
import { icons } from "@/shared/theme/icons";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "RoundFooter",
  components: { IonButton, IonFooter, IonIcon, IonSpinner, IonToolbar, SnapButton },
  props: {
    hiddenCheckedCount: { type: Number, required: true },
    showSnap: { type: Boolean, required: true },
    snapDisabled: { type: Boolean, required: true },
    saveDisabled: { type: Boolean, required: true },
    saving: { type: Boolean, required: true },
    saveLabel: { type: String, required: true },
  },
  emits: ["photo", "invalid", "save"],
  setup() {
    return { icons };
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    focusSnapButton() {
      (this.$refs.snap as { focusButton?: () => void } | undefined)?.focusButton?.();
    },
  },
});
</script>

<style scoped>
.footer-actions {
  max-width: 640px;
  margin: 0 auto;
  padding: var(--space-2) var(--space-4);
}

.hidden-ticked {
  margin: 0 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--ink-soft);
  text-align: center;
}

.action-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.action-row > .snap-button {
  flex: 0 1 auto;
}

.log-button {
  flex: 1 1 0;
  min-width: 0;
  min-height: var(--tap-min);
  --padding-start: var(--space-3);
  --padding-end: var(--space-3);
  white-space: nowrap;
}

.footer-actions ion-button {
  margin: 0;
}
</style>
