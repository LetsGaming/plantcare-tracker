<template>
  <section :aria-labelledby="headingId">
    <h3 :id="headingId" class="section-title">{{ title }}</h3>
    <p v-if="hint" class="copy-hint">{{ hint }}</p>
    <ul class="options">
      <li v-for="substrate in substrates" :key="substrate.id">
        <button
          type="button"
          class="option break-words"
          :aria-pressed="substrate.id === selectedId"
          @click="$emit('choose', substrate.id)"
        >
          {{ substrate.name }}
        </button>
      </li>
    </ul>
  </section>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";

export default defineComponent({
  name: "PickerSection",
  props: {
    headingId: { type: String, required: true },
    title: { type: String, required: true },
    hint: { type: String, default: "" },
    substrates: { type: Array as PropType<SubstrateView[]>, required: true },
    selectedId: { type: Number as PropType<number | null>, default: null },
  },
  emits: ["choose"],
});
</script>

<style scoped src="./pickerOptions.css"></style>

<style scoped>
.section-title {
  margin: var(--space-4) var(--space-4) var(--space-2);
  color: var(--ink-soft);
  font-size: var(--text-sm);
  font-weight: 600;
}

.copy-hint {
  margin: 0 var(--space-4) var(--space-2);
  color: var(--ink-soft);
  font-size: var(--text-sm);
}
</style>
