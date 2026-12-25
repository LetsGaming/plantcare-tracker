<template>
  <FieldShell v-bind="shellProps" @label-click="focusControl">
    <IonInput
      ref="control"
      v-model="localValue"
      :type="showPassword ? 'text' : 'password'"
      :required="field.required"
      :autocomplete="field.autocomplete || 'new-password'"
      :enterkeyhint="field.enterkeyhint"
      autocapitalize="off"
      autocorrect="off"
      :aria-labelledby="labelId"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      @ionBlur="$emit('blur')"
    >
      <IconButton
        slot="end"
        :icon="showPassword ? eyeOffOutline : eyeOutline"
        :label="toggleLabel"
        :aria-pressed="showPassword ? 'true' : 'false'"
        @press="showPassword = !showPassword"
      />
    </IonInput>
  </FieldShell>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonInput } from "@ionic/vue";
import { eyeOutline, eyeOffOutline } from "ionicons/icons";
import FieldShell from "@/shared/components/formcomponent/FieldShell.vue";
import IconButton from "@/shared/components/ui/IconButton.vue";
import { nativeTextField } from "@/shared/components/formcomponent/fieldMixins";
import localizationService from "@/shared/services/general/LocalizationService";

export default defineComponent({
  name: "PasswordField",
  mixins: [nativeTextField],
  emits: ["update:modelValue", "blur"],
  components: { IonInput, FieldShell, IconButton },
  props: {
    field: {
      type: Object as () => PasswordField,
      required: true,
    },
  },
  setup() {
    return { eyeOutline, eyeOffOutline };
  },
  data() {
    return { showPassword: false };
  },
  computed: {
    toggleLabel(): string {
      return this.showPassword
        ? localizationService.t("a11y.hide_password", undefined, "Hide password")
        : localizationService.t("a11y.show_password", undefined, "Show password");
    },
  },
});
</script>
