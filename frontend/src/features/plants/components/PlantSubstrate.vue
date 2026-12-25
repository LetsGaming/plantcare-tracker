<template>
  <div>
    <substrate-container v-if="fullSubstrate" :substrate="fullSubstrate" show-name collapsible />
    <p v-else-if="!substrateId" class="no-substrate">
      {{ t("plantdetail.no_substrate") }}
    </p>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { mapActions } from "pinia";
import { useSubstratesStore } from "@/features/substrates/stores/substrates";
import localizationService from "@/shared/services/general/LocalizationService";
import SubstrateContainer from "@/features/substrates/components/SubstrateContainer.vue";

export default defineComponent({
  name: "PlantSubstrate",
  components: { SubstrateContainer },
  props: {
    substrateId: { type: Number, default: undefined },
  },
  data() {
    return {
      /** Full substrate object, fetched separately after plant loads (V2 only sends substrate ref) */
      fullSubstrate: null as SubstrateView | null,
    };
  },
  watch: {
    // Only the full substrate is fetched, and only when the referenced one changed. It is
    // best-effort: a substrate failure must not hide the plant.
    substrateId: {
      immediate: true,
      async handler(refId: number | undefined) {
        if (!refId) {
          this.fullSubstrate = null;
          return;
        }
        if (this.fullSubstrate?.id === refId) return;
        try {
          const substrate = await this.loadSubstrate(refId);
          if (this.substrateId === refId) this.fullSubstrate = substrate;
        } catch (error) {
          if (this.substrateId === refId) this.fullSubstrate = null;
          console.error("Error fetching substrate details:", error);
        }
      },
    },
  },
  methods: {
    ...mapActions(useSubstratesStore, { loadSubstrate: "getSubstrate" }),
    t(key: string) {
      return localizationService.t(key, undefined, key);
    },
  },
});
</script>

<style scoped>
.no-substrate {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--ink-soft);
}
</style>
