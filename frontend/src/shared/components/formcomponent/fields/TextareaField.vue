<template>
  <FieldShell v-bind="shellProps" @label-click="focusControl">
    <IonTextarea
      ref="control"
      v-model="localValue"
      :rows="field.rows ?? 3"
      :auto-grow="true"
      :required="field.required"
      :enterkeyhint="field.enterkeyhint"
      :autocapitalize="field.autocapitalize"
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
import { IonTextarea } from "@ionic/vue";
import FieldShell from "@/shared/components/formcomponent/FieldShell.vue";
import { nativeTextField } from "@/shared/components/formcomponent/fieldMixins";

export default defineComponent({
  name: "TextareaFieldComponent",
  mixins: [nativeTextField],
  emits: ["update:modelValue", "blur"],
  components: { IonTextarea, FieldShell },
  props: {
    field: {
      type: Object as () => TextareaField,
      required: true,
    },
    modelValue: {
      type: String,
      default: "",
    },
  },
});
</script>
