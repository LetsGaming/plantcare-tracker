import InputField from "@/shared/components/formcomponent/fields/InputField.vue";
import TextareaField from "@/shared/components/formcomponent/fields/TextareaField.vue";
import PasswordField from "@/shared/components/formcomponent/fields/PasswordField.vue";
import SelectField from "@/shared/components/formcomponent/fields/SelectField.vue";
import SubstratePickerField from "@/shared/components/formcomponent/fields/SubstratePickerField.vue";
import RadioField from "@/shared/components/formcomponent/fields/RadioField.vue";
import SwitchField from "@/shared/components/formcomponent/fields/SwitchField.vue";
import DateField from "@/shared/components/formcomponent/fields/DateField.vue";
import UploadField from "@/shared/components/formcomponent/fields/UploadField.vue";

export const FIELD_COMPONENTS = {
  input: InputField,
  textarea: TextareaField,
  password: PasswordField,
  select: SelectField,
  "substrate-picker": SubstratePickerField,
  radio: RadioField,
  date: DateField,
  switch: SwitchField,
  file: UploadField,
} as const;
