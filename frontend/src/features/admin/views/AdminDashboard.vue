<template>
  <ion-page>
    <admin-header :title="t('admin.title')" back-href="/tabs/plants" />

    <ion-content>
      <ion-refresher slot="fixed" @ionRefresh="handleRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>

      <div class="page">
        <p class="intro">{{ t("admin.dashboard.intro") }}</p>

        <state-block
          v-if="loading && !loaded"
          kind="loading"
          :title="t('state.loading')"
          :skeletons="2"
        />

        <state-block
          v-else-if="failed && !loaded"
          kind="error"
          :title="t('state.error_title')"
          :message="t('state.error_message')"
          :action-label="t('state.retry')"
          @action="load"
        />

        <template v-else-if="loaded">
          <source-status-strip :sources="sources" />

          <refresh-error-banner v-if="failed" :busy="loading" @retry="load" />

          <section class="group" aria-labelledby="attention-title">
            <h2 id="attention-title" class="group-title">{{ t("admin3.dashboard.attention") }}</h2>
            <ul v-if="attention.length" class="rows">
              <source-row
                v-for="source in attention"
                :key="source.key"
                :source="source"
                :result="results[source.key] ?? null"
                :checkable="source.kind === 'sales'"
                :checking="checking === source.key"
                :disabled="busy"
                @recheck="recheck"
              />
            </ul>
            <p v-else class="note">{{ t("admin3.dashboard.nothing") }}</p>
          </section>

          <ion-button
            class="view-all"
            fill="outline"
            router-link="/tabs/admin/scrapers"
            router-direction="forward"
          >
            {{ t("admin3.dashboard.view_all") }}
            <ion-icon slot="end" :icon="chevronForwardOutline" aria-hidden="true" />
          </ion-button>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import {
  IonPage,
  IonContent,
  IonButton,
  IonIcon,
  IonRefresher,
  IonRefresherContent,
} from "@ionic/vue";
import { chevronForwardOutline } from "ionicons/icons";

import AdminHeader from "@/shared/components/AdminHeader.vue";
import RefreshErrorBanner from "@/shared/components/RefreshErrorBanner.vue";
import SourceRow from "@/features/admin/components/SourceRow.vue";
import SourceStatusStrip from "@/features/admin/components/SourceStatusStrip.vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import { sourceHealthPage } from "@/features/admin/views/sourceHealthPage";

export default defineComponent({
  name: "AdminDashboard",
  mixins: [sourceHealthPage],
  components: {
    IonPage,
    IonContent,
    IonButton,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    AdminHeader,
    RefreshErrorBanner,
    SourceRow,
    SourceStatusStrip,
    StateBlock,
  },
  setup() {
    return { chevronForwardOutline };
  },
  computed: {
    attention(): SourceHealth[] {
      return this.sources.filter((source) => source.status !== "ok");
    },
  },
});
</script>

<style scoped src="./adminPage.css"></style>

<style scoped>
.group-title {
  padding: var(--space-3) var(--space-4) 0;
}

.note {
  margin: 0;
  padding: var(--space-3) var(--space-4) var(--space-4);
  color: var(--ink-soft);
}

.view-all {
  align-self: flex-start;
  margin: 0;
  min-height: var(--tap-min);
}
</style>
