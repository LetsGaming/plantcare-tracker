<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title>System Debug</ion-title>
        <ion-buttons slot="end">
          <ion-button color="danger" @click="clearLogs">
            <ion-icon slot="icon-only" :icon="trashOutline"></ion-icon>
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div class="debug-section-title">UI & Feedback</div>
      <ion-grid class="ion-no-padding">
        <ion-row>
          <ion-col size="6">
            <ion-button expand="block" fill="outline" color="success" @click="showToastSuccess">
              <ion-icon slot="start" :icon="checkmarkCircleOutline"></ion-icon>
              Success
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" fill="outline" color="danger" @click="showToastError">
              <ion-icon slot="start" :icon="alertCircleOutline"></ion-icon>
              Error
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" fill="outline" @click="showToastLineBreak">
              <ion-icon slot="start" :icon="checkmarkCircleOutline"></ion-icon>
              Toast w/ Multi-line
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" fill="outline" color="medium" @click="dismissToast">
              <ion-icon slot="start" :icon="trashOutline"></ion-icon>
              Dismiss All Toasts
            </ion-button>
          </ion-col>
        </ion-row>
      </ion-grid>

      <div class="debug-section-title">Authentication</div>
      <ion-card class="ion-no-margin ion-margin-bottom">
        <ion-card-content>
          <ion-row>
            <ion-col size="6">
              <ion-button expand="block" @click="loginSample">
                <ion-icon slot="start" :icon="logInOutline"></ion-icon>
                Login
              </ion-button>
            </ion-col>
            <ion-col size="6">
              <ion-button expand="block" color="medium" @click="logout">
                <ion-icon slot="start" :icon="logOutOutline"></ion-icon>
                Logout
              </ion-button>
            </ion-col>
          </ion-row>
        </ion-card-content>
      </ion-card>

      <div class="debug-section-title">API & Data Operations</div>
      <ion-grid class="ion-no-padding ion-margin-bottom">
        <ion-row>
          <ion-col size="6">
            <ion-button expand="block" color="tertiary" @click="getPlants">
              <ion-icon slot="start" :icon="leafOutline"></ion-icon>
              Get Plants
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" color="tertiary" @click="createPlant">
              <ion-icon slot="start" :icon="addOutline"></ion-icon>
              Create
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" color="warning" @click="triggerApiError">
              <ion-icon slot="start" :icon="bugOutline"></ion-icon>
              Trigger Error
            </ion-button>
          </ion-col>
          <ion-col size="6">
            <ion-button expand="block" color="light" @click="simulateOfflineSave">
              <ion-icon slot="start" :icon="saveOutline"></ion-icon>
              Save Offline
            </ion-button>
          </ion-col>
          <ion-col size="12">
            <ion-button expand="block" color="dark" @click="checkStorageSize">
              <ion-icon slot="start" :icon="folderOpenOutline"></ion-icon>
              Check Storage Footprint
            </ion-button>
          </ion-col>
        </ion-row>
      </ion-grid>

      <debug-media @log="pushLog" />

      <div class="debug-section-title">Console Logs ({{ logs.length }})</div>
      <debug-log-list :logs="logs" @clear="clearLogs" />
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonButton,
  IonIcon,
  IonGrid,
  IonRow,
  IonCol,
  IonCard,
  IonCardContent,
  IonButtons,
} from "@ionic/vue";
import {
  trashOutline,
  checkmarkCircleOutline,
  alertCircleOutline,
  logInOutline,
  logOutOutline,
  leafOutline,
  addOutline,
  bugOutline,
  saveOutline,
  folderOpenOutline,
} from "ionicons/icons";

import ToastService from "@/shared/services/general/ToastService";
import { useSessionStore } from "@/features/account/stores/session";
import { usePlantsStore } from "@/features/plants/stores/plants";
import StorageService from "@/shared/services/general/StorageService";
import DebugLogList, { type LogEntry } from "@/views/debug/DebugLogList.vue";
import DebugMedia from "@/views/debug/DebugMedia.vue";
import { formatBytes } from "@/views/debug/formatBytes";

export default defineComponent({
  name: "DebugView",
  components: {
    IonPage,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardContent,
    IonButtons,
    DebugLogList,
    DebugMedia,
  },
  setup() {
    return {
      trashOutline,
      checkmarkCircleOutline,
      alertCircleOutline,
      logInOutline,
      logOutOutline,
      leafOutline,
      addOutline,
      bugOutline,
      saveOutline,
      folderOpenOutline,
    };
  },
  data() {
    return {
      logs: [] as LogEntry[],
    };
  },
  methods: {
    pushLog(title: string, payload: unknown) {
      const p = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
      this.logs.unshift({
        title,
        payload: p,
        timestamp: new Date().toLocaleTimeString(),
      });
    },

    async checkStorageSize() {
      try {
        const bytes = await StorageService.getSizeInBytes();
        const readable = formatBytes(bytes);
        this.pushLog("Storage Footprint", {
          totalBytes: bytes,
          readableSize: readable,
        });
        ToastService.addToast({
          message: `Storage use: ${readable}`,
          color: "dark",
        });
      } catch (err) {
        this.pushLog("Storage Error", err);
      }
    },

    async dismissToast() {
      ToastService.dismissAllToasts();
      this.pushLog("Toast", "dismissed all");
    },

    async showToastLineBreak() {
      ToastService.showSuccess(
        "Line 1. Some super long and interesting text. Lorem ipsum dolor sit amet. \nLine 2 Lorem ipsum dolor sit amet. \nLine 3 Another line of text.",
        3000,
      );
      this.pushLog("Toast", "line break shown");
    },

    async showToastSuccess() {
      ToastService.showSuccess("Test success", 2000);
      this.pushLog("Toast", "success shown");
    },

    async showToastError() {
      ToastService.showError("Test error: We ran into an issue.", 4000);
      this.pushLog("Toast", "error shown");
    },

    async loginSample() {
      try {
        const creds = { username: "demo@demo.com", password: "password" };
        const res = await useSessionStore().login(creds);
        this.pushLog("Auth: Login", res);
        ToastService.showSuccess("Logged in (debug)");
      } catch (err) {
        this.pushLog("Auth Login Error", err);
        ToastService.showError("Login failed");
      }
    },

    async logout() {
      try {
        await useSessionStore().logout();
        this.pushLog("Auth: Logout", "ok");
        ToastService.addToast({ message: "Logged out", color: "medium" });
      } catch (err) {
        this.pushLog("Auth Logout Error", err);
      }
    },

    async getPlants() {
      try {
        await usePlantsStore().ensureLoaded({ force: true });
        const res = usePlantsStore().personalPlants;
        this.pushLog("Get Plants", res);
      } catch (err) {
        this.pushLog("Get Plants Error", err);
      }
    },

    async createPlant() {
      const sample = { name: "Debug Plant", scientificName: "Debugus plantus" };
      this.pushLog("Create Plant (Simulated)", sample);
    },

    async triggerApiError() {
      try {
        // A plant that cannot exist: the request fails with a 404.
        await usePlantsStore().fetchOne(-1);
      } catch (err) {
        this.pushLog("API Error (expected)", err);
        ToastService.showError("API error triggered");
      }
    },

    simulateOfflineSave() {
      const payload = { ts: new Date().toISOString(), note: "offline sample" };
      localStorage.setItem("debug-offline", JSON.stringify(payload));
      this.pushLog("Offline Save", payload);
      ToastService.addToast({ message: "Saved to storage", color: "tertiary" });
    },

    clearLogs() {
      this.logs = [];
    },
  },
});
</script>
