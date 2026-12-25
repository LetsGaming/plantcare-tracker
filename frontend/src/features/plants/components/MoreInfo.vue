<template>
  <section class="guide" :aria-labelledby="headingId">
    <h2 :id="headingId" class="guide-title">{{ t("moreinfo2.guide_title") }}</h2>

    <div class="guide-status-row" :class="{ 'is-idle': !statusText }">
      <p class="guide-status" role="status">
        <ion-spinner v-if="status === 'loading'" name="dots" aria-hidden="true" />
        {{ statusText }}
      </p>
      <ion-button v-if="status === 'idle'" size="small" fill="outline" @click="load()">
        {{ t("careGuide.show") }}
      </ion-button>
      <ion-button v-else-if="status === 'loading'" size="small" fill="outline" @click="stop">
        {{ t("moreinfo2.stop") }}
      </ion-button>
      <ion-button v-else-if="status === 'stopped'" size="small" fill="outline" @click="load(true)">
        {{ t("state.retry") }}
      </ion-button>
    </div>

    <div v-if="status === 'error'" class="guide-error" role="alert">
      <p class="guide-error-title">{{ t("moreinfo2.error") }}</p>
      <p v-if="hasContent" class="guide-error-note">{{ t("moreinfo2.error_partial") }}</p>
      <ion-button size="small" fill="outline" @click="load(true)">
        {{ t("state.retry") }}
      </ion-button>
    </div>

    <p v-else-if="status === 'ready' && !hasContent" class="guide-empty">
      {{ t("moreinfo2.empty") }}
    </p>

    <template v-if="hasContent && status !== 'idle'">
      <guide-note :text="noteText" />

      <guide-text v-if="ai" :html="ai" :busy="status === 'loading'" />

      <guide-links v-if="links.length > 0" :links="links" />
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton, IonSpinner } from "@ionic/vue";
import { mapActions, mapState } from "pinia";
import { moreInfoKey, useMoreInfoStore } from "@/features/plants/stores/moreInfo";
import localizationService from "@/shared/services/general/LocalizationService";
import GuideNote from "@/features/plants/components/GuideNote.vue";
import GuideLinks from "@/features/plants/components/GuideLinks.vue";
import GuideText from "@/features/plants/components/GuideText.vue";

type GuideStatus = "idle" | "loading" | "error" | "ready" | "stopped";

const DONE_NOTICE_MS = 4000;

let guideCount = 0;

export default defineComponent({
  name: "MoreInfo",
  components: {
    IonButton,
    IonSpinner,
    GuideNote,
    GuideLinks,
    GuideText,
  },
  props: {
    plantName: {
      type: String,
      required: true,
    },
    /** False while the page hosting the guide is hidden; a running stream is aborted. */
    active: {
      type: Boolean,
      default: true,
    },
  },
  data() {
    return {
      status: "idle" as GuideStatus,
      loadToken: 0,
      stopped: false,
      streamed: false,
      doneNotice: false,
      doneTimer: null as number | null,
      headingId: `care-guide-${++guideCount}`,
    };
  },
  async mounted() {
    await this.showCached();
  },
  beforeUnmount() {
    this.abort();
  },
  watch: {
    isStreaming(active: boolean) {
      if (active) this.streamed = true;
    },
    plantName(_current: string, previous: string) {
      this.abort(previous);
      void this.showCached();
    },
    active(isActive: boolean) {
      if (!isActive) this.abort();
    },
  },
  computed: {
    ...mapState(useMoreInfoStore, ["infoFor", "streaming", "byKey"]),
    isStreaming(): boolean {
      return !!this.streaming[moreInfoKey(this.plantName, localizationService.getLocale())];
    },
    /** The guide for this plant; the store updates it while the stream runs. */
    infos(): MoreInfo[] {
      return this.infoFor(this.plantName);
    },
    ai(): string {
      return this.infos
        .map((info) => info.ai)
        .filter(Boolean)
        .join("");
    },
    links(): string[] {
      return [...new Set(this.infos.flatMap((info) => info.links))];
    },
    hasStoredGuide(): boolean {
      return !!this.byKey[moreInfoKey(this.plantName, localizationService.getLocale())];
    },
    hasContent(): boolean {
      return this.ai.length > 0 || this.links.length > 0;
    },
    statusText(): string {
      if (this.status === "loading") return this.t("moreinfo2.writing");
      if (this.status === "stopped") return this.t("moreinfo2.stopped");
      return this.doneNotice ? this.t("moreinfo2.done") : "";
    },
    noteText(): string {
      const parts: string[] = [];
      if (this.ai) parts.push(this.t("moreinfo2.disclaimer_ai"));
      if (this.links.length > 0) parts.push(this.t("moreinfo2.disclaimer_links"));
      return parts.join(" ");
    },
  },
  methods: {
    ...mapActions(useMoreInfoStore, ["ensureInfo", "stopInfo", "loadCached"]),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    async showCached() {
      const token = ++this.loadToken;
      this.status = "idle";
      const cached = await this.loadCached(this.plantName);
      if (token === this.loadToken && cached) this.status = "ready";
    },
    /** Ends a running stream and returns to the start state, or to the cached guide. */
    abort(plantName?: string) {
      this.loadToken++;
      this.clearDoneNotice();
      if (this.status === "loading") {
        this.stopInfo(plantName ?? this.plantName);
        this.status = "idle";
      }
    },
    async load(force = false) {
      const token = ++this.loadToken;
      this.clearDoneNotice();
      this.stopped = false;
      this.streamed = this.isStreaming;
      this.status = "loading";
      try {
        await this.ensureInfo(this.plantName, { force });
        if (token !== this.loadToken) return;
        if (this.stopped) {
          this.status = "stopped";
          return;
        }
        this.status = this.hasStoredGuide ? "ready" : "idle";
        if (this.status === "ready" && this.streamed) this.showDoneNotice();
      } catch (error) {
        console.error("Failed to fetch more info:", error);
        if (token === this.loadToken) this.status = "error";
      }
    },
    stop() {
      this.stopped = true;
      this.stopInfo(this.plantName);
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
  display: grid;
  gap: var(--space-3);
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

.guide-error p {
  margin: 0;
}

.guide-error-title {
  font-weight: 650;
}

.guide-error-note,
.guide-empty {
  font-size: var(--text-sm);
  color: var(--ink-soft);
}

.guide-empty {
  margin: 0;
}
</style>
