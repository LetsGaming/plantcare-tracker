import localizationService from "@/shared/services/general/LocalizationService";
import { hasFormValue } from "@/shared/utils/formState";

export const isFieldValid = (field: FormField, value: unknown): boolean => {
  if (!field.required) return true;
  if (field.type === "select" || field.type === "radio") {
    return (field.options as Array<{ value: unknown }>).some((option) => option.value === value);
  }
  if (field.type === "switch") return true;
  return hasFormValue(value);
};

export const requiredMessage = (field: FormField): string => {
  const t = (key: string, fallback: string) => localizationService.t(key, undefined, fallback);
  if (field.type === "select" || field.type === "radio" || field.type === "substrate-picker") {
    return t("form2.error_choose", "Please choose an option.");
  }
  if (field.type === "file") return t("form2.error_file", "Please choose a file.");
  return t("form2.error_required", "This field is required.");
};
