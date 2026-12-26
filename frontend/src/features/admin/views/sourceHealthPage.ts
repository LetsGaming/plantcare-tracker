import { defineComponent } from "vue";
import { mapActions, mapState } from "pinia";
import { useAdminHealthStore } from "@/features/admin/stores/adminHealth";
import localizationService from "@/shared/services/general/LocalizationService";
import { isActive, pageActive } from "@/shared/utils/pageActive";

export const HEALTH_POLL_MS = 3000;
/** A check queued behind other scrapes takes minutes, not longer than this. */
export const HEALTH_POLL_LIMIT_MS = 5 * 60 * 1000;

export const sourceHealthPage = defineComponent({
  mixins: [pageActive],
  data() {
    return {
      loading: false,
      failed: false,
      pollTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      /** Raised on every stop, so a poll that is still in flight does not schedule another. */
      pollRun: 0,
    };
  },
  computed: {
    ...mapState(useAdminHealthStore, ["sources", "loaded", "results", "busy", "anyChecking"]),
  },
  watch: {
    anyChecking: "syncPolling",
    pageActive: "syncPolling",
  },
  async mounted() {
    await this.load();
  },
  beforeUnmount() {
    this.stopPolling();
  },
  methods: {
    ...mapActions(useAdminHealthStore, { loadHealth: "load", recheckSource: "recheck" }),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    async load(): Promise<void> {
      this.loading = true;
      this.failed = false;
      try {
        await this.loadHealth();
      } catch (error) {
        this.failed = true;
        console.error("Loading source health failed:", error);
      } finally {
        this.loading = false;
      }
      this.syncPolling();
    },
    syncPolling(): void {
      this.stopPolling();
      if (this.anyChecking && isActive(this)) {
        this.schedulePoll(Date.now() + HEALTH_POLL_LIMIT_MS);
      }
    },
    stopPolling(): void {
      this.pollRun += 1;
      clearTimeout(this.pollTimer);
    },
    schedulePoll(deadline: number): void {
      const run = this.pollRun;
      this.pollTimer = setTimeout(async () => {
        try {
          await this.loadHealth();
          this.failed = false;
        } catch (error) {
          console.error("Polling source health failed:", error);
        }
        if (run === this.pollRun && this.anyChecking && Date.now() < deadline) {
          this.schedulePoll(deadline);
        }
      }, HEALTH_POLL_MS);
    },
    async handleRefresh(event: CustomEvent): Promise<void> {
      await this.load();
      (event.target as HTMLIonRefresherElement).complete();
    },
    async recheck(source: SourceHealth): Promise<void> {
      try {
        await this.recheckSource(source.key);
      } catch (error) {
        console.error("Source re-check failed:", error);
      }
    },
  },
});
