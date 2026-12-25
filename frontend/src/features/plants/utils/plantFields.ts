import { NAME_MAX_LENGTH } from "@/shared/utils/formLimits";

/** The form fields that adding and editing a plant share. */
export const plantFields = (isPublic: boolean, selectedName?: string): FormField[] => [
  {
    type: "input",
    modelKey: "name",
    label: "plant.field.name",
    required: true,
    autocapitalize: "words",
    maxlength: NAME_MAX_LENGTH,
    enterkeyhint: "next",
  },
  {
    type: "input",
    modelKey: "species",
    label: "plant.field.species",
    autocapitalize: "words",
    maxlength: NAME_MAX_LENGTH,
    enterkeyhint: "next",
  },
  {
    type: "substrate-picker",
    modelKey: "substrateId",
    label: "plant.field.substrate",
    placeholder: "plant.field.substrate_placeholder",
    selectedName,
  },
  {
    type: "radio",
    modelKey: "isPublic",
    label: "plant.field.visibility",
    options: [
      { value: true, label: "plant.visibility.public" },
      { value: false, label: "plant.visibility.private" },
    ],
    defaultValue: isPublic,
  },
];
