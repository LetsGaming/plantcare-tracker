import { describe, it, expect, vi, beforeEach } from "vitest";
import { defineComponent, h } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createTestingPinia } from "@pinia/testing";
import { fakeJwt } from "./helpers";

vi.mock("@/shared/services/general/ToastService", async () =>
  (await import("./helpers")).toastModule(),
);
vi.mock("@/shared/services/general/LocalizationService", async () =>
  (await import("./helpers")).localizationModule(),
);

import Profile from "@/features/account/views/Profile.vue";
import ProfileEditingModal from "@/features/account/components/ProfileEditingModal.vue";
import ConfirmDialog from "@/shared/components/modal/ConfirmDialog.vue";
import { ApiError } from "@/shared/utils/apiUtils";
import { useSessionStore } from "@/features/account/stores/session";

const passthrough = (tag = "div") =>
  defineComponent({
    inheritAttrs: true,
    render() {
      return h(tag, this.$slots.default?.());
    },
  });

const IonInputStub = defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue", "ionBlur"],
  render() {
    return h("input", {
      value: this.modelValue,
      onInput: (e: Event) => this.$emit("update:modelValue", (e.target as HTMLInputElement).value),
    });
  },
});

const IonButtonStub = defineComponent({
  props: { disabled: Boolean },
  emits: ["click"],
  render() {
    return h(
      "button",
      { disabled: this.disabled, onClick: () => this.$emit("click") },
      this.$slots.default?.(),
    );
  },
});

const stubs = {
  IonModal: passthrough(),
  IonItem: passthrough(),
  IonInput: IonInputStub,
  IonButton: IonButtonStub,
  IonSpinner: passthrough("i"),
  IonIcon: passthrough("i"),
  IonPage: passthrough(),
  IonContent: passthrough(),
  IonCard: passthrough(),
  IonCardContent: passthrough(),
  AdminHeader: true,
  ProfileEditingModal: true,
};

const wrongPassword = () =>
  new ApiError(400, {
    error: { message: "Validation failed", fields: { currentPassword: "Wrong password" } },
  });

describe("ConfirmDialog password", () => {
  const mountDialog = () =>
    mount(ConfirmDialog, {
      props: {
        isOpen: true,
        title: "Delete?",
        confirmLabel: "Delete account",
        passwordLabel: "Current password",
        passwordError: "",
      },
      global: { stubs },
    });

  const confirmButton = (wrapper: ReturnType<typeof mountDialog>) =>
    wrapper.findAll("button").find((b) => b.text() === "Delete account")!;

  it("keeps confirm disabled until a password is typed and emits it", async () => {
    const wrapper = mountDialog();
    expect(confirmButton(wrapper).attributes("disabled")).toBeDefined();
    await wrapper.find("input").setValue("secret");
    expect(confirmButton(wrapper).attributes("disabled")).toBeUndefined();
    await confirmButton(wrapper).trigger("click");
    expect(wrapper.emitted("confirm")).toEqual([["secret"]]);
  });

  it("shows the password error", async () => {
    const wrapper = mountDialog();
    await wrapper.setProps({ passwordError: "Wrong password" });
    expect(wrapper.text()).toContain("Wrong password");
  });
});

describe("ProfileEditingModal delete", () => {
  it("passes the delete error down and emits the typed password", async () => {
    const wrapper = mount(ProfileEditingModal, {
      props: {
        isOpen: true,
        profileData: { currentPassword: "" },
        formFields: [],
        showDelete: true,
        accountName: "grower",
        deleteError: "Wrong password",
      },
      global: { stubs: { ...stubs, BaseFormModal: passthrough(), ConfirmDialog: true } },
    });
    const dialog = wrapper.findComponent(ConfirmDialog);
    expect(dialog.props("passwordError")).toBe("Wrong password");
    expect(dialog.props("passwordLabel")).toBe("account.delete_password_label");
    dialog.vm.$emit("confirm", "secret");
    expect(wrapper.emitted("delete")).toEqual([[{ currentPassword: "secret" }]]);
  });
});

describe("Profile view", () => {
  let session: ReturnType<typeof useSessionStore>;

  const mountProfile = () => {
    const pinia = createTestingPinia({ stubActions: true, createSpy: vi.fn });
    session = useSessionStore(pinia);
    session.token = fakeJwt({ id: 1, username: "grower", role: "user" });
    return mount(Profile, { global: { plugins: [pinia], stubs } });
  };

  beforeEach(() => vi.clearAllMocks());

  const modalOf = (wrapper: ReturnType<typeof mountProfile>) =>
    wrapper.findComponent({ name: "ProfileEditingModal" });

  it("asks for the current password as the first field", () => {
    const fields = modalOf(mountProfile()).props("formFields") as FormField[];
    expect(fields[0]).toMatchObject({
      type: "password",
      modelKey: "currentPassword",
      autocomplete: "current-password",
    });
  });

  it("requires the current password before saving", async () => {
    const wrapper = mountProfile();
    modalOf(wrapper).vm.$emit("save", { username: "other", currentPassword: "" });
    await flushPromises();
    expect(session.editProfile).not.toHaveBeenCalled();
    expect(modalOf(wrapper).props("fieldErrors")).toEqual({
      currentPassword: "account.error_current_password_required",
    });
  });

  it("saves with the current password", async () => {
    const wrapper = mountProfile();
    const profile = { username: "other", currentPassword: "pw" };
    modalOf(wrapper).vm.$emit("save", profile);
    await flushPromises();
    expect(session.editProfile).toHaveBeenCalledWith(expect.objectContaining(profile));
  });

  it("shows the server's wrong password error under the field", async () => {
    const wrapper = mountProfile();
    vi.mocked(session.editProfile).mockRejectedValueOnce(wrongPassword());
    modalOf(wrapper).vm.$emit("save", { username: "other", currentPassword: "bad" });
    await flushPromises();
    expect(modalOf(wrapper).props("fieldErrors")).toEqual({ currentPassword: "Wrong password" });
  });

  it("deletes with the typed password", async () => {
    const wrapper = mountProfile();
    modalOf(wrapper).vm.$emit("delete", { currentPassword: "pw" });
    await flushPromises();
    expect(session.deleteProfile).toHaveBeenCalledWith("pw");
  });

  it("shows a rejected delete password in the confirm dialog", async () => {
    const wrapper = mountProfile();
    vi.mocked(session.deleteProfile).mockRejectedValueOnce(wrongPassword());
    modalOf(wrapper).vm.$emit("delete", { currentPassword: "bad" });
    await flushPromises();
    expect(modalOf(wrapper).props("deleteError")).toBe("Wrong password");
  });
});
