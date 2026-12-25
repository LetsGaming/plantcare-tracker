import { finenessLabel } from "@/shared/utils/enumLabels";
import { NAME_MAX_LENGTH } from "@/shared/utils/formLimits";

/** The form fields that adding and editing a component share. */
export const componentFields = (
  finenessKey: "finenessId" | "fineness",
  levels: readonly APIFinenessLevel[],
): FormField[] => [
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
    modelKey: finenessKey,
    label: "component.field.fineness",
    required: true,
    placeholder: "component.field.fineness_placeholder",
    options: levels.map((level) => ({
      value: level.fineness_id,
      label: finenessLabel(level.fineness_name),
    })),
  },
];
