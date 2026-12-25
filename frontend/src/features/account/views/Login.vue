<template>
  <ion-page>
    <ion-content>
      <div v-if="isCheckingLogin" class="login-loading" role="status">
        <ion-spinner />
        <span class="sr-only">{{ t("login2.checking", "Checking your session") }}</span>
      </div>

      <div v-else class="login-shell">
        <header class="brand">
          <PlantPlaceholder kind="plant" seed="welcome" class="brand-art" />
          <h1 class="brand-name">{{ t("login2.app_name", "PlantCare") }}</h1>
          <p class="brand-welcome">{{ t("login2.welcome") }}</p>
        </header>

        <LoginForm @authenticated="redirectUser" />
      </div>
    </ion-content>
  </ion-page>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonPage, IonContent, IonSpinner } from "@ionic/vue";

import { mapActions } from "pinia";
import { useSessionStore } from "@/features/account/stores/session";
import LoginForm from "@/features/account/components/LoginForm.vue";
import PlantPlaceholder from "@/shared/components/ui/PlantPlaceholder.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { safeRedirectPath } from "@/shared/utils/formState";

export default defineComponent({
  name: "LoginView",

  components: {
    IonPage,
    IonContent,
    IonSpinner,
    LoginForm,
    PlantPlaceholder,
  },

  data() {
    return {
      isCheckingLogin: true,
    };
  },

  async mounted() {
    try {
      if (await this.ensureAuthenticated()) this.redirectUser();
    } catch {
      // A failed session check just means the form is shown.
    } finally {
      this.isCheckingLogin = false;
    }
  },

  methods: {
    ...mapActions(useSessionStore, {
      ensureAuthenticated: "ensureAuthenticated",
    }),
    t(key: string, fallback?: string) {
      return localizationService.t(key, undefined, fallback ?? key);
    },

    redirectUser() {
      const target = safeRedirectPath(this.$route.query.redirect);
      this.$router.replace(target ?? { name: "plant-overview" });
    },
  },
});
</script>

<style scoped>
.login-loading {
  min-height: 100%;
  display: grid;
  place-items: center;
}

.login-shell {
  min-height: 100%;
  width: 100%;
  max-width: 440px;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-5);
}

.brand {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  text-align: center;
}

.brand-art {
  width: 112px;
  height: 112px;
  min-height: 0;
  border-radius: var(--radius-lg);
}

.brand-name {
  font-size: var(--text-2xl);
  color: var(--ion-color-primary);
}

.brand-welcome {
  margin: 0;
  color: var(--ink-soft);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
