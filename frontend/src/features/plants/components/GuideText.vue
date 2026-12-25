<template>
  <div class="guide-body">
    <div v-html="html" class="guide-text" :aria-busy="busy" />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  name: "GuideText",
  props: {
    html: { type: String, required: true },
    busy: { type: Boolean, default: false },
  },
});
</script>

<style scoped>
.guide-body {
  display: grid;
  gap: var(--space-3);
}

.guide-text {
  max-width: 68ch;
  font-size: var(--text-sm);
}
</style>

<style>
.guide-text .info-header {
  margin: var(--space-4) 0 var(--space-2);
  font-size: var(--text-md);
  font-family: var(--font-display);
  color: var(--ion-text-color);
}

.guide-text .info-text-paragraph {
  margin: 0 0 var(--space-2);
  line-height: 1.55;
}

.guide-text .info-list {
  margin: 0 0 var(--space-2);
  padding-left: var(--space-5);
  list-style: disc;
}

.guide-text .info-item {
  margin-bottom: var(--space-1);
}

.guide-text .info-strong {
  color: var(--ion-text-color);
}

.guide-text .info-em {
  font-style: italic;
}
</style>
