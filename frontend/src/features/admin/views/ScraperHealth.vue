<template>
  <ion-page>
    <admin-header :title="t('admin.scrapers.title')" back-href="/tabs/admin">
      <template #actions>
        <icon-button
          :icon="reloadIcon"
          :label="t('admin2.reload')"
          :disabled="loading"
          @press="load"
        />
      </template>
    </admin-header>

    <ion-content>
      <ion-refresher slot="fixed" @ionRefresh="handleRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>

      <div class="page">
        <p class="intro">{{ t("admin.scrapers.description") }}</p>

        <state-block
          v-if="loading && !loaded"
          kind="loading"
          :title="t('state.loading')"
          :skeletons="3"
        />

        <state-block
          v-else-if="failed && !loaded"
          kind="error"
          :title="t('state.error_title')"
          :message="t('state.error_message')"
          :action-label="t('state.retry')"
          @action="load"
        />

        <template v-else>
          <source-status-strip v-if="loaded" :sources="sources" />

          <refresh-error-banner v-if="failed" :busy="loading" @retry="load" />

          <p v-if="loaded && sources.length === 0" class="intro">
            {{ t("admin.scrapers.empty") }}
          </p>

          <section v-for="group in groups" :key="group.kind" class="group">
            <div class="group-header">
              <h2 class="group-title">{{ t(`admin.scrapers.section.${group.kind}`) }}</h2>
              <ion-button
                v-if="group.kind === 'sales'"
                fill="outline"
                class="check-all"
                :disabled="busy"
                @click="checkAll"
              >
                {{ t("admin3.check_all") }}
              </ion-button>
            </div>

            <p v-if="group.kind === 'sales'" class="progress" role="status" aria-live="polite">
              <template v-if="batch">
                {{ t("admin3.check_all_progress", { done: batch.done, total: batch.total }) }}
              </template>
            </p>
            <p v-else class="note">{{ t("admin3.search_note") }}</p>

            <ul class="rows">
              <source-row
                v-for="source in group.sources"
                :key="source.key"
                :source="source"
                :result="results[source.key] ?? null"
                :checkable="source.kind === 'sales'"
                :checking="checking === source.key"
                :disabled="busy"
                @recheck="recheck"
              />
            </ul>
          </section>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonPage, IonContent, IonRefresher, IonRefresherContent, IonButton } from "@ionic/vue";
import { reloadOutline } from "ionicons/icons";

import AdminHeader from "@/shared/components/AdminHeader.vue";
import RefreshErrorBanner from "@/shared/components/RefreshErrorBanner.vue";
import SourceRow from "@/features/admin/components/SourceRow.vue";
import SourceStatusStrip from "@/features/admin/components/SourceStatusStrip.vue";
import IconButton from "@/shared/components/ui/IconButton.vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import { mapActions, mapState } from "pinia";
import { useAdminHealthStore } from "@/features/admin/stores/adminHealth";
import { sourceHealthPage } from "@/features/admin/views/sourceHealthPage";

const KIND_ORDER: SourceKind[] = ["sales", "search"];

export default defineComponent({
  name: "ScraperHealth",
  mixins: [sourceHealthPage],
  components: {
    IonPage,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonButton,
    AdminHeader,
    IconButton,
    RefreshErrorBanner,
    SourceRow,
    SourceStatusStrip,
    StateBlock,
  },
  data() {
    return {
      reloadIcon: reloadOutline,
    };
  },
  computed: {
    ...mapState(useAdminHealthStore, ["batch"]),
    groups(): { kind: SourceKind; sources: SourceHealth[] }[] {
      return KIND_ORDER.map((kind) => ({
        kind,
        sources: this.sources.filter((s) => s.kind === kind),
      })).filter((group) => group.sources.length > 0);
    },
  },
  methods: {
    ...mapActions(useAdminHealthStore, {
      recheckEverySource: "recheckAll",
    }),
    async checkAll(): Promise<void> {
      await this.recheckEverySource();
    },
  },
});
</script>

<style scoped src="./adminPage.css"></style>

<style scoped>
.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4) 0;
}

.check-all {
  margin: 0;
  min-height: var(--tap-min);
}

.progress,
.note {
  margin: var(--space-1) var(--space-4) var(--space-2);
  font-size: var(--text-sm);
  color: var(--ink-soft);
}

.progress:empty {
  display: none;
}
</style>
