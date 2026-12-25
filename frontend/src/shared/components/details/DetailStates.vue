<template>
  <state-block v-if="phase === 'loading'" kind="loading" :title="loadingTitle" :skeletons="2" />
  <state-block
    v-else-if="phase === 'not-found'"
    kind="not-found"
    :placeholder-kind="kind"
    :title="t('state.not_found_title')"
    :message="t('state.not_found_message')"
    :action-label="t('state.back_to_list')"
    @action="$emit('back')"
  />
  <state-block
    v-else
    kind="error"
    :placeholder-kind="kind"
    :title="t('state.error_title')"
    :message="t('state.error_message')"
    :action-label="t('state.retry')"
    @action="$emit('retry')"
  />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import type { PlaceholderKind } from "@/shared/components/ui/PlantPlaceholder.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import type { LoadPhase } from "@/shared/utils/loadPhase";

/** What a detail screen shows while it has no item: loading, not found or failed. */
export default defineComponent({
  name: "DetailStates",
  components: { StateBlock },
  props: {
    phase: { type: String as PropType<LoadPhase>, required: true },
    kind: { type: String as PropType<PlaceholderKind>, required: true },
    loadingTitle: { type: String, required: true },
  },
  emits: ["back", "retry"],
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>
