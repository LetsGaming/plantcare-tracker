<template>
  <section
    class="state"
    :class="[`state-${kind}`, { 'state-compact': compact }]"
    :aria-busy="kind === 'loading'"
    role="status"
  >
    <template v-if="kind === 'loading'">
      <div class="skeleton-grid" aria-hidden="true">
        <div v-for="n in skeletons" :key="n" class="skeleton-card">
          <div class="skeleton-image" />
          <div class="skeleton-line" />
          <div class="skeleton-line short" />
        </div>
      </div>
      <span class="sr-only">{{ title }}</span>
    </template>

    <template v-else>
      <PlantPlaceholder v-if="!compact" :kind="placeholderKind" :seed="kind" class="art" />
      <div class="text">
        <component :is="compact ? 'p' : 'h2'" class="title">{{ title }}</component>
        <p v-if="message" class="message">{{ message }}</p>
      </div>
      <ion-button v-if="actionLabel" class="action" @click="$emit('action')">
        {{ actionLabel }}
      </ion-button>
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonButton } from "@ionic/vue";
import PlantPlaceholder, { PlaceholderKind } from "./PlantPlaceholder.vue";

export type StateKind = "loading" | "empty" | "error" | "not-found";

/** Loading, empty, error and not-found for any list or detail screen, always with the next step when there is one. */
export default defineComponent({
  name: "StateBlock",
  components: { IonButton, PlantPlaceholder },
  props: {
    kind: { type: String as PropType<StateKind>, required: true },
    title: { type: String, default: "" },
    message: { type: String, default: "" },
    actionLabel: { type: String, default: "" },
    placeholderKind: { type: String as PropType<PlaceholderKind>, default: "plant" },
    skeletons: { type: Number, default: 4 },
    /** One row without the illustration, for an empty section inside a page that has content. */
    compact: { type: Boolean, default: false },
  },
  emits: ["action"],
});
</script>

<style scoped>
.state {
  width: 100%;
  max-width: 520px;
  margin: var(--space-6) auto;
  padding: 0 var(--space-4);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--space-3);
}

.state-loading {
  max-width: var(--content-max);
}

.art {
  width: 148px;
  height: 148px;
  min-height: 0;
  border-radius: var(--radius-lg);
}

.text {
  display: grid;
  gap: var(--space-3);
}

.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 650;
}

.state-compact {
  max-width: none;
  margin: 0;
  padding: var(--space-3) var(--space-4);
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: space-between;
  text-align: start;
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}

.state-compact .text {
  flex: 1 1 200px;
  gap: var(--space-1);
}

.state-compact .title {
  font-size: var(--text-md);
}

.state-compact .action {
  margin: 0;
}

.message {
  margin: 0;
  color: var(--ink-soft);
}

.action {
  margin-top: var(--space-2);
}

.state-error .art {
  filter: grayscale(0.6);
}

.skeleton-grid {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: var(--space-4);
}

.skeleton-card {
  background: var(--surface-raised);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  display: grid;
  gap: var(--space-2);
}

.skeleton-image,
.skeleton-line {
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  animation: skeleton-pulse 1.4s ease-in-out infinite;
}

.skeleton-image {
  aspect-ratio: 1 / 1;
}

.skeleton-line {
  height: 14px;
}

.skeleton-line.short {
  width: 60%;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .skeleton-image,
  .skeleton-line {
    animation: none;
  }
}

@keyframes skeleton-pulse {
  50% {
    opacity: 0.5;
  }
}
</style>
