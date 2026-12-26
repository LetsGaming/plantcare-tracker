<template>
  <div class="identity">
    <p class="identity-label break-words">{{ t("care.recognised", { label }) }}</p>
    <p class="identity-hint">{{ t("care.recognised_hint") }}</p>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "CareIdentity",
  props: {
    label: { type: String, required: true },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
  },
});
</script>

<style scoped>
.identity {
  display: grid;
  gap: var(--space-1);
}

.identity-label,
.identity-hint {
  margin: 0;
}

.identity-label {
  font-size: var(--text-sm);
  font-weight: 650;
}

.identity-hint {
  color: var(--ink-soft);
  font-size: var(--text-xs);
}
</style>
