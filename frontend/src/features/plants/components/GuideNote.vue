<template>
  <p class="note">
    <ion-icon :icon="informationCircleOutline" aria-hidden="true" />
    <span>{{ text }}</span>
  </p>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonIcon } from "@ionic/vue";
import { informationCircleOutline } from "ionicons/icons";

export default defineComponent({
  name: "GuideNote",
  components: { IonIcon },
  props: {
    text: { type: String, required: true },
  },
  setup() {
    return { informationCircleOutline };
  },
});
</script>

<style scoped>
.note {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  color: var(--ink-soft);
  font-size: var(--text-xs);
}

.note ion-icon {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
}
</style>
