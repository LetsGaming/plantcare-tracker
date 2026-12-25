<template>
  <table class="calendar-grid" role="grid" :aria-label="label">
    <thead>
      <tr>
        <th v-for="weekday in weekdays" :key="weekday.index" scope="col" :abbr="weekday.long">
          {{ weekday.short }}
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="(week, weekIndex) in weeks" :key="weekIndex">
        <td v-for="(cell, cellIndex) in week" :key="cellIndex">
          <button
            v-if="cell"
            type="button"
            class="day"
            :class="cell.classes"
            :style="cell.style"
            :data-day="cell.key"
            :tabindex="cell.key === focusKey ? 0 : -1"
            :aria-label="cell.label"
            :aria-pressed="cell.key === selectedDate"
            :aria-current="cell.isToday ? 'date' : undefined"
            @click="$emit('select', cell.key, $event)"
            @keydown="$emit('day-keydown', $event, cell.key)"
          >
            <span class="day-number">{{ cell.day }}</span>
          </button>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { DayCell, Weekday } from "@/features/watering/utils/calendarCells";

export default defineComponent({
  name: "CalendarGrid",
  props: {
    label: { type: String, required: true },
    weekdays: { type: Array as PropType<Weekday[]>, required: true },
    weeks: { type: Array as PropType<(DayCell | null)[][]>, required: true },
    focusKey: { type: String, required: true },
    selectedDate: { type: String, required: true },
  },
  emits: ["select", "day-keydown"],
});
</script>

<style scoped>
.calendar-grid {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}

.calendar-grid th {
  padding: var(--space-1) 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--ink-soft);
  text-align: center;
}

.calendar-grid td {
  padding: 0;
  text-align: center;
}

.day {
  display: grid;
  place-items: center;
  width: 100%;
  min-height: var(--tap-min);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ion-text-color);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.day:hover {
  background: var(--surface-sunken);
}

.day.is-selected {
  background: var(--surface-sunken);
}

.day.is-today {
  box-shadow: inset 0 0 0 2px var(--ion-text-color);
  font-weight: 700;
}

.day-number {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  box-sizing: border-box;
  border-radius: 50%;
  font-variant-numeric: tabular-nums;
}

.is-water .day-number {
  background: var(--marker-bg);
  color: var(--marker-fg);
  font-weight: 700;
}

.is-custom .day-number {
  background: var(--marker-bg);
  color: var(--marker-fg);
  font-weight: 700;
}

.is-organic .day-number {
  border: 3px solid var(--marker-bg);
  font-weight: 700;
}

.is-mineral .day-number {
  border: 3px dashed var(--marker-bg);
  font-weight: 700;
}
</style>
