<template>
  <FieldShell v-bind="shellProps" @label-click="openSelect">
    <IonSelect
      ref="control"
      v-model="localValue"
      :placeholder="translatedPlaceholder"
      :cancel-text="t('common.cancel')"
      :ok-text="t('label.select.ok')"
      :aria-labelledby="labelId"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      @ionBlur="$emit('blur')"
      @ionDismiss="$emit('blur')"
    >
      <IonSelectOption
        v-for="option in field.options"
        :key="String(option.value)"
        :value="option.value"
      >
        {{ t(option.label, undefined, option.label) }}
      </IonSelectOption>
    </IonSelect>
  </FieldShell>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonSelect, IonSelectOption } from "@ionic/vue";
import FieldShell from "@/shared/components/formcomponent/FieldShell.vue";
import { labelledField } from "@/shared/components/formcomponent/fieldMixins";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "SelectFieldComponent",
  emits: ["update:modelValue", "blur"],
  mixins: [labelledField],
  components: { IonSelect, IonSelectOption, FieldShell },
  props: {
    field: {
      type: Object as () => SelectField,
      required: true,
    },
    modelValue: {
      type: [String, Number],
      default: "",
    },
  },
  computed: {
    translatedPlaceholder(): string {
      return localizationService.t(
        this.field.placeholder || "",
        undefined,
        this.field.placeholder || "",
      );
    },
    localValue: {
      get() {
        return this.modelValue;
      },
      set(val: string | number | null) {
        this.$emit("update:modelValue", val);
      },
    },
  },
  methods: {
    t(key: string | undefined, vars?: Record<string, string | number>, fallback?: string) {
      return localizationService.t(key || "", vars, fallback || key || "");
    },
    openSelect() {
      const select = (this.$refs.control as { $el?: HTMLElement } | undefined)?.$el;
      select?.click();
    },
  },
});
</script>
