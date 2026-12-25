import { defineComponent } from "vue";
import { toDayKey } from "@/shared/utils/localDate";

export const msUntilNextMidnight = (): number => {
  const now = new Date();
  return (
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1).getTime() -
    now.getTime()
  );
};

/** Refreshes `todayKey` in a page that stays open across midnight. */
export const dayTick = defineComponent({
  data() {
    return { dayTick: 0, dayTimer: 0 };
  },
  computed: {
    todayKey(): string {
      void this.dayTick;
      return toDayKey(Date.now());
    },
  },
  mounted() {
    this.scheduleDayTick();
    document.addEventListener("visibilitychange", this.onDayVisibilityChange);
  },
  beforeUnmount() {
    window.clearTimeout(this.dayTimer);
    document.removeEventListener("visibilitychange", this.onDayVisibilityChange);
  },
  methods: {
    scheduleDayTick() {
      window.clearTimeout(this.dayTimer);
      this.dayTimer = window.setTimeout(() => {
        this.dayTick++;
        this.scheduleDayTick();
      }, msUntilNextMidnight());
    },
    onDayVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      this.dayTick++;
      this.scheduleDayTick();
    },
  },
});
