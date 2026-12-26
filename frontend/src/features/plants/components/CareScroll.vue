<template>
  <div class="care-scroll" tabindex="0" role="region" :aria-label="label" @touchstart="keepDrag">
    <slot />
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
  name: "CareScroll",
  props: {
    label: { type: String, required: true },
  },
  methods: {
    /**
     * The pull to refresh of the page only looks at the page's own scroll position, so a drag back up in
     * this area would reload the page. Overscroll stays on its default: at either end the page moves on.
     */
    keepDrag(event: Event) {
      if ((event.currentTarget as HTMLElement).scrollTop > 0) event.stopPropagation();
    },
  },
});
</script>

<style scoped>
.care-scroll {
  /* Holds the absolutely placed screen reader texts inside, or they stretch the page. */
  position: relative;
  display: grid;
  align-content: start;
  gap: var(--space-4);
  min-height: 0;
  overflow-y: auto;
  /* Room for focus rings, which the scroll box would clip; the margin gives it back. */
  margin-inline: calc(-1 * var(--space-4));
  padding: var(--space-1) var(--space-4);
}

.care-scroll:focus-visible {
  outline-offset: -3px;
}
</style>
