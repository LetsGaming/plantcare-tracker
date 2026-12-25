<template>
  <form class="login-form" novalidate @submit.prevent="submit">
    <h2 class="form-heading">
      {{ isRegisterMode ? t("login2.heading_register") : t("login2.heading_login") }}
    </h2>

    <p v-if="notice" class="form-notice" role="status">{{ notice }}</p>

    <InputField
      ref="usernameInput"
      v-model="username"
      :field="usernameField"
      :error="errors.username"
      @blur="validateUsername"
    />
    <PasswordField
      ref="passwordInput"
      v-model="password"
      :field="passwordField"
      :error="errors.password"
      @blur="validatePassword"
    />
    <PasswordField
      v-if="isRegisterMode"
      ref="confirmInput"
      v-model="confirmPassword"
      :field="confirmField"
      :error="errors.confirmPassword"
      @blur="validateConfirm"
    />

    <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

    <ion-button expand="block" type="submit" :disabled="loading" class="submit">
      <ion-spinner v-if="loading" name="crescent" />
      <span v-else>{{ isRegisterMode ? t("auth.register") : t("auth.login") }}</span>
    </ion-button>

    <ion-button expand="block" fill="clear" type="button" :disabled="loading" @click="toggleMode">
      {{ isRegisterMode ? t("auth.already_have_account") : t("auth.no_account_register") }}
    </ion-button>

    <ion-button
      expand="block"
      fill="clear"
      color="medium"
      type="button"
      :disabled="loading"
      @click="guestLogin"
    >
      {{ t("auth.continue_as_guest") }}
    </ion-button>
  </form>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import { IonButton, IonSpinner } from "@ionic/vue";

import { mapActions } from "pinia";
import { useSessionStore } from "@/features/account/stores/session";
import InputFieldComponent from "@/shared/components/formcomponent/fields/InputField.vue";
import PasswordFieldComponent from "@/shared/components/formcomponent/fields/PasswordField.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { describeUserFixableError, fieldErrorsFrom } from "@/shared/utils/apiErrorMessage";
import {
  classifyFailure,
  describeRequestFailure,
  withoutErrorToasts,
} from "@/shared/utils/requestFeedback";
import { focusFieldHost } from "@/shared/components/formcomponent/fieldShared";

const emptyErrors = () => ({ username: "", password: "", confirmPassword: "" });

export default defineComponent({
  name: "LoginForm",

  components: {
    IonButton,
    IonSpinner,
    InputField: InputFieldComponent,
    PasswordField: PasswordFieldComponent,
  },

  emits: ["authenticated"],

  data() {
    return {
      username: "",
      password: "",
      confirmPassword: "",
      loading: false,
      isRegisterMode: false,
      errors: emptyErrors(),
      formError: "",
      notice: "",
    };
  },

  computed: {
    usernameField(): InputField {
      return {
        type: "input",
        modelKey: "username",
        label: "auth.username.label",
        required: true,
        autocomplete: "username",
        autocapitalize: "off",
        autocorrect: "off",
        enterkeyhint: "next",
      };
    },
    passwordField(): PasswordField {
      return {
        type: "password",
        modelKey: "password",
        label: "auth.password.label",
        required: true,
        autocomplete: this.isRegisterMode ? "new-password" : "current-password",
        enterkeyhint: this.isRegisterMode ? "next" : "go",
      };
    },
    confirmField(): PasswordField {
      return {
        type: "password",
        modelKey: "confirmPassword",
        label: "auth.confirm_password.label",
        required: true,
        autocomplete: "new-password",
        enterkeyhint: "go",
      };
    },
  },

  methods: {
    ...mapActions(useSessionStore, {
      signIn: "login",
      signInAsGuest: "guestLogin",
      signUp: "register",
    }),
    t(key: string, fallback?: string) {
      return localizationService.t(key, undefined, fallback ?? key);
    },

    toggleMode() {
      this.isRegisterMode = !this.isRegisterMode;
      this.errors = emptyErrors();
      this.formError = "";
      this.notice = "";
      this.confirmPassword = "";
    },

    validateUsername(): boolean {
      this.errors.username = this.username.trim() ? "" : this.t("login2.username_required");
      return !this.errors.username;
    },
    validatePassword(): boolean {
      this.errors.password = this.password ? "" : this.t("login2.password_required");
      return !this.errors.password;
    },
    validateConfirm(): boolean {
      if (!this.isRegisterMode) return true;
      if (!this.confirmPassword) {
        this.errors.confirmPassword = this.t("login2.confirm_required");
      } else if (this.confirmPassword !== this.password) {
        this.errors.confirmPassword = this.t("login2.passwords_mismatch");
      } else {
        this.errors.confirmPassword = "";
      }
      return !this.errors.confirmPassword;
    },
    validateAll(): boolean {
      const results = [this.validateUsername(), this.validatePassword(), this.validateConfirm()];
      return results.every(Boolean);
    },

    async submit() {
      if (this.loading) return;
      this.formError = "";
      this.notice = "";
      if (!this.validateAll()) {
        this.$nextTick(() => this.focusFirstError());
        return;
      }
      if (this.isRegisterMode) await this.handleRegister();
      else await this.handleLogin();
    },

    focusField(ref: "usernameInput" | "passwordInput" | "confirmInput") {
      const field = this.$refs[ref] as { $el?: HTMLElement } | undefined;
      focusFieldHost(field?.$el ?? null);
    },

    focusFirstError() {
      if (this.errors.username) this.focusField("usernameInput");
      else if (this.errors.password) this.focusField("passwordInput");
      else if (this.errors.confirmPassword) this.focusField("confirmInput");
    },

    reportFailure(error: unknown, actionKey: string) {
      this.formError = describeRequestFailure(error, "auth.title", actionKey);
    },

    async handleLogin() {
      this.loading = true;
      try {
        await withoutErrorToasts(() =>
          this.signIn({ username: this.username.trim(), password: this.password }),
        );
        this.$emit("authenticated");
      } catch (error) {
        const kind = classifyFailure(error);
        if (kind === "unauthorized" || kind === "fixable") {
          this.formError = this.t("login2.invalid_credentials");
          this.$nextTick(() => this.focusField("passwordInput"));
        } else {
          this.reportFailure(error, "auth.login_failed");
        }
      } finally {
        this.loading = false;
      }
    },

    async guestLogin() {
      if (this.loading) return;
      this.formError = "";
      this.loading = true;
      try {
        await withoutErrorToasts(() => this.signInAsGuest());
        this.$emit("authenticated");
      } catch (error) {
        this.reportFailure(error, "auth.failed_guest");
      } finally {
        this.loading = false;
      }
    },

    async handleRegister() {
      this.loading = true;
      try {
        await withoutErrorToasts(() =>
          this.signUp({ username: this.username.trim(), password: this.password }),
        );
        this.password = "";
        this.confirmPassword = "";
        this.errors = emptyErrors();
        this.isRegisterMode = false;
        this.notice = this.t("login2.registered");
      } catch (error) {
        const fields = fieldErrorsFrom(error);
        const fixable = describeUserFixableError(error);
        if (fields.username || fields.password) {
          this.errors.username = fields.username ?? "";
          this.errors.password = fields.password ?? "";
        } else if (fixable) {
          this.errors.username = fixable;
        } else {
          this.reportFailure(error, "auth.registration_failed");
        }
      } finally {
        this.loading = false;
      }
    },
  },
});
</script>

<style scoped>
.login-form {
  display: grid;
  gap: var(--space-2);
}

.form-heading {
  font-size: var(--text-lg);
  margin-bottom: var(--space-1);
}

.form-notice {
  margin: 0;
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--leaf-wash);
  color: var(--ion-text-color);
  font-size: var(--text-sm);
}

.form-error {
  margin: 0;
  color: var(--ion-color-danger);
  font-weight: 600;
  font-size: var(--text-sm);
}

.submit {
  margin-top: var(--space-2);
}
</style>
