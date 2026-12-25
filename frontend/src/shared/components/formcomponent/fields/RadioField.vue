<template>
  <FieldShell v-bind="shellProps" :boxed="false">
    <IonRadioGroup
      class="radio-group"
      :class="{ 'radio-group-invalid': !!error }"
      :value="modelValue"
      :aria-labelledby="labelId"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      @ionChange="onRadioChange"
    >
      <IonRadio
        v-for="(option, index) in field.options"
        :key="index"
        class="radio-option"
        :value="option.value"
        justify="start"
        label-placement="end"
      >
        {{ t(option.label) }}
      </IonRadio>
    </IonRadioGroup>
  </FieldShell>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonRadioGroup, IonRadio } from "@ionic/vue";
import FieldShell from "@/shared/components/formcomponent/FieldShell.vue";
import { labelledField } from "@/shared/components/formcomponent/fieldMixins";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "RadioFieldComponent",
  emits: ["update:modelValue", "blur"],
  mixins: [labelledField],
  components: { IonRadioGroup, IonRadio, FieldShell },
  props: {
    field: {
      type: Object as () => RadioField,
      required: true,
    },
    modelValue: {
      type: [String, Number, Boolean],
      default: "",
    },
  },
  mounted() {
    if (this.field.defaultValue !== undefined && this.modelValue === "") {
      this.$emit("update:modelValue", this.field.defaultValue);
    }
  },
  methods: {
    onRadioChange(event: CustomEvent) {
      this.$emit("update:modelValue", event.detail.value);
      this.$emit("blur");
    },
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.radio-group {
  display: grid;
  overflow: hidden;
  border: 1.5px solid var(--control-border);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
}

.radio-group-invalid {
  border-color: var(--ion-color-danger);
}

.radio-option {
  color: var(--ion-text-color);
  box-sizing: border-box;
  min-height: var(--tap-min);
  padding: 0 var(--space-3);
}

.radio-option + .radio-option {
  border-top: 1px solid var(--line);
}
</style>
