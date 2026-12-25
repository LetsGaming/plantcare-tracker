<template>
  <BaseFormModal
    :isOpen="isOpen"
    :isLoading="isLoading"
    :modalTitle="t('plant.edit.title')"
    :formTitle="t('plant.edit.form_title')"
    :submitLabel="t('plant.edit.submit')"
    :formData="editPlantData"
    :formFields="formFields"
    :deleteHandler="onDelete"
    :deleteLabel="plant.name"
    :deleteConsequence="t('modal2.plant_delete_consequence')"
    @submit="submit"
    @close="$emit('close')"
  />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import BaseFormModal from "@/shared/components/modal/BaseFormModal.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { plantFields } from "@/features/plants/utils/plantFields";

export default defineComponent({
  name: "PlantEditingModal",
  components: {
    BaseFormModal,
  },
  emits: ["close", "save", "delete"],
  props: {
    isOpen: {
      type: Boolean,
      required: true,
    },
    isLoading: {
      type: Boolean,
      default: false,
    },
    plant: {
      type: Object as PropType<PlantView>,
      required: true,
    },
  },
  data() {
    return {
      editPlantData: {
        name: "",
        species: "",
        substrateId: null,
        isPublic: false,
      } as EditPlant,
    };
  },

  created() {
    this.resetFromPlant();
  },

  watch: {
    isOpen(open: boolean) {
      if (open) this.resetFromPlant();
    },
    "plant.id"() {
      this.resetFromPlant();
    },
  },

  computed: {
    formFields(): FormField[] {
      return plantFields(Boolean(this.plant.isPublic), this.plant.substrate?.name);
    },
  },

  methods: {
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },

    submit() {
      this.$emit("save", { ...this.editPlantData });
    },

    onDelete() {
      this.$emit("delete");
    },

    resetFromPlant() {
      this.editPlantData = {
        name: this.plant.name,
        species: this.plant.speciesName ?? "",
        substrateId: this.plant.substrate?.id ?? null,
        isPublic: this.plant.isPublic,
      };
    },
  },
});
</script>
