<template>
  <ConfirmDialog
    :is-open="isOpen"
    :title="t('form.discard_title')"
    :message="t('form.discard_message')"
    :confirm-label="t('form.discard_confirm')"
    :cancel-label="t('form.keep_editing')"
    danger
    @confirm="$emit('confirm')"
    @cancel="$emit('cancel')"
  />
</template>

<script lang="ts">
import { defineComponent } from "vue";
import ConfirmDialog from "@/shared/components/modal/ConfirmDialog.vue";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "DiscardDialog",
  components: { ConfirmDialog },
  props: { isOpen: { type: Boolean, required: true } },
  emits: ["confirm", "cancel"],
  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>
