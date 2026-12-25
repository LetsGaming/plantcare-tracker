<template>
  <BaseFormModal
    :is-open="isOpen"
    modal-title="component.edit.title"
    :form-data="editComponentData"
    :form-fields="componentFormFields"
    form-title="components.add.form_title"
    submit-label="component.edit.submit"
    :is-loading="isLoading"
    @submit="submit"
    @close="$emit('close')"
    :delete-handler="emitDelete"
    :delete-label="component.name"
    :delete-consequence="deleteConsequence"
  />
</template>

<script lang="ts">
import { NAME_MAX_LENGTH } from "@/shared/utils/formLimits";
import { defineComponent, PropType } from "vue";
import BaseFormModal from "@/shared/components/modal/BaseFormModal.vue";
import { mapActions, mapState } from "pinia";
import { useComponentsStore } from "@/features/components/stores/components";
import { finenessLabel } from "@/shared/utils/enumLabels";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "ComponentEditingModal",
  components: { BaseFormModal },
  props: {
    isOpen: { type: Boolean, required: true },
    component: { type: Object as PropType<ComponentView>, required: true },
    isLoading: { type: Boolean, default: false },
    /** Substrates of all owners that use this component; null until known. */
    usageCount: { type: Number as PropType<number | null>, default: null },
  },
  emits: ["close", "save", "delete"],
  data() {
    return {
      editComponentData: {
        name: "",
        fineness: 0,
      } as EditComponent,
    };
  },
  async created() {
    this.resetFromComponent();
    await this.ensureFinenessLevels().catch(console.error);
  },
  watch: {
    isOpen(open: boolean) {
      if (open) this.resetFromComponent();
    },
    "component.id"() {
      this.resetFromComponent();
    },
  },
  computed: {
    ...mapState(useComponentsStore, ["finenessLevels"]),
    deleteConsequence(): string {
      if (this.usageCount === null) return "";
      const key = this.usageCount === 0 ? "none" : this.usageCount === 1 ? "one" : "other";
      return localizationService.t(`modal2.component_delete_consequence.${key}`, {
        count: this.usageCount,
      });
    },
    componentFormFields(): FormField[] {
      return [
        {
          type: "input",
          modelKey: "name",
          label: "component.field.name",
          required: true,
          autocapitalize: "words",
          maxlength: NAME_MAX_LENGTH,
          enterkeyhint: "next",
        },
        {
          type: "select",
          modelKey: "fineness",
          label: "component.field.fineness",
          required: true,
          placeholder: "component.field.fineness_placeholder",
          options: this.finenessLevels.map((f) => ({
            value: f.fineness_id,
            label: finenessLabel(f.fineness_name),
          })),
        },
      ];
    },
  },
  methods: {
    ...mapActions(useComponentsStore, ["ensureFinenessLevels"]),
    submit() {
      this.$emit("save", { ...this.editComponentData });
    },
    emitDelete() {
      this.$emit("delete", this.component.id);
    },
    resetFromComponent() {
      this.editComponentData = {
        name: this.component.name,
        fineness: this.component.finenessId ?? 0,
      };
    },
  },
});
</script>
