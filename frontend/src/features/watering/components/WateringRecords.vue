<template>
  <section class="records" :aria-labelledby="headingId">
    <div class="records-head">
      <h2 :id="headingId" class="records-title">{{ t("plantdetail.calendar_title") }}</h2>
      <ion-button v-if="canAdd" size="small" fill="outline" @click="openAdd()">
        <ion-icon :icon="add" slot="start" aria-hidden="true" />
        {{ t("plantdetail.add_watering") }}
      </ion-button>
    </div>

    <p v-if="records.length > 0" class="fertilizer-stat">
      {{ t("watering.records.fertilizer_usage") }}:
      <strong>{{ averageFertilizerUsage }}</strong>
    </p>

    <div v-if="records.length === 0" class="empty">
      <p class="empty-title">{{ t("plantdetail.no_records_title") }}</p>
      <p v-if="canAdd" class="empty-message">{{ t("plantdetail.no_records_message") }}</p>
    </div>

    <Calendar
      v-if="records.length > 0 || canAdd"
      marker-mode="watering"
      :dates="mappedRecords"
      :show-edit-button="showEditButton"
      :is-popover-open="showPopover"
      :popover-item="popoverInfo"
      @update-date="onDateChange"
      @edit-click="openEdit"
      @dismissed-popover="showPopover = false"
    />

    <div v-if="hasOlder" class="older">
      <ion-button fill="clear" size="small" :disabled="loadingOlder" @click="showOlder">
        <ion-spinner v-if="loadingOlder" name="crescent" slot="start" />
        {{ t("watering.show_older") }}
      </ion-button>
    </div>

    <watering-record-modal
      :is-open="showModal"
      :mode="modalMode"
      :initial-day="modalDay"
      :record="modalMode === 'edit' ? selectedRecord : null"
      :fertilizer-options="fertilizerOptions"
      :pending="isSaving"
      @close="closeModal"
      @submit="submitDraft"
      @delete="deleteSelected"
    />
  </section>
</template>

<script lang="ts">
import { defineComponent, ref } from "vue";
import { mapActions, mapState } from "pinia";
import { IonButton, IonIcon, IonSpinner } from "@ionic/vue";
import { add } from "ionicons/icons";

import Calendar from "@/features/watering/components/Calendar.vue";
import WateringRecordModal from "@/features/watering/components/WateringRecordModal.vue";

import { useSessionStore } from "@/features/account/stores/session";
import { useWateringStore } from "@/features/watering/stores/watering";
import localizationService from "@/shared/services/general/LocalizationService";
import { toDayKey } from "@/shared/utils/localDate";
import { fertilizerUsage, recordDetails } from "@/features/watering/utils/recordDisplay";
import { useRecordWrites } from "@/features/watering/utils/useRecordWrites";
import { fertilizerLabel } from "@/shared/utils/enumLabels";
import { recordCategory } from "@/features/watering/utils/wateringCategories";

let recordsCount = 0;

export default defineComponent({
  name: "WateringRecords",
  components: {
    IonButton,
    IonIcon,
    IonSpinner,
    Calendar,
    WateringRecordModal,
  },
  props: {
    plantId: { type: Number, required: true },
    showAddButton: { type: Boolean, default: true },
    showEditButton: { type: Boolean, default: true },
  },
  setup(props) {
    const selectedRecord = ref<WateringEntry | null>(null);
    const showModal = ref(false);
    const modalMode = ref<"add" | "edit">("add");
    const writes = useRecordWrites({
      plantId: () => props.plantId,
      showModal,
      modalMode,
      selectedRecord,
    });
    return { add, selectedRecord, showModal, modalMode, ...writes };
  },
  data() {
    return {
      selectedDate: null as string | null,
      showPopover: false,
      modalDay: "",
      loadingOlder: false,
      headingId: `watering-records-${++recordsCount}`,
    };
  },
  async mounted() {
    try {
      await Promise.all([this.ensureFertilizerTypes(), this.ensureRecords(this.plantId)]);
    } catch (error) {
      console.error("Failed to load watering data:", error);
    }
  },
  computed: {
    ...mapState(useSessionStore, ["isGuest"]),
    ...mapState(useWateringStore, ["recordsFor", "fertilizerTypes"]),
    ...mapState(useWateringStore, { hasOlderFor: "hasOlder" }),
    hasOlder(): boolean {
      return this.hasOlderFor(this.plantId);
    },
    canAdd(): boolean {
      return this.showAddButton && !this.isGuest;
    },
    /** This plant's records, straight from the store so every update repaints. */
    records(): readonly WateringEntry[] {
      return this.recordsFor(this.plantId);
    },
    mappedRecords(): CalendarDates[] {
      return this.records.map((record) => ({
        date: toDayKey(record.date),
        category: {
          name: recordCategory(record, this.typeName(record.fertilizerTypeId)),
          textColor: "",
          backgroundColor: "",
        },
      }));
    },
    fertilizerOptions(): { label: string; value: number }[] {
      return [
        {
          label: this.t("watering.records.no_fertilizer"),
          value: -1,
        },
        ...this.fertilizerTypes.map((type) => ({
          label: fertilizerLabel(type.name),
          value: type.id,
        })),
      ];
    },
    popoverInfo(): PopoverItem | undefined {
      const record = this.selectedRecord;
      return record ? recordDetails(record, this.typeName(record.fertilizerTypeId)) : undefined;
    },
    averageFertilizerUsage(): string {
      return fertilizerUsage(this.records);
    },
  },
  methods: {
    ...mapActions(useWateringStore, {
      ensureRecords: "ensureRecords",
      loadOlder: "loadOlder",
      ensureFertilizerTypes: "ensureFertilizerTypes",
    }),
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    typeName(typeId: number | null): string | undefined {
      return typeId === null ? undefined : this.fertilizerTypes.find((t) => t.id === typeId)?.name;
    },
    async showOlder() {
      if (this.loadingOlder) return;
      this.loadingOlder = true;
      try {
        await this.loadOlder(this.plantId);
      } catch (error) {
        console.error("Failed to load older watering records:", error);
      } finally {
        this.loadingOlder = false;
      }
    },

    /** Opens the add form; also called by the parent's "add with details" action. */
    openAdd(day = "") {
      if (!this.canAdd) return;
      this.modalMode = "add";
      this.modalDay = day;
      this.showModal = true;
    },
    openEdit() {
      if (!this.selectedRecord) return;
      this.showPopover = false;
      this.modalMode = "edit";
      this.showModal = true;
    },
    closeModal() {
      if (this.isSaving) return;
      this.showModal = false;
    },

    onDateChange(day: string) {
      this.selectedRecord = this.records.find((record) => toDayKey(record.date) === day) ?? null;
      this.showPopover = !!this.selectedRecord;

      if (!this.selectedRecord) this.openAdd(day);

      this.selectedDate = day;
    },
  },
});
</script>

<style scoped>
.records {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
  box-shadow: var(--shadow-card);
}

.records-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.records-title {
  font-size: var(--text-lg);
}

.older {
  display: flex;
  justify-content: center;
}

.fertilizer-stat,
.empty-message {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--ink-soft);
}

.empty-title {
  margin: 0;
  font-weight: 600;
}
</style>
