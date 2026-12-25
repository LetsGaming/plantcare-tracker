<template>
  <ion-modal
    v-if="mounted"
    :is-open="isOpen"
    :aria-label="t('calendar.settings.title')"
    @didDismiss="onDidDismiss"
  >
    <modal-header :header-title="t('calendar.settings.title')" @close="$emit('close')" />

    <ion-content>
      <div class="settings-column">
        <section class="settings-card">
          <h2 class="settings-heading">{{ t("calendar.settings.general_settings") }}</h2>

          <ion-item>
            <ion-select
              :label="t('calendar.settings.first_weekday_label')"
              :value="firstDayOfWeek"
              :cancel-text="t('common.cancel')"
              :ok-text="t('copy2.select.ok')"
              :placeholder="t('calendar.settings.first_weekday_placeholder')"
              @ionChange="saveFirstDayOfWeek($event.detail.value)"
            >
              <ion-select-option
                v-for="weekday in localizedWeekdays"
                :key="weekday.value"
                :value="weekday.value"
              >
                {{ weekday.label }}
              </ion-select-option>
            </ion-select>
          </ion-item>

          <ion-item>
            <ion-toggle
              justify="space-between"
              :checked="doDeleteAfterThirty"
              @ionChange="saveDeleteAfterThirty($event.detail.checked)"
            >
              {{ t("calendar.settings.auto_delete_label") }}
            </ion-toggle>
          </ion-item>
        </section>

        <section class="settings-card">
          <div class="settings-heading-row">
            <h2 class="settings-heading">{{ t("modal2.watering_categories") }}</h2>
            <ion-button size="small" fill="outline" color="medium" @click="showResetConfirm = true">
              <ion-icon slot="start" :icon="refreshOutline" aria-hidden="true" />
              {{ t("modal2.reset_colors") }}
            </ion-button>
          </div>

          <ion-list>
            <ion-item v-for="(category, index) in localWatering" :key="index">
              <ion-label>{{ t(category.name) }}</ion-label>
              <input
                :value="wateringColor(category)"
                type="color"
                class="color-input"
                :aria-label="t('calendar2.color_for', { name: t(category.name) })"
                @input="onWateringColor(index, $event)"
              />
            </ion-item>
          </ion-list>

          <p class="settings-note">{{ t("calendar.settings.watering_categories_info") }}</p>
        </section>

        <reminder-categories :is-open="isOpen" @delete="pendingDelete = $event" />
      </div>
    </ion-content>
  </ion-modal>

  <confirm-dialog
    :is-open="showResetConfirm"
    :title="t('calendar2.reset_title')"
    :message="t('calendar2.reset_message')"
    :confirm-label="t('calendar2.reset_confirm')"
    @confirm="confirmReset"
    @cancel="showResetConfirm = false"
  />

  <confirm-dialog
    :is-open="pendingDelete !== null"
    :title="t('calendar2.delete_title', { name: pendingDelete?.name ?? '' })"
    :message="t('calendar2.delete_message')"
    :confirm-label="t('modal.delete')"
    danger
    @confirm="confirmDelete"
    @cancel="pendingDelete = null"
  />
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { mapActions, mapState } from "pinia";
import {
  IonModal,
  IonContent,
  IonItem,
  IonSelect,
  IonSelectOption,
  IonToggle,
  IonList,
  IonButton,
  IonLabel,
  IonIcon,
} from "@ionic/vue";
import { refreshOutline } from "ionicons/icons";
import ModalHeader from "@/shared/components/modal/ModalHeader.vue";
import ConfirmDialog from "@/shared/components/modal/ConfirmDialog.vue";
import ReminderCategories from "@/features/watering/components/ReminderCategories.vue";
import { copyCategories } from "@/features/watering/utils/copyCategories";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";
import localizationService from "@/shared/services/general/LocalizationService";
import { useCalendarStore } from "@/features/watering/stores/calendar";
import { DEFAULT_WATERING_TOKENS } from "@/features/watering/utils/categoryColors";
import { readCssColor } from "@/features/watering/utils/themeColors";
import Utils from "@/shared/utils/utils";

export default defineComponent({
  name: "CalendarSettingsModal",
  components: {
    IonModal,
    IonContent,
    IonItem,
    IonSelect,
    IonSelectOption,
    IonToggle,
    IonList,
    IonButton,
    IonLabel,
    IonIcon,
    ModalHeader,
    ConfirmDialog,
    ReminderCategories,
  },
  props: {
    isOpen: Boolean,
  },
  emits: ["close"],
  setup(props) {
    return {
      ...useMountWhileOpen(() => props.isOpen),
      refreshOutline,
    };
  },
  data() {
    return {
      localWatering: [] as Category[],
      showResetConfirm: false,
      pendingDelete: null as { index: number; name: string } | null,
      debouncedUpdateWateringCategories: (() => undefined) as (index: number) => void,
    };
  },
  created() {
    this.localWatering = copyCategories(this.wateringCategories);
    this.debouncedUpdateWateringCategories = Utils.debounce((index: number) => {
      const category = this.localWatering[index];
      if (!category) return;
      this.saveWateringCategories(copyCategories(this.localWatering));
    }, 500);
  },
  computed: {
    ...mapState(useCalendarStore, {
      firstDayOfWeek: "firstDayOfWeek",
      doDeleteAfterThirty: "deleteAfterThirty",
      categories: "categories",
      wateringCategories: "wateringCategories",
    }),
    localizedWeekdays() {
      const base = new Date(2021, 7, 1);
      const fmt = new Intl.DateTimeFormat(localizationService.getLocale(), {
        weekday: "long",
      });
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(base);
        d.setDate(base.getDate() + i);
        return { value: i, label: fmt.format(d) };
      });
    },
  },
  watch: {
    isOpen(open: boolean) {
      if (open) this.localWatering = copyCategories(this.wateringCategories);
    },
    wateringCategories() {
      this.localWatering = copyCategories(this.wateringCategories);
    },
  },
  methods: {
    ...mapActions(useCalendarStore, [
      "saveFirstDayOfWeek",
      "saveDeleteAfterThirty",
      "saveCategories",
      "saveWateringCategories",
      "resetWateringCategories",
    ]),
    t(key: string, vars?: Record<string, string>) {
      return localizationService.t(key, vars, key);
    },
    onDidDismiss() {
      this.$emit("close");
      this.release();
    },
    wateringColor(category: Category): string {
      if (category.backgroundColor) return category.backgroundColor;
      const token = DEFAULT_WATERING_TOKENS[category.name];
      const color = token ? readCssColor(token, "#000000") : "#000000";
      return /^#[0-9a-f]{6}$/i.test(color) ? color : "#000000";
    },
    onWateringColor(index: number, event: Event) {
      const category = this.localWatering[index];
      if (!category) return;
      category.backgroundColor = (event.target as HTMLInputElement).value;
      this.debouncedUpdateWateringCategories(index);
    },
    confirmDelete() {
      const index = this.pendingDelete?.index;
      if (index !== undefined) this.saveCategories(this.categories.filter((_, i) => i !== index));
      this.pendingDelete = null;
    },
    confirmReset() {
      this.showResetConfirm = false;
      this.resetWateringCategories();
    },
  },
});
</script>

<style scoped src="./settingsCard.css"></style>

<style scoped>
.settings-column {
  display: grid;
  gap: var(--space-4);
  max-width: 560px;
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
}

.settings-heading-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
</style>
