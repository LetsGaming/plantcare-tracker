import { defineComponent } from "vue";
import { mapActions, mapState } from "pinia";
import { useAdminHealthStore } from "@/features/admin/stores/adminHealth";
import localizationService from "@/shared/services/general/LocalizationService";

/** Loading, pull to refresh and re-check behaviour of the admin screens that list scraper sources. */
export const sourceHealthPage = defineComponent({
  data() {
    return { loading: false, failed: false };
  },
  computed: {
    ...mapState(useAdminHealthStore, ["sources", "loaded", "checking", "results", "busy"]),
  },
  async mounted() {
    await this.load();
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
