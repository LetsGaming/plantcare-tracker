<template>
  <div class="steps-bar">
    <p class="steps-label">{{ t("modal2.step_of", { current: step, total: 2 }) }}</p>
    <ol class="steps" :aria-label="t('modal2.steps_label')">
      <li
        v-for="(name, index) in stepNames"
        :key="name"
        class="step"
        :class="{ done: step > index + 1, current: step === index + 1 }"
        :aria-current="step === index + 1 ? 'step' : undefined"
      >
        <span class="step-bar" aria-hidden="true" />
        <span class="step-name">{{ name }}</span>
      </li>
    </ol>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "FormSteps",
  props: {
    step: { type: Number, required: true },
  },
  computed: {
    stepNames(): string[] {
      return [this.t("modal2.step_details"), this.t("modal2.step_components")];
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.steps-bar {
  padding: var(--space-3) var(--space-4) var(--space-2);
  background: var(--ion-toolbar-background);
}

.steps-label {
  margin: 0 0 var(--space-2);
  color: var(--ink-soft);
  font-size: var(--text-sm);
  font-weight: 600;
}

.steps {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.step {
  display: grid;
  gap: var(--space-1);
  color: var(--ink-soft);
  font-size: var(--text-xs);
}

.step-bar {
  height: 4px;
  border-radius: 2px;
  background: var(--line);
}

.step.done .step-bar,
.step.current .step-bar {
  background: var(--ion-color-primary);
}

.step.current {
  color: var(--ion-text-color);
  font-weight: 700;
}
</style>
