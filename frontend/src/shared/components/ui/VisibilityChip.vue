<template>
  <span class="chip" :class="isPublic ? 'chip-public' : 'chip-private'">
    <ion-icon :icon="isPublic ? earthOutline : lockClosedOutline" aria-hidden="true" />
    {{ isPublic ? t("plantdetail.public") : t("plantdetail.private") }}
  </span>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonIcon } from "@ionic/vue";
import { earthOutline, lockClosedOutline } from "ionicons/icons";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "VisibilityChip",
  components: { IonIcon },
  props: {
    isPublic: { type: Boolean, required: true },
  },
  setup() {
    return { earthOutline, lockClosedOutline };
  },
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 650;
}

.chip ion-icon {
  width: 16px;
  height: 16px;
}

.chip-public {
  background: var(--surface-sunken);
  color: var(--ink-soft);
}

.chip-private {
  background: var(--surface-raised);
  color: var(--ink-soft);
  box-shadow: inset 0 0 0 1px var(--control-border);
}
</style>
