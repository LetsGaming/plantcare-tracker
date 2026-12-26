<template>
  <section class="guide" :aria-labelledby="headingId">
    <h2 :id="headingId" class="guide-title">{{ t("care.title") }}</h2>

    <p v-if="!species" class="guide-empty">
      {{ t(subject ? "care.by_name" : "care.no_species") }}
    </p>

    <div class="guide-status-row" :class="{ 'is-idle': !statusText }">
      <p class="guide-status" role="status">
        <ion-spinner v-if="status === 'loading'" name="dots" aria-hidden="true" />
        {{ statusText }}
      </p>
      <ion-button v-if="subject && status === 'idle'" size="small" fill="outline" @click="load()">
        {{ t("careGuide.show") }}
      </ion-button>
    </div>

    <div v-if="status === 'error'" class="guide-error" role="alert">
      <p class="guide-error-title">{{ t("care.error") }}</p>
      <ion-button size="small" fill="outline" @click="load(true)">
        {{ t("state.retry") }}
      </ion-button>
    </div>

    <care-scroll v-if="status === 'ready' || status === 'error'" :label="t('care.scroll_label')">
      <template v-if="status === 'ready'">
        <template v-if="profile">
          <care-identity v-if="profile.identity?.label" :label="profile.identity.label" />
          <guide-note :text="t('care.note')" />
          <care-sections :fields="profile.fields" :notes="profile.notes" />
          <care-nature
            v-if="profile.nature"
            :nature="profile.nature"
            :attribution="profile.attribution"
            :genus="profile.genus"
          />
        </template>
        <p v-else class="guide-empty">{{ t("care.no_profile") }}</p>
      </template>

      <care-links :links="links" :status="linksStatus" @load="loadLinks(true)" />
    </care-scroll>
  </section>
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonButton, IonSpinner } from "@ionic/vue";
import { mapActions, mapState } from "pinia";
import { useCareStore } from "@/features/plants/stores/care";
import localizationService from "@/shared/services/general/LocalizationService";
import GuideNote from "@/features/plants/components/GuideNote.vue";
import CareIdentity from "@/features/plants/components/CareIdentity.vue";
import CareSections from "@/features/plants/components/CareSections.vue";
import CareNature from "@/features/plants/components/CareNature.vue";
import CareScroll from "@/features/plants/components/CareScroll.vue";
import CareLinks from "@/features/plants/components/CareLinks.vue";
import type { CareLink, CareProfile, CareSubject } from "@/features/plants/types/care";

type GuideStatus = "idle" | "loading" | "error" | "ready";

const DONE_NOTICE_MS = 4000;

let guideCount = 0;

export default defineComponent({
  name: "CareGuide",
  components: {
    IonButton,
    IonSpinner,
    GuideNote,
    CareIdentity,
    CareSections,
    CareNature,
    CareLinks,
    CareScroll,
  },
  props: {
    species: { type: String as PropType<string | null>, default: null },
    name: { type: String, default: "" },
  },
  data() {
    return {
      status: "idle" as GuideStatus,
      linksStatus: "idle" as GuideStatus,
      loadToken: 0,
      doneNotice: false,
      doneTimer: null as number | null,
      headingId: `care-guide-${++guideCount}`,
    };
  },
  async mounted() {
    await this.showCached();
  },
  beforeUnmount() {
    this.reset();
  },
  watch: {
    subjectKey() {
      void this.showCached();
    },
  },
  computed: {
    ...mapState(useCareStore, ["entryFor"]),
    subject(): CareSubject | null {
      const species = this.species?.trim() ?? "";
      const name = this.name.trim();
      return species || name ? { species, name } : null;
    },
    subjectKey(): string {
      return JSON.stringify(this.subject);
    },
    profile(): CareProfile | null {
      return (this.subject && this.entryFor(this.subject)?.profile) || null;
    },
    links(): CareLink[] {
      return (this.subject && this.entryFor(this.subject)?.links) || [];
    },
    statusText(): string {
      if (this.status === "loading") return this.t("care.loading");
      return this.doneNotice ? this.t("care.ready") : "";
    },
  },
  methods: {
    ...mapActions(useCareStore, {
      fetchProfile: "loadProfile",
      fetchLinks: "loadLinks",
      loadCached: "loadCached",
    }),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    /** Drops whatever a still running load would have shown. */
    reset() {
      this.loadToken++;
      this.clearDoneNotice();
      this.status = "idle";
      this.linksStatus = "idle";
    },
    async showCached() {
      this.reset();
      const token = this.loadToken;
      const { subject } = this;
      if (!subject) return;
      const cached = await this.loadCached(subject);
      if (token !== this.loadToken || !cached) return;
      this.status = "ready";
      if (this.entryFor(subject)?.links) this.linksStatus = "ready";
    },
    async load(force = false) {
      this.reset();
      const token = this.loadToken;
      this.status = "loading";
      void this.loadLinks(force);
      try {
        await this.fetchProfile(this.subject as CareSubject, { force });
        if (token !== this.loadToken) return;
        this.status = "ready";
        this.showDoneNotice();
      } catch (error) {
        console.error("Failed to load the care profile:", error);
        if (token === this.loadToken) this.status = "error";
      }
    },
    async loadLinks(force: boolean) {
      const token = this.loadToken;
      this.linksStatus = "loading";
      try {
        await this.fetchLinks(this.subject as CareSubject, { force });
        if (token === this.loadToken) this.linksStatus = "ready";
      } catch (error) {
        console.error("Failed to load the plant links:", error);
        if (token === this.loadToken) this.linksStatus = "error";
      }
    },
    showDoneNotice() {
      this.doneNotice = true;
      this.doneTimer = window.setTimeout(() => this.clearDoneNotice(), DONE_NOTICE_MS);
    },
    clearDoneNotice() {
      if (this.doneTimer !== null) window.clearTimeout(this.doneTimer);
      this.doneTimer = null;
      this.doneNotice = false;
    },
  },
});
</script>

<style scoped>
.guide {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  /* Long content scrolls inside the card; the short states stay below this anyway. */
  max-height: 70vh;
  max-height: 70dvh;
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
  box-shadow: var(--shadow-card);
}

.guide-title {
  font-size: var(--text-lg);
}

.guide-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.guide-status-row.is-idle {
  display: contents;
}

.guide-status-row.is-idle .guide-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.guide-status {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  color: var(--ink-soft);
}

.guide-status ion-spinner {
  width: 24px;
  height: 24px;
  color: var(--ion-color-primary);
}

.guide-error {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--danger-wash);
  color: var(--ion-text-color);
}

.guide-error-title,
.guide-empty {
  margin: 0;
}

.guide-error-title {
  font-weight: 650;
}

.guide-empty {
  font-size: var(--text-sm);
  color: var(--ink-soft);
}
</style>
