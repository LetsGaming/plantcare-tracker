<template>
  <ion-page>
    <admin-header :title="t('water.title')" back-href="/tabs/plants" />

    <ion-content>
      <div class="round">
        <state-block
          v-if="isGuest"
          kind="empty"
          :title="t('water.title')"
          :message="t('state.guest_hint')"
          :action-label="t('water.guest_cta')"
          @action="signIn"
        />
        <state-block v-else-if="loading" kind="loading" :title="t('state.loading')" />
        <state-block
          v-else-if="loadError"
          kind="error"
          :title="t('state.error_title')"
          :message="t('water.load_error')"
          :action-label="t('state.retry')"
          @action="load"
        />
        <state-block
          v-else-if="!rows.length"
          kind="empty"
          :title="t('state.empty_plants_title')"
          :message="t('water.empty')"
          :action-label="t('water.empty_cta')"
          @action="$router.push('/tabs/plants')"
        />
        <template v-else>
          <div class="controls">
            <search-bar class="search-field" :placeholder="t('water.search')" @search="onSearch" />
          </div>

          <round-fertilizer
            v-if="fertilizerTypes.length"
            :value="roundFertilizer"
            :fertilizer-types="fertilizerTypes"
            @change="roundFertilizer = $event"
          />

          <last-round-banner
            v-if="lastRound"
            :count="lastRound.count"
            :undoing="undoing"
            @undo="undoLastRound"
          />

          <p v-if="!visibleRows.length" class="empty empty-search">
            {{ t("water.no_match") }}
          </p>
          <round-list
            v-else
            :rows="visibleRows"
            :checked-ids="checkedIds"
            :overrides="overrides"
            :fertilizer-types="fertilizerTypes"
            @toggle="toggle"
            @set-fertilizer="setFertilizer"
          />
        </template>
      </div>
    </ion-content>

    <round-footer
      v-if="!isGuest && rows.length"
      ref="footer"
      :hidden-checked-count="hiddenCheckedCount"
      :show-snap="showSnap"
      :snap-disabled="sheet.open"
      :save-disabled="checkedCount === 0 || saving"
      :saving="saving"
      :save-label="saveLabel"
      @photo="onPhoto"
      @invalid="onInvalidPhoto"
      @save="save"
    />

    <snap-match-sheet
      :is-open="sheet.open"
      :state="sheet.state"
      :candidates="sheetCandidates"
      :confident="confident"
      :busy="snapBusy"
      :logged-name="logged?.name ?? ''"
      :logged-image="loggedImage"
      :logged-plant-id="logged?.plantId ?? null"
      :selected-fertilizer-id="logged?.fertilizerTypeId ?? null"
      :fertilizer-types="fertilizerTypes"
      @close="closeSheet"
      @pick="onPick"
      @other="pickerOpen = true"
      @fertilize="onFertilize"
      @undo="onUndo"
    />
    <plant-picker-modal :is-open="pickerOpen" @close="pickerOpen = false" @pick="onPickerPick" />
  </ion-page>
</template>

<script lang="ts">
import { computed, defineComponent, ref } from "vue";
import { mapActions, mapState } from "pinia";
import { IonContent, IonPage } from "@ionic/vue";
import AdminHeader from "@/shared/components/AdminHeader.vue";
import SearchBar from "@/shared/components/SearchBar.vue";
import StateBlock from "@/shared/components/ui/StateBlock.vue";
import RoundList from "@/features/watering/components/RoundList.vue";
import SnapMatchSheet from "@/features/watering/components/SnapMatchSheet.vue";
import PlantPickerModal from "@/features/watering/components/PlantPickerModal.vue";
import RoundFertilizer from "@/features/watering/components/RoundFertilizer.vue";
import LastRoundBanner from "@/features/watering/components/LastRoundBanner.vue";
import RoundFooter from "@/features/watering/components/RoundFooter.vue";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useSessionStore } from "@/features/account/stores/session";
import { useWateringStore } from "@/features/watering/stores/watering";
import RecognitionService from "@/features/watering/services/RecognitionService";
import ToastService from "@/shared/services/general/ToastService";
import { UNDO_TOAST_MS } from "@/features/watering/utils/undo";
import localizationService from "@/shared/services/general/LocalizationService";
import { useSnapFlow } from "@/features/watering/utils/useSnapFlow";
import { useRoundUndo } from "@/features/watering/utils/useRoundUndo";
import {
  buildBatchEntries,
  buildRoundRows,
  resolveChecked,
  type RoundRow,
} from "@/features/watering/utils/waterRound";

export default defineComponent({
  name: "WaterRound",
  components: {
    IonContent,
    IonPage,
    AdminHeader,
    SearchBar,
    StateBlock,
    RoundList,
    RoundFertilizer,
    LastRoundBanner,
    RoundFooter,
    SnapMatchSheet,
    PlantPickerModal,
  },
  setup() {
    const plants = usePlantsStore();
    const rows = computed(() => buildRoundRows(plants.personalPlants));
    const rowById = computed(() => new Map(rows.value.map((row) => [row.plantId, row])));
    const footer = ref<InstanceType<typeof RoundFooter> | null>(null);
    return { rows, rowById, footer, ...useSnapFlow(rowById, footer), ...useRoundUndo() };
  },
  data() {
    return {
      query: "",
      loading: true,
      loadError: false,
      saving: false,
      roundFertilizer: null as number | null,
      checkedIds: new Set<number>(),
      checkedCount: 0,
      touched: new Map<number, boolean>(),
      overrides: new Map<number, number | null>(),
      recognitionAvailable: false,
    };
  },
  computed: {
    ...mapState(useWateringStore, ["fertilizerTypes"]),
    ...mapState(useSessionStore, ["isGuest"]),
    showSnap(): boolean {
      return this.recognitionAvailable && !this.isGuest && this.rows.length > 0;
    },
    visibleRows(): RoundRow[] {
      const needle = this.query.trim().toLowerCase();
      return needle ? this.rows.filter((row) => row.key.includes(needle)) : this.rows;
    },
    hiddenCheckedCount(): number {
      if (!this.query.trim()) return 0;
      let visibleChecked = 0;
      for (const row of this.visibleRows) if (this.checkedIds.has(row.plantId)) visibleChecked += 1;
      return this.checkedCount - visibleChecked;
    },
    saveLabel(): string {
      return this.t("water.log_count", { count: this.checkedCount });
    },
  },
  watch: {
    rows: {
      handler: "syncChecked",
      immediate: true,
    },
  },
  async created() {
    void RecognitionService.status().then((available) => {
      this.recognitionAvailable = available;
    });
    await this.load();
  },
  methods: {
    ...mapActions(usePlantsStore, ["ensureLoaded"]),
    ...mapActions(useSessionStore, { logUserOut: "logout" }),
    ...mapActions(useWateringStore, ["addBatch", "ensureFertilizerTypes"]),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    async load() {
      this.loading = true;
      this.loadError = false;
      try {
        await Promise.all([this.ensureLoaded(), this.ensureFertilizerTypes()]);
      } catch (error) {
        console.error("Failed to load the watering round:", error);
        this.loadError = true;
      } finally {
        this.loading = false;
      }
    },
    signIn() {
      return this.logUserOut();
    },
    onSearch(value: string) {
      this.query = value;
    },
    syncChecked() {
      this.checkedIds = resolveChecked(this.rows, this.touched);
      this.checkedCount = this.checkedIds.size;
    },
    toggle(plantId: number) {
      if (!this.rowById.has(plantId)) return;
      const next = !this.checkedIds.has(plantId);
      this.touched.set(plantId, next);
      if (next) this.checkedIds.add(plantId);
      else this.checkedIds.delete(plantId);
      this.checkedCount += next ? 1 : -1;
    },
    setFertilizer(plantId: number, fertilizerTypeId: number | null | undefined) {
      if (fertilizerTypeId === undefined) this.overrides.delete(plantId);
      else this.overrides.set(plantId, fertilizerTypeId);
    },
    async save() {
      if (this.saving || this.checkedCount === 0) return;
      const entries = buildBatchEntries(
        this.rows,
        this.checkedIds,
        this.overrides,
        this.roundFertilizer,
      );
      const plantIds = entries.map((entry) => entry.plantId);
      this.saving = true;
      try {
        const ids = await this.addBatch(entries);
        for (const plantId of plantIds) {
          this.touched.delete(plantId);
          this.overrides.delete(plantId);
        }
        this.syncChecked();
        this.rememberRound({ ids, plantIds, count: ids.length });
        ToastService.showToastWithAction(
          { key: "water.round_logged", vars: { count: ids.length } },
          this.t("plantdetail.undo"),
          () => void this.undoRound(ids, plantIds),
          UNDO_TOAST_MS,
        );
      } catch (error) {
        console.error("Logging the watering round failed:", error);
      } finally {
        this.saving = false;
      }
    },
  },
});
</script>

<style scoped>
.round {
  display: flex;
  flex-direction: column;
  max-width: 640px;
  margin: 0 auto;
  padding-bottom: var(--space-4);
}

.controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4) 0;
}

.search-field {
  flex: 1;
  padding: 0;
}

.empty {
  padding: var(--space-4);
  text-align: center;
  color: var(--ink-soft);
}
</style>
