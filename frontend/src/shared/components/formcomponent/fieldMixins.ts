import { defineComponent } from "vue";
import {
  fieldErrorProp,
  focusControlRef,
  nativeInputHost,
  nextFieldId,
  syncNativeInvalid,
} from "@/shared/components/formcomponent/fieldShared";
import localizationService from "@/shared/services/general/LocalizationService";

const translated = (key: string | undefined): string =>
  key ? localizationService.t(key, undefined, key) : "";

interface ShellProps {
  label: string;
  required: boolean | undefined;
  error: string;
  hint: string;
  messageId: string;
  labelId: string;
}

/** Label, hint, error and the ids that tie them to the control in `ref="control"`. */
export const labelledField = defineComponent({
  props: {
    field: {
      type: Object as () => { label: string; hint?: string; required?: boolean },
      required: true,
    },
    ...fieldErrorProp,
  },
  data() {
    return { messageId: nextFieldId("field-msg"), labelId: nextFieldId("field-label") };
  },
  computed: {
    translatedLabel(): string {
      return translated(this.field.label);
    },
    translatedHint(): string {
      return translated(this.field.hint);
    },
    describedBy(): string | undefined {
      return this.error || this.translatedHint ? this.messageId : undefined;
    },
    /** What `FieldShell` draws around the control. */
    shellProps(): ShellProps {
      return {
        label: this.translatedLabel,
        required: this.field.required,
        error: this.error,
        hint: this.translatedHint,
        messageId: this.messageId,
        labelId: this.labelId,
      };
    },
  },
  methods: {
    focusControl() {
      focusControlRef(this.$refs.control);
    },
  },
});

/** A `labelledField` whose control is an Ionic text input or textarea. */
export const nativeTextField = defineComponent({
  mixins: [labelledField],
  emits: ["update:modelValue"],
  props: {
    modelValue: { type: [String, Number], default: "" },
  },
  computed: {
    localValue: {
      // Typed as string for IonTextarea; a number from InputField passes through unchanged.
      get(): string {
        return this.modelValue as string;
      },
      set(value: string | number) {
        this.$emit("update:modelValue", value);
      },
    },
  },
  watch: {
    error() {
      this.syncInvalid();
    },
  },
  mounted() {
    this.syncInvalid();
  },
  methods: {
    syncInvalid() {
      void syncNativeInvalid(nativeInputHost(this.$refs.control), !!this.error);
    },
  },
});
