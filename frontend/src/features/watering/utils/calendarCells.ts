import localizationService from "@/shared/services/general/LocalizationService";
import { parseDayKey } from "@/shared/utils/localDate";
import {
  DEFAULT_WATERING_TOKENS,
  resolveCategoryColors,
  type ResolvedCategoryColors,
} from "@/features/watering/utils/categoryColors";
import { readCssColor } from "@/features/watering/utils/themeColors";
import {
  markerKind,
  type MarkerKind,
  MINERAL_CATEGORY,
  NO_FERTILIZER_CATEGORY,
  ORGANIC_CATEGORY,
} from "@/features/watering/utils/wateringCategories";

type CellKind = MarkerKind | "custom";

const DAY_LABEL: Record<MarkerKind, string> = {
  water: "plantdetail.day_watered",
  organic: "plantdetail.day_organic",
  mineral: "plantdetail.day_mineral",
};

export type MarkerMode = "category" | "watering";

export interface LegendItem {
  label: string;
  color: string;
  shape: "fill" | "ring" | "dashed" | "today";
}

export interface DayCell {
  key: string;
  day: number;
  isToday: boolean;
  label: string;
  classes: Record<string, boolean>;
  style: Record<string, string> | undefined;
}

export interface Weekday {
  index: number;
  short: string;
  long: string;
}

interface MarkerPalette {
  markerMode: MarkerMode;
  wateringColors: Record<MarkerKind, ResolvedCategoryColors>;
  customColors: (category: Category) => ResolvedCategoryColors;
}

interface DayContext extends MarkerPalette {
  entries: CalendarDates[];
  isToday: boolean;
  isSelected: boolean;
}

const translate = (key: string, vars?: Record<string, string>) =>
  localizationService.t(key, vars, key);

export const weekdayHeaders = (locale: string, firstDayOfWeek: number): Weekday[] => {
  const short = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const long = new Intl.DateTimeFormat(locale, { weekday: "long" });
  // 2024-01-07 is a Sunday
  return Array.from({ length: 7 }, (_, offset) => {
    const index = (firstDayOfWeek + offset) % 7;
    const reference = new Date(2024, 0, 7 + index);
    return { index, short: short.format(reference), long: long.format(reference) };
  });
};

export const resolveWateringColors = (
  categories: readonly Category[],
  page: string,
  surface: string,
): Record<MarkerKind, ResolvedCategoryColors> => {
  const resolve = (name: string) => {
    const category = categories.find((c) => c.name === name) ?? {
      name,
      textColor: "",
      backgroundColor: "",
    };
    return resolveCategoryColors(category, {
      fallback: readCssColor(DEFAULT_WATERING_TOKENS[name]),
      page,
      surface,
    });
  };
  return {
    water: resolve(NO_FERTILIZER_CATEGORY),
    organic: resolve(ORGANIC_CATEGORY),
    mineral: resolve(MINERAL_CATEGORY),
  };
};

/** The month as rows of seven, with null for the days of the neighbouring months. */
export const monthWeeks = <T>(
  year: number,
  month: number,
  firstDayOfWeek: number,
  cellFor: (date: Date, day: number) => T,
): (T | null)[][] => {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() - firstDayOfWeek + 7) % 7;

  const cells: (T | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(cellFor(new Date(year, month, day), day));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
};

const cellKind = (entries: CalendarDates[], markerMode: MarkerMode): CellKind | null => {
  if (entries.length === 0) return null;
  if (markerMode !== "watering") return "custom";
  return markerKind(entries.map((entry) => entry.category.name));
};

export const buildDayCell = (
  key: string,
  day: number,
  dateText: string,
  context: DayContext,
): DayCell => {
  const { entries, isToday, isSelected } = context;
  const kind = cellKind(entries, context.markerMode);
  const custom = kind === "custom" ? entries[0].category : null;

  let label = dateText;
  let colors: ResolvedCategoryColors | null = null;
  if (kind && kind !== "custom") {
    label = translate(DAY_LABEL[kind], { date: dateText });
    colors = context.wateringColors[kind];
  } else if (custom) {
    colors = context.customColors(custom);
    label = translate("plantdetail.day_marked", {
      date: dateText,
      label: translate(custom.name),
    });
  } else if (isToday) label = translate("plantdetail.day_today", { date: dateText });

  return {
    key,
    day,
    isToday,
    label,
    classes: {
      "is-today": isToday,
      "is-selected": isSelected,
      "is-water": kind === "water",
      "is-organic": kind === "organic",
      "is-mineral": kind === "mineral",
      "is-custom": kind === "custom",
    },
    style: colors ? { "--marker-bg": colors.background, "--marker-fg": colors.text } : undefined,
  };
};

export const legendFor = (dates: CalendarDates[], palette: MarkerPalette): LegendItem[] => {
  if (palette.markerMode === "watering") {
    const colors = palette.wateringColors;
    return [
      { label: "plantdetail.legend_watered", color: colors.water.background, shape: "fill" },
      { label: "plantdetail.legend_organic", color: colors.organic.background, shape: "ring" },
      {
        label: "plantdetail.legend_mineral",
        color: colors.mineral.background,
        shape: "dashed",
      },
      { label: "plantdetail.legend_today", color: "var(--ion-text-color)", shape: "today" },
    ];
  }

  const seen = new Set<string>();
  const items: LegendItem[] = [];
  for (const entry of dates) {
    if (seen.has(entry.category.name)) continue;
    seen.add(entry.category.name);
    items.push({
      label: entry.category.name,
      color: palette.customColors(entry.category).background,
      shape: "fill",
    });
  }
  return items;
};

/** The day a grid navigation key moves to from `dayKey`; null for any other key. */
export const keyboardTarget = (pressed: string, dayKey: string): Date | null => {
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
  };
  const parts = parseDayKey(dayKey);
  if (!parts) return null;

  if (pressed in steps) {
    return new Date(parts.year, parts.month - 1, parts.day + steps[pressed]);
  }
  if (pressed === "PageUp" || pressed === "PageDown") {
    const delta = pressed === "PageUp" ? -1 : 1;
    return new Date(parts.year, parts.month - 1 + delta, parts.day);
  }
  return null;
};
