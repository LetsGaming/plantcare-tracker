import { contrastTextColor } from "@/features/watering/utils/categoryColors";
import localizationService from "@/shared/services/general/LocalizationService";
import { formatDisplayDate } from "@/shared/utils/localDate";

const pad = (value: number) => String(value).padStart(2, "0");

/** Local calendar day of a timestamp as yyyy-MM-dd, the key reminders are stored under. */
export const dayKey = (millis: number): string => {
  const date = new Date(millis);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Local midnight of a yyyy-MM-dd key. */
export const keyToMillis = (key: string): number => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).getTime();
};

const t = (key: string, vars?: Record<string, string>) => localizationService.t(key, vars, key);

export const shortDate = (day: string): string => {
  const millis = keyToMillis(day);
  if (!millis) return day;
  return formatDisplayDate(millis, localizationService.getLocale());
};

export const reminderPopover = (item: CalendarDates): PopoverItem => ({
  title: t("calendar2.reminder_on", { date: shortDate(item.date) }),
  fields: [
    { label: t("calendar2.category"), value: item.category.name },
    { label: t("calendar2.text_color"), value: contrastTextColor(item.category.backgroundColor) },
    { label: t("calendar2.background"), value: item.category.backgroundColor },
  ],
});

/** A fresh field list for the reminder form; the category options are filled in later. */
export const reminderFields = (): FormField[] => [
  {
    modelKey: "date",
    label: "calendar.reminder.form.date",
    type: "date",
    mode: "date",
    required: true,
  },
  {
    modelKey: "category",
    label: "calendar.reminder.form.category",
    type: "select",
    required: true,
    placeholder: "final3.pick_category",
    hint: "",
    options: [] as { label: string; value: string }[],
  },
];
