import localizationService from "@/shared/services/general/LocalizationService";
import { fertilizerLabel } from "@/shared/utils/enumLabels";
import { formatDisplayDate } from "@/shared/utils/localDate";

const t = (key: string) => localizationService.t(key, undefined, key);

export const recordDetails = (record: WateringEntry, typeName: string | undefined): PopoverItem => {
  const fields: PopoverField[] = [
    {
      label: t("watering.records.date"),
      value: formatDisplayDate(record.date, localizationService.getLocale()),
    },
    {
      label: t("watering.records.fertilizer_used"),
      value: record.usedFertilizer ? t("common.yes") : t("common.no"),
    },
  ];

  if (record.usedFertilizer && typeName) {
    fields.push({
      label: t("watering.records.fertilizer_type"),
      value: fertilizerLabel(typeName),
    });
  }

  return { title: t("watering.records.details"), fields };
};

/** How often the records used fertilizer, in words. */
export const fertilizerUsage = (records: readonly WateringEntry[]): string => {
  if (!records.length) return t("watering.records.no_data");

  const ratio = records.filter((r) => r.usedFertilizer).length / records.length;

  if (ratio === 1) return t("watering.records.fertilizer_usage.every_time");
  if (ratio >= 0.75) return t("watering.records.fertilizer_usage.mostly");
  if (ratio >= 0.5) return t("watering.records.fertilizer_usage.about_every_second");
  if (ratio >= 0.25) return t("watering.records.fertilizer_usage.occasional");
  if (ratio > 0) return t("watering.records.fertilizer_usage.rarely");
  return t("watering.records.fertilizer_usage.never");
};
