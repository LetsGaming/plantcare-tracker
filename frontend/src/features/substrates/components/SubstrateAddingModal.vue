<template>
  <SubstrateFormModal
    :is-open="isOpen"
    :is-loading="isLoading"
    title="substrate.add.title"
    selection-title="substrate.select_components_title"
    allow-image
    @save="$emit('save', $event)"
    @close="$emit('close')"
  />
</template>

<script lang="ts">
import { defineComponent } from "vue";
import SubstrateFormModal from "@/features/substrates/components/SubstrateFormModal.vue";

export default defineComponent({
  name: "SubstrateAddingModal",
  emits: ["close", "save"],
  components: { SubstrateFormModal },
  props: {
    isOpen: { type: Boolean, required: true },
    isLoading: { type: Boolean, default: false },
  },
});
</script>
