<template>
  <ion-list lines="none" class="section">
    <h2 class="section-title">{{ t("shell.section_preferences") }}</h2>
    <ion-item>
      <ion-select
        :label="t('shell.language')"
        label-placement="start"
        :cancel-text="t('common.cancel')"
        :ok-text="t('copy2.select.ok')"
        :value="selectedLocale"
        @ionChange="changeLocale"
      >
        <ion-select-option v-for="loc in availableLocales" :key="loc" :value="loc">
          {{ localeLabel(loc) }}
        </ion-select-option>
      </ion-select>
    </ion-item>
    <ion-item>
      <ion-toggle label-placement="start" :checked="darkMode" @ionChange="toggleDarkModeEvent">
        {{ t("menu.dark_mode") }}
      </ion-toggle>
    </ion-item>
    <ion-item>
      <ion-toggle
        class="ion-text-wrap"
        label-placement="start"
        :checked="keepPhoto"
        @ionChange="onKeepPhotoChange"
      >
        {{ t("menu.snap_keep_photo") }}
      </ion-toggle>
    </ion-item>
  </ion-list>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonItem, IonList, IonSelect, IonSelectOption, IonToggle } from "@ionic/vue";
import { mapActions, mapState } from "pinia";
import { useSnapSettingsStore } from "@/features/watering/stores/snapSettings";
import { isDarkMode, setDarkMode } from "@/shared/theme/darkMode";
import localizationService from "@/shared/services/general/LocalizationService";

const LOCALE_LABELS: Record<string, string> = {
  en: "English",
  de: "Deutsch",
};

export default defineComponent({
  name: "MenuPreferences",
  components: { IonItem, IonList, IonSelect, IonSelectOption, IonToggle },
  data() {
    return {
      darkMode: false,
      selectedLocale: localizationService.getLocale(),
    };
  },
  mounted() {
    this.darkMode = isDarkMode();
  },
  computed: {
    ...mapState(useSnapSettingsStore, ["keepPhoto"]),
    availableLocales() {
      return localizationService.availableLocales();
    },
  },
  methods: {
    ...mapActions(useSnapSettingsStore, ["setKeepPhoto"]),
    t(key: string) {
      return localizationService.t(key);
    },
    localeLabel(loc: string) {
      return LOCALE_LABELS[loc] || loc;
    },
    async changeLocale(e: CustomEvent) {
      const locale = e.detail?.value;
      if (!locale || locale === this.selectedLocale) return;
      await localizationService.setLocale(locale);
      this.selectedLocale = locale;
    },
    async toggleDarkModeEvent(e: CustomEvent) {
      this.darkMode = e.detail.checked;
      await setDarkMode(e.detail.checked);
    },
    onKeepPhotoChange(e: CustomEvent) {
      this.setKeepPhoto(e.detail.checked);
    },
  },
});
</script>

<style scoped src="./menu.css"></style>

<style scoped>
ion-toggle.ion-text-wrap::part(label) {
  white-space: normal;
}
</style>
