<template>
  <div class="calendar">
    <div v-if="title || showSettingsButton" class="calendar-title-row">
      <h3 v-if="title" class="calendar-title">{{ t(title) }}</h3>
      <icon-button
        v-if="showSettingsButton"
        class="calendar-settings"
        :icon="settings"
        :label="t('calendar.settings.title')"
        @press="$emit('settings-click')"
      />
    </div>

    <div class="calendar-nav">
      <icon-button :icon="chevronBack" :label="t('a11y.previous_month')" @press="goToMonth(-1)" />
      <h3 class="calendar-month" aria-live="polite">{{ monthLabel }}</h3>
      <icon-button :icon="chevronForward" :label="t('a11y.next_month')" @press="goToMonth(1)" />
    </div>

    <calendar-grid
      :label="monthLabel"
      :weekdays="weekdays"
      :weeks="weeks"
      :focus-key="focusKey"
      :selected-date="selectedDate"
      @select="selectDay"
      @day-keydown="onKeydown"
    />

    <calendar-legend v-if="legendItems.length > 0" :legend-items="legendItems" />

    <Popover
      :event="changedEvent"
      :is-open="isPopoverOpen"
      :show-edit-button="showEditButton"
      :title="popoverItem ? popoverItem.title : t('calendar.popover.details')"
      :fields="
        popoverItem?.fields
          ? popoverItem.fields
          : [
              {
                label: t('calendar.popover.date'),
                value: selectedDateText,
              },
            ]
      "
      @dismiss="$emit('dismissed-popover')"
      @edit-click="$emit('edit-click', popoverItem)"
    />
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { chevronBack, chevronForward, settings } from "ionicons/icons";
import { mapActions, mapState } from "pinia";
import Popover from "@/features/watering/components/Popover.vue";
import IconButton from "@/shared/components/ui/IconButton.vue";
import { useCalendarStore } from "@/features/watering/stores/calendar";
import CalendarLegend from "./CalendarLegend.vue";
import CalendarGrid from "@/features/watering/components/CalendarGrid.vue";
import {
  buildDayCell,
  keyboardTarget,
  legendFor,
  monthWeeks,
  resolveWateringColors,
  weekdayHeaders,
  type DayCell,
  type LegendItem,
  type MarkerMode,
  type Weekday,
} from "@/features/watering/utils/calendarCells";
import localizationService from "@/shared/services/general/LocalizationService";
import {
  ResolvedCategoryColors,
  resolveCategoryColors,
} from "@/features/watering/utils/categoryColors";
import { dayTick } from "@/shared/utils/dayTick";
import { readCssColor, watchTheme } from "@/features/watering/utils/themeColors";
import { formatDisplayDate, parseDayKey, toDayKey } from "@/shared/utils/localDate";
import type { MarkerKind } from "@/features/watering/utils/wateringCategories";

export default defineComponent({
  name: "WateringCalendar",
  mixins: [dayTick],
  emits: ["settings-click", "update-date", "dismissed-popover", "edit-click"],
  components: {
    Popover,
    IconButton,
    CalendarLegend,
    CalendarGrid,
  },
  props: {
    title: {
      type: String,
      required: false,
    },
    showSettingsButton: {
      type: Boolean,
      default: false,
    },
    showEditButton: {
      type: Boolean,
      default: false,
    },
    dates: {
      type: Array as () => CalendarDates[],
      default: () => [],
    },
    isPopoverOpen: {
      type: Boolean,
      default: false,
    },
    popoverItem: {
      type: Object as () => PopoverItem | undefined,
      required: false,
    },
    /**
     * "watering" draws plain watered days as a filled disc, organic fertilizer as a
     * solid ring and mineral fertilizer as a dashed ring, each in its watering
     * category color; "category" paints each day in its category's own colors.
     */
    markerMode: {
      type: String as PropType<MarkerMode>,
      default: "category",
    },
  },
  data() {
    const now = new Date();
    return {
      viewYear: now.getFullYear(),
      viewMonth: now.getMonth(),
      selectedDate: "",
      changedEvent: null as Event | null,
      themeVersion: 0,
      stopWatchingTheme: () => {},
    };
  },
  setup() {
    return { chevronBack, chevronForward, settings };
  },
  async mounted() {
    this.stopWatchingTheme = watchTheme(() => {
      this.themeVersion += 1;
    });
    await this.ensureCalendarLoaded();
  },
  beforeUnmount() {
    this.stopWatchingTheme();
  },
  computed: {
    ...mapState(useCalendarStore, ["firstDayOfWeek", "wateringCategories"]),
    pageColor(): string {
      void this.themeVersion;
      return readCssColor("--ion-background-color", "#ffffff");
    },
    surfaceColor(): string {
      void this.themeVersion;
      return readCssColor("--surface-raised", "#ffffff");
    },
    wateringColors(): Record<MarkerKind, ResolvedCategoryColors> {
      void this.themeVersion;
      return resolveWateringColors(this.wateringCategories, this.pageColor, this.surfaceColor);
    },
    locale(): string {
      return localizationService.getLocale();
    },
    selectedDateText(): string {
      return this.selectedDate ? formatDisplayDate(this.selectedDate, this.locale) : "";
    },
    monthLabel(): string {
      return new Intl.DateTimeFormat(this.locale, { month: "long", year: "numeric" }).format(
        new Date(this.viewYear, this.viewMonth, 1),
      );
    },
    weekdays(): Weekday[] {
      return weekdayHeaders(this.locale, this.firstDayOfWeek);
    },
    datesByDay(): Map<string, CalendarDates[]> {
      const byDay = new Map<string, CalendarDates[]>();
      for (const entry of this.dates) {
        const key = entry.date.slice(0, 10);
        byDay.set(key, [...(byDay.get(key) ?? []), entry]);
      }
      return byDay;
    },
    focusKey(): string {
      const inView = (key: string) => {
        const parts = parseDayKey(key);
        return !!parts && parts.year === this.viewYear && parts.month - 1 === this.viewMonth;
      };
      if (this.selectedDate && inView(this.selectedDate)) return this.selectedDate;
      if (inView(this.todayKey)) return this.todayKey;
      return toDayKey(new Date(this.viewYear, this.viewMonth, 1));
    },
    weeks(): (DayCell | null)[][] {
      const dateLabel = new Intl.DateTimeFormat(this.locale, { dateStyle: "full" });
      return monthWeeks(this.viewYear, this.viewMonth, this.firstDayOfWeek, (date, day) => {
        const key = toDayKey(date);
        return buildDayCell(key, day, dateLabel.format(date), {
          entries: this.datesByDay.get(key) ?? [],
          isToday: key === this.todayKey,
          isSelected: key === this.selectedDate,
          markerMode: this.markerMode,
          wateringColors: this.wateringColors,
          customColors: this.customColors,
        });
      });
    },
    legendItems(): LegendItem[] {
      return legendFor(this.dates, {
        markerMode: this.markerMode,
        wateringColors: this.wateringColors,
        customColors: this.customColors,
      });
    },
  },
  methods: {
    ...mapActions(useCalendarStore, { ensureCalendarLoaded: "ensureLoaded" }),
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
    customColors(category: Category): ResolvedCategoryColors {
      void this.themeVersion;
      return resolveCategoryColors(category, {
        fallback: readCssColor("--ink-soft"),
        page: this.pageColor,
        surface: this.surfaceColor,
      });
    },
    goToMonth(delta: number) {
      const target = new Date(this.viewYear, this.viewMonth + delta, 1);
      this.viewYear = target.getFullYear();
      this.viewMonth = target.getMonth();
    },
    selectDay(key: string, event: Event) {
      this.changedEvent = event;
      this.selectedDate = key;
      this.$emit("update-date", key);
    },
    onKeydown(event: KeyboardEvent, key: string) {
      const target = keyboardTarget(event.key, key);
      if (!target) return;

      event.preventDefault();
      this.viewYear = target.getFullYear();
      this.viewMonth = target.getMonth();
      const targetKey = toDayKey(target);
      this.selectedDate = targetKey;
      this.$nextTick(() => {
        const button = this.$el.querySelector(`[data-day="${targetKey}"]`) as HTMLElement | null;
        button?.focus();
      });
    },
  },
});
</script>

<style scoped>
.calendar {
  width: 100%;
  box-sizing: border-box;
}

.calendar-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: 0 var(--space-2) var(--space-2);
}

.calendar-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.calendar-month {
  font-size: var(--text-lg);
  text-transform: capitalize;
  text-align: center;
}
</style>
