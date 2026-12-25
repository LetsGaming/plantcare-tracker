<template>
  <state-block
    v-if="phase === 'loading'"
    kind="loading"
    :title="t('plantdetail.loading')"
    :skeletons="1"
  />

  <state-block
    v-else-if="phase === 'error'"
    kind="error"
    :title="t('state.error_title')"
    :message="t('state.error_message')"
    :action-label="t('state.retry')"
    @action="$emit('retry')"
  />

  <state-block
    v-else
    kind="not-found"
    :title="t('state.not_found_title')"
    :message="t('state.not_found_message')"
    :action-label="t('state.back_to_list')"
    @action="$emit('back')"
  />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import type { LoadPhase } from "@/shared/utils/loadPhase";

export default defineComponent({
  name: "PlantStates",
  components: { StateBlock },
  props: {
    phase: { type: String as PropType<LoadPhase>, required: true },
  },
  emits: ["back", "retry"],
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>
