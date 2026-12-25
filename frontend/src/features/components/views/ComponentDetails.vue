<template>
  <ion-page>
    <details-header
      :show-edit-button="isAdmin && !!component"
      @edit-click="showEditingModal = true"
      default-back-href="/tabs/components"
    />
    <ion-content>
      <pull-refresher :handler="refresh" />

      <div v-if="component" class="detail-column">
        <detail-hero
          :title="component.name"
          :image="component.cover"
          :image-alt="t('compdetail.image_alt', { name: component.name })"
          kind="component"
          :seed="String(component.id)"
        >
          <span>{{ t("compdetail.fineness") }}: {{ finenessLabel(component.fineness) }}</span>
        </detail-hero>

        <div class="detail-body">
          <section class="used-in" aria-labelledby="component-used-in">
            <h2 id="component-used-in" class="section-title">{{ t("compdetail.used_in") }}</h2>
            <ul v-if="usingSubstrates.length" class="substrate-list">
              <li v-for="substrate in usingSubstrates" :key="substrate.id">
                <router-link
                  class="substrate-link"
                  :to="{
                    name: 'substrate-details',
                    params: { id: substrate.id, public: substrate.isPublic ? '1' : '0' },
                  }"
                  :aria-label="substrateLinkLabel(substrate)"
                >
                  <span class="substrate-name">{{ substrate.name }}</span>
                  <span v-if="!substrate.isPublic" class="private-chip">
                    <ion-icon :icon="lockClosedOutline" aria-hidden="true" />
                    {{ t("subdetail.private") }}
                  </span>
                </router-link>
              </li>
            </ul>
            <p v-else class="text-soft">{{ t("compdetail.used_in_none") }}</p>
          </section>
        </div>
      </div>

      <state-block
        v-else-if="phase === 'loading'"
        kind="loading"
        :title="t('compdetail.loading')"
        :skeletons="2"
      />
      <state-block
        v-else-if="phase === 'not-found'"
        kind="not-found"
        placeholder-kind="component"
        :title="t('state.not_found_title')"
        :message="t('state.not_found_message')"
        :action-label="t('state.back_to_list')"
        @action="goToList"
      />
      <state-block
        v-else
        kind="error"
        placeholder-kind="component"
        :title="t('state.error_title')"
        :message="t('state.error_message')"
        :action-label="t('state.retry')"
        @action="reload"
      />

      <component-editing-modal
        v-if="modalComponent"
        :is-open="showEditingModal"
        :component="modalComponent"
        :is-loading="isEditing"
        :usage-count="usageCount"
        @close="showEditingModal = false"
        @save="handleComponentSave"
        @delete="handleComponentDelete"
      />
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonPage, IonContent, IonIcon } from "@ionic/vue";
import { lockClosedOutline } from "ionicons/icons";
import DetailsHeader from "@/shared/components/details/DetailsHeader.vue";
import DetailHero from "@/shared/components/ui/DetailHero.vue";
import PullRefresher from "@/shared/components/ui/PullRefresher.vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import { LoadPhase, phaseFromError } from "@/shared/utils/loadPhase";
import ComponentEditingModal from "@/features/components/components/ComponentEditingModal.vue";
import { mapActions, mapState } from "pinia";
import { useComponentsStore } from "@/features/components/stores/components";
import { useSubstratesStore, type UsedInSubstrate } from "@/features/substrates/stores/substrates";
import { useSessionStore } from "@/features/account/stores/session";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";
import { finenessLabel } from "@/shared/utils/enumLabels";
import { withoutErrorToasts } from "@/shared/utils/requestFeedback";

export default defineComponent({
  name: "ComponentDetails",
  components: {
    IonPage,
    IonContent,
    IonIcon,
    DetailsHeader,
    DetailHero,
    PullRefresher,
    StateBlock,
    ComponentEditingModal,
  },
  props: { id: { type: String, required: true } },
  setup() {
    return { lockClosedOutline };
  },
  data() {
    return {
      showEditingModal: false,
      isEditing: false,
      /** Kept while the component is deleted so the open modal can finish closing. */
      deletedComponent: null as ComponentView | null,
      phase: "loading" as LoadPhase,
    };
  },
  watch: {
    showEditingModal(open: boolean) {
      if (open && this.isAdmin) {
        withoutErrorToasts(() => this.loadUsage(this.componentId)).catch(() => undefined);
      }
    },
  },
  async ionViewWillEnter() {
    await this.reload();
  },
  computed: {
    ...mapState(useSessionStore, ["isAdmin"]),
    ...mapState(useComponentsStore, ["byId", "usageCounts"]),
    usageCount(): number | null {
      return this.usageCounts[this.componentId] ?? null;
    },
    ...mapState(useSubstratesStore, { usedIn: "usedByComponent" }),
    usingSubstrates(): readonly UsedInSubstrate[] {
      return this.usedIn[this.componentId] ?? [];
    },
    /** This page's component, straight from the store so every update repaints it. */
    component(): ComponentView | null {
      return this.byId(this.componentId) ?? null;
    },
    modalComponent(): ComponentView | null {
      return this.component ?? this.deletedComponent;
    },
    componentId() {
      return Number(this.id);
    },
  },
  methods: {
    finenessLabel,
    ...mapActions(useComponentsStore, {
      loadComponent: "getComponent",
      saveComponent: "editComponent",
      removeComponent: "deleteComponent",
      loadUsage: "loadUsage",
    }),
    ...mapActions(useSubstratesStore, { loadUsedIn: "loadUsedByComponent" }),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    substrateLinkLabel(substrate: UsedInSubstrate): string {
      const label = this.t("compdetail.open_substrate", { name: substrate.name });
      return substrate.isPublic ? label : `${label} (${this.t("subdetail.private")})`;
    },
    async reload(forceUpdate = false) {
      if (!this.component) this.phase = "loading";
      const [componentResult] = await Promise.allSettled([
        this.loadComponent(this.componentId, forceUpdate),
        this.loadUsedIn(this.componentId),
      ]);
      if (componentResult.status === "rejected") {
        this.phase = phaseFromError(componentResult.reason);
        return;
      }
      this.phase = this.component ? "ready" : "not-found";
    },
    refresh() {
      return this.reload(true);
    },
    goToList() {
      this.$router.replace({ name: "component-overview" });
    },
    async handleComponentSave(updated: EditComponent) {
      if (!this.component) return;
      this.isEditing = true;
      try {
        await this.saveComponent(this.component.id, updated);
        this.showEditingModal = false;
        ToastService.showSuccess({
          key: "components.edit.success",
          fallback: "Component edited successfully",
        });
      } catch {
        // The store already reported the failure.
      } finally {
        this.isEditing = false;
      }
    },
    async handleComponentDelete(id: number) {
      this.isEditing = true;
      this.deletedComponent = this.component;
      try {
        await this.removeComponent(id);
        this.showEditingModal = false;
        ToastService.showSuccess({
          key: "components.delete.success",
          fallback: "Component deleted successfully",
        });
        this.$router.replace({ name: "component-overview" });
      } catch {
        this.deletedComponent = null;
        // The store already reported the failure.
      } finally {
        this.isEditing = false;
      }
    },
  },
});
</script>

<style scoped>
.detail-column {
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
  padding-bottom: var(--space-6);
  container-type: inline-size;
}

.detail-body {
  padding: var(--space-5) var(--space-4) 0;
  display: grid;
  gap: var(--space-5);
  align-items: start;
}

.section-title {
  margin: 0 0 var(--space-3);
  font-family: var(--font-display);
  font-size: var(--text-lg);
}

.substrate-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-2);
}

.substrate-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--tap-min);
  padding: var(--space-2) var(--space-4);
  background: var(--surface-raised);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  color: inherit;
  font-weight: 600;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.private-chip {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-pill);
  background: var(--surface-raised);
  box-shadow: inset 0 0 0 1px var(--control-border);
  color: var(--ink-soft);
  font-size: var(--text-xs);
  font-weight: 650;
}

.private-chip ion-icon {
  width: 16px;
  height: 16px;
}
</style>
