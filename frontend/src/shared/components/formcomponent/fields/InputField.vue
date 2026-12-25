<template>
  <FieldShell v-bind="shellProps" @label-click="focusControl">
    <IonInput
      ref="control"
      v-model="localValue"
      :type="field.inputType || 'text'"
      :required="field.required"
      :inputmode="field.inputmode"
      :enterkeyhint="field.enterkeyhint"
      :autocomplete="field.autocomplete"
      :autocapitalize="field.autocapitalize"
      :autocorrect="field.autocorrect ?? 'off'"
      :maxlength="field.maxlength"
      :aria-labelledby="labelId"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      @ionBlur="$emit('blur')"
    />
  </FieldShell>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonInput } from "@ionic/vue";
import FieldShell from "@/shared/components/formcomponent/FieldShell.vue";
import { nativeTextField } from "@/shared/components/formcomponent/fieldMixins";

export default defineComponent({
  name: "InputFieldComponent",
  mixins: [nativeTextField],
  emits: ["update:modelValue", "blur"],
  components: { IonInput, FieldShell },
  props: {
    field: {
      type: Object as () => InputField,
      required: true,
    },
  },
});
</script>
