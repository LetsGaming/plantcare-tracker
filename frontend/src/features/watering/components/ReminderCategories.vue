<template>
  <section class="settings-card">
    <h2 class="settings-heading">{{ t("modal2.reminder_categories") }}</h2>

    <p v-if="localCategories.length === 0" class="settings-note">
      {{ t("modal2.no_reminder_categories") }}
    </p>

    <ion-list v-if="localCategories.length > 0">
      <div v-for="(category, index) in localCategories" :key="index" class="category-row">
        <ion-item lines="full">
          <ion-input
            v-model="category.name"
            :aria-label="t('calendar2.category_name')"
            :placeholder="t('calendar.category.name_placeholder')"
            autocapitalize="words"
            autocorrect="off"
            :aria-invalid="nameErrors[index] ? 'true' : undefined"
            @ionInput="onNameInput(index)"
          />
          <input
            v-model="category.backgroundColor"
            type="color"
            class="color-input"
            :aria-label="t('calendar2.color_for', { name: category.name })"
            @input="debouncedUpdateCategories(index)"
          />
          <icon-button
            :icon="trashOutline"
            :label="t('calendar2.delete_category', { name: category.name })"
            color="danger"
            @press="$emit('delete', { index, name: category.name })"
          />
        </ion-item>
        <p v-if="nameErrors[index]" class="item-error" role="alert">
          {{ nameErrors[index] }}
        </p>
      </div>
    </ion-list>

    <form class="new-category" novalidate @submit.prevent="addCategory">
      <label class="new-category-label" for="new-category-name">
        {{ t("final2.category_name_label") }}
      </label>
      <ion-item>
        <ion-input
          id="new-category-name"
          v-model="newCategory.name"
          :aria-label="t('final2.category_name_label')"
          :placeholder="t('calendar.category.new_placeholder')"
          autocapitalize="words"
          autocorrect="off"
          enterkeyhint="done"
          :aria-invalid="newCategoryError ? 'true' : undefined"
          @ionInput="newCategoryError = ''"
        />
        <input
          v-model="newCategory.backgroundColor"
          type="color"
          class="color-input"
          :aria-label="t('final2.pick_color')"
          :title="t('final2.pick_color')"
        />
      </ion-item>
      <p v-if="newCategoryError" class="item-error" role="alert">{{ newCategoryError }}</p>
      <ion-button type="submit" expand="block" fill="outline">
        {{ t("calendar.category.add_button") }}
      </ion-button>
    </form>
  </section>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { mapActions, mapState } from "pinia";
import { IonButton, IonInput, IonItem, IonList } from "@ionic/vue";
import { trashOutline } from "ionicons/icons";
import IconButton from "@/shared/components/ui/IconButton.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { useCalendarStore } from "@/features/watering/stores/calendar";
import { categoryNameProblem } from "@/features/watering/utils/categoryColors";
import { readCssColor } from "@/features/watering/utils/themeColors";
import { copyCategories } from "@/features/watering/utils/copyCategories";
import Utils from "@/shared/utils/utils";

const blankCategory = (): Category => ({
  name: "",
  textColor: "",
  backgroundColor: readCssColor("--ink-soft", "#666666"),
});

/** The reminder categories of the calendar settings: rename, recolor, add and ask to delete. */
export default defineComponent({
  name: "ReminderCategories",
  components: { IonButton, IonInput, IonItem, IonList, IconButton },
  props: {
    /** Whether the settings modal is open; reopening discards unsaved edits. */
    isOpen: { type: Boolean, required: true },
  },
  emits: ["delete"],
  setup() {
    return { trashOutline };
  },
  data() {
    return {
      localCategories: [] as Category[],
      nameErrors: {} as Record<number, string>,
      newCategory: blankCategory(),
      newCategoryError: "",
      debouncedUpdateCategories: (() => undefined) as (index: number) => void,
    };
  },
  created() {
    this.localCategories = copyCategories(this.categories);
    this.debouncedUpdateCategories = Utils.debounce((index: number) => {
      const category = this.localCategories[index];
      if (!category) return;
      category.textColor = "";
      this.emitCategories();
    }, 300);
  },
  computed: {
    ...mapState(useCalendarStore, ["categories"]),
  },
  watch: {
    isOpen(open: boolean) {
      if (!open) return;
      this.localCategories = copyCategories(this.categories);
      this.nameErrors = {};
      this.newCategory = blankCategory();
      this.newCategoryError = "";
    },
    "categories.length"() {
      this.localCategories = copyCategories(this.categories);
      this.nameErrors = {};
    },
  },
  methods: {
    ...mapActions(useCalendarStore, ["saveCategories"]),
    t(key: string, vars?: Record<string, string>) {
      return localizationService.t(key, vars, key);
    },
    problemText(problem: "empty" | "duplicate" | null): string {
      if (problem === "empty") return this.t("calendar2.name_required");
      if (problem === "duplicate") return this.t("calendar2.name_taken");
      return "";
    },
    otherNames(index: number): string[] {
      return this.localCategories.filter((_, i) => i !== index).map((c) => c.name);
    },
    emitCategories() {
      if (Object.values(this.nameErrors).some(Boolean)) return;
      this.saveCategories(copyCategories(this.localCategories));
    },
    onNameInput(index: number) {
      const problem = categoryNameProblem(
        this.localCategories[index]?.name ?? "",
        this.otherNames(index),
      );
      this.nameErrors = { ...this.nameErrors, [index]: this.problemText(problem) };
      this.emitCategories();
    },
    addCategory() {
      const problem = categoryNameProblem(
        this.newCategory.name,
        this.localCategories.map((c) => c.name),
      );
      if (problem) {
        this.newCategoryError = this.problemText(problem);
        return;
      }
      this.newCategory.name = this.newCategory.name.trim();
      this.newCategory.textColor = "";
      this.saveCategories([...this.categories, { ...this.newCategory }]);
      this.newCategory = blankCategory();
      this.newCategoryError = "";
    },
  },
});
</script>

<style scoped src="./settingsCard.css"></style>

<style scoped>
.item-error {
  margin: var(--space-1) 0 0;
  color: var(--ion-color-danger);
  font-size: var(--text-xs);
  font-weight: 600;
}

.new-category-label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ion-text-color);
}

.new-category {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
</style>
