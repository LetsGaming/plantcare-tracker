<template>
  <ion-modal
    v-if="mounted"
    class="snap-sheet"
    :is-open="isOpen"
    :aria-label="dialogLabel"
    :handle="false"
    :breakpoints="[0, 0.65, 1]"
    :initial-breakpoint="0.65"
    :can-dismiss="!busy"
    @didDismiss="onDismiss"
  >
    <ion-content>
      <div class="sheet">
        <span class="grabber" aria-hidden="true"></span>
        <div class="sr-status" role="status" aria-live="polite">{{ announcement }}</div>
        <div v-if="state === 'matching'" class="matching" role="status">
          <ion-spinner name="crescent" />
          <p>{{ t("water.snap_matching") }}</p>
        </div>

        <template v-else-if="state === 'candidates'">
          <h2 ref="title" class="sheet-title" tabindex="-1">{{ heading }}</h2>
          <snap-candidate-list
            v-if="shown.length"
            :candidates="shown"
            :confident="confident"
            :busy="busy"
            @pick="pick"
          />
          <ion-button
            class="other-button"
            expand="block"
            fill="outline"
            size="large"
            :disabled="busy"
            @click="$emit('other')"
          >
            {{ t("water.snap_other") }}
          </ion-button>
        </template>

        <template v-else>
          <div class="logged-head">
            <span class="logged-thumb" aria-hidden="true">
              <progressive-image
                :image="loggedImage"
                sizes="64px"
                :seed="String(loggedPlantId ?? '')"
              />
            </span>
            <h2 ref="title" class="sheet-title break-words" tabindex="-1">
              {{ t("water.snap_logged", { name: loggedName }) }}
            </h2>
          </div>
          <fertilizer-chips
            v-if="fertilizerTypes.length"
            :fertilizer-types="fertilizerTypes"
            :selected-id="selectedFertilizerId"
            :busy="busy"
            @select="$emit('fertilize', $event)"
          />
          <div class="actions">
            <ion-button
              class="undo-button"
              fill="clear"
              size="large"
              :disabled="busy"
              @click="$emit('undo')"
            >
              {{ t("plantdetail.undo") }}
            </ion-button>
            <ion-button class="done-button" size="large" :disabled="busy" @click="$emit('close')">
              {{ t("water.snap_done") }}
            </ion-button>
          </div>
        </template>
      </div>
    </ion-content>
  </ion-modal>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { IonButton, IonContent, IonModal, IonSpinner } from "@ionic/vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";
import ProgressiveImage from "@/shared/components/ProgressiveImage.vue";
import SnapCandidateList from "@/features/watering/components/SnapCandidateList.vue";
import FertilizerChips from "@/features/watering/components/FertilizerChips.vue";
import type { WateringTone } from "@/shared/utils/wateringStats";

export interface SnapCandidate {
  plantId: number;
  name: string;
  image: ImageView | null;
  tone: WateringTone;
}

const MAX_SHOWN = 3;

export default defineComponent({
  name: "SnapMatchSheet",
  components: {
    IonButton,
    IonContent,
    IonModal,
    IonSpinner,
    ProgressiveImage,
    SnapCandidateList,
    FertilizerChips,
  },
  props: {
    isOpen: { type: Boolean, required: true },
    state: {
      type: String as PropType<"matching" | "candidates" | "logged">,
      required: true,
    },
    candidates: { type: Array as PropType<SnapCandidate[]>, default: () => [] },
    confident: { type: Boolean, default: false },
    busy: { type: Boolean, default: false },
    loggedName: { type: String, default: "" },
    loggedImage: { type: Object as PropType<ImageView | null>, default: null },
    loggedPlantId: { type: Number as PropType<number | null>, default: null },
    selectedFertilizerId: { type: Number as PropType<number | null>, default: null },
    fertilizerTypes: { type: Array as PropType<FertilizerType[]>, default: () => [] },
  },
  emits: ["close", "pick", "other", "fertilize", "undo"],
  setup(props) {
    return useMountWhileOpen(() => props.isOpen);
  },
  data() {
    return { announcement: "" };
  },
  computed: {
    dialogLabel(): string {
      return this.t("water.snap_dialog_label");
    },
    shown(): SnapCandidate[] {
      return this.candidates.slice(0, MAX_SHOWN);
    },
    heading(): string {
      if (!this.shown.length) return this.t("water.snap_no_match");
      return this.t(this.confident ? "water.snap_is_this" : "water.snap_not_sure");
    },
  },
  watch: {
    state(newState: string, oldState: string) {
      this.announcement =
        newState === "logged" ? this.t("water.snap_logged", { name: this.loggedName }) : "";
      if (oldState && newState !== "matching") {
        void this.$nextTick(() => (this.$refs.title as HTMLElement | undefined)?.focus?.());
      }
    },
  },
  methods: {
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    pick(plantId: number) {
      if (!this.busy) this.$emit("pick", plantId);
    },
    onDismiss() {
      this.release();
      this.$emit("close");
    },
  },
});
</script>

<style scoped>
.grabber {
  align-self: center;
  width: 36px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--control-border);
}

.sheet {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
}

.sheet-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 650;
}

.sr-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.sheet-title:focus {
  outline: none;
}

.logged-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.logged-thumb {
  display: block;
  width: 56px;
  height: 56px;
  flex: none;
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}

.matching {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) 0;
  color: var(--ink-soft);
}

.other-button {
  margin: 0;
}

.actions {
  display: flex;
  gap: var(--space-2);
}

.actions ion-button {
  flex: 1;
  margin: 0;
}
</style>
