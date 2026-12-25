<template>
  <ion-fab vertical="bottom" horizontal="center" slot="fixed" class="scroll-top-fab">
    <ion-fab-button
      size="small"
      color="tertiary"
      :aria-label="t('a11y.scroll_top')"
      @click="$emit('press')"
    >
      <ion-icon :icon="arrowUp" aria-hidden="true" />
    </ion-fab-button>
  </ion-fab>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonFab, IonFabButton, IonIcon } from "@ionic/vue";
import { arrowUp } from "ionicons/icons";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "ScrollTopButton",
  components: { IonFab, IonFabButton, IonIcon },
  emits: ["press"],
  data() {
    return { arrowUp };
  },
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
/* Centered, the button sits over the gap between the two phone columns and not over a card's
   text. */
.scroll-top-fab {
  margin-bottom: var(--space-3);
}
</style>
