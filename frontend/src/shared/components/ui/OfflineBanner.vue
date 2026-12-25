<template>
  <div class="offline-region" role="status" aria-live="polite">
    <p v-if="message" :key="mode" ref="banner" class="offline-banner" :class="`is-${mode}`">
      <ion-icon
        :icon="mode === 'offline' ? icons.cloudOffline : icons.cloudDone"
        aria-hidden="true"
      />
      <span>{{ message }}</span>
    </p>
  </div>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonIcon } from "@ionic/vue";
import { icons } from "@/shared/theme/icons";
import localizationService from "@/shared/services/general/LocalizationService";
import { networkState, watchConnectivity } from "@/shared/utils/network";

const CONFIRMATION_MS = 3000;
const OFFSET_PROPERTY = "--offline-h";

/** Slim status line shown while the device is offline, with a short confirmation on reconnect. */
export default defineComponent({
  name: "OfflineBanner",
  components: { IonIcon },
  props: {
    confirmationMs: { type: Number, default: CONFIRMATION_MS },
  },
  data() {
    return {
      showRecovered: false,
      timer: null as ReturnType<typeof setTimeout> | null,
      stopWatching: null as (() => void) | null,
      icons,
    };
  },
  computed: {
    online(): boolean {
      return networkState.online;
    },
    mode(): "offline" | "online" | "idle" {
      if (!this.online) return "offline";
      return this.showRecovered ? "online" : "idle";
    },
    message(): string {
      if (this.mode === "offline") return localizationService.t("offline.banner");
      if (this.mode === "online") return localizationService.t("offline.backOnline");
      return "";
    },
  },
  watch: {
    message() {
      void this.$nextTick(() => this.measure());
    },
    online(value: boolean, previous: boolean) {
      this.clearTimer();
      if (value && !previous) {
        this.showRecovered = true;
        this.timer = setTimeout(() => {
          this.showRecovered = false;
          this.timer = null;
        }, this.confirmationMs);
      } else {
        this.showRecovered = false;
      }
    },
  },
  mounted() {
    this.stopWatching = watchConnectivity();
    window.addEventListener("resize", this.measure);
    void this.$nextTick(() => this.measure());
  },
  beforeUnmount() {
    this.stopWatching?.();
    this.clearTimer();
    window.removeEventListener("resize", this.measure);
    document.documentElement.style.removeProperty(OFFSET_PROPERTY);
  },
  methods: {
    measure() {
      if (!(this.$el as Element).isConnected) return;
      const banner = this.$refs.banner as HTMLElement | undefined;
      if (!this.message || !banner) {
        document.documentElement.style.removeProperty(OFFSET_PROPERTY);
        return;
      }
      document.documentElement.style.setProperty(OFFSET_PROPERTY, `${banner.offsetHeight}px`);
    },
    clearTimer() {
      if (this.timer !== null) {
        clearTimeout(this.timer);
        this.timer = null;
      }
    },
  },
});
</script>

<style scoped>
.offline-region {
  position: fixed;
  top: 0;
  inset-inline: 0;
  z-index: var(--z-banner);
}

.offline-banner {
  margin: 0;
  padding: calc(var(--space-2) + env(safe-area-inset-top, 0px)) var(--space-4) var(--space-2);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  text-align: center;
  color: var(--ion-text-color);
  animation: offline-in 0.2s var(--ease-out);
}

.offline-banner ion-icon {
  flex: none;
  font-size: var(--text-base);
}

.offline-banner.is-offline {
  background: var(--offline-bg);
}

.offline-banner.is-online {
  background: var(--leaf-wash);
}

@media (prefers-reduced-motion: reduce) {
  .offline-banner {
    animation: none;
  }
}

@keyframes offline-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
