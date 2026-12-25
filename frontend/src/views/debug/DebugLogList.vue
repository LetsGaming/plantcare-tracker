<template>
  <ion-list v-if="logs.length > 0" class="log-list">
    <ion-button expand="block" fill="clear" size="small" @click="$emit('clear')">
      <ion-icon slot="start" :icon="trashOutline"></ion-icon>
      Clear Logs
    </ion-button>
    <ion-item v-for="(l, idx) in logs" :key="idx" lines="full" class="log-item">
      <ion-label>
        <div class="log-header">
          <span class="log-timestamp">{{ l.timestamp }}</span>
          <strong class="log-title">{{ l.title }}</strong>
        </div>
        <pre class="mono">{{ l.payload }}</pre>
      </ion-label>
    </ion-item>
  </ion-list>
  <div v-else class="empty-state">
    <ion-icon :icon="terminalOutline"></ion-icon>
    <p>No logs recorded yet</p>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { IonButton, IonIcon, IonItem, IonLabel, IonList } from "@ionic/vue";
import { terminalOutline, trashOutline } from "ionicons/icons";

export interface LogEntry {
  title: string;
  payload: string;
  timestamp: string;
}

export default defineComponent({
  name: "DebugLogList",
  components: { IonButton, IonIcon, IonItem, IonLabel, IonList },
  props: {
    logs: { type: Array as PropType<LogEntry[]>, required: true },
  },
  emits: ["clear"],
  setup() {
    return { terminalOutline, trashOutline };
  },
});
</script>

<style scoped>
.log-list {
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.log-item {
  --padding-start: 12px;
  --inner-padding-end: 12px;
}

.log-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.log-timestamp {
  font-size: 10px;
  color: var(--ion-color-medium);
  font-family: monospace;
}

.log-title {
  font-size: 13px;
  color: var(--ion-color-primary);
}

.mono {
  font-family: ui-monospace, "Courier New", monospace;
  white-space: pre-wrap;
  font-size: 11px;
  background: #1e1e1e;
  color: #00ff41;
  padding: 10px;
  border-radius: 6px;
  margin: 4px 0;
  max-height: 250px;
  overflow-y: auto;
  border: 1px solid #333;
}

.empty-state {
  text-align: center;
  color: var(--ion-color-medium);
  margin-top: 40px;
}

.empty-state ion-icon {
  font-size: 48px;
  opacity: 0.3;
}
</style>
