<template>
  <IonModal
    v-if="mounted"
    :is-open="isOpen"
    :aria-label="translatedTitle"
    :can-dismiss="canDismissModal"
    @didPresent="captureBaseline"
    @didDismiss="onDidDismiss"
  >
    <ModalHeader :headerTitle="modalTitle" @close="requestClose" />
    <IonContent>
      <FormComponent
        :item="formData"
        :formFields="formFields"
        :cardTitle="formTitle"
        :submitLabel="submitLabel"
        :extra-content-component="extraContentComponent"
        :extra-content-data="extraContentData"
        :is-loading="isLoading"
        :delete-label="deleteLabel"
        :delete-consequence="deleteConsequence"
        :field-errors="fieldErrors"
        :onSubmitClick="submitHandler"
        :onDeleteClick="deleteHandler"
      >
        <template #after-field="{ modelKey }">
          <slot name="after-field" :model-key="modelKey" />
        </template>
      </FormComponent>
      <slot />
    </IonContent>
  </IonModal>

  <DiscardDialog :is-open="showDiscard" @confirm="discard" @cancel="showDiscard = false" />
</template>

<script lang="ts">
import { defineComponent, PropType } from "vue";
import { IonModal, IonContent } from "@ionic/vue";
import ModalHeader from "@/shared/components/modal/ModalHeader.vue";
import DiscardDialog from "@/shared/components/modal/DiscardDialog.vue";
import { unsavedGuard } from "@/shared/components/modal/unsavedGuard";
import FormComponent from "@/shared/components/formcomponent/FormComponent.vue";
import localizationService from "@/shared/services/general/LocalizationService";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";
import { formSnapshot } from "@/shared/utils/formState";

export default defineComponent({
  name: "BaseFormModal",
  components: {
    IonModal,
    IonContent,
    ModalHeader,
    DiscardDialog,
    FormComponent,
  },
  props: {
    isLoading: { type: Boolean, required: true },
    isOpen: { type: Boolean, required: true },
    modalTitle: { type: String, required: true },
    formTitle: { type: String, required: true },
    submitLabel: { type: String, required: true },
    formData: { type: Object, required: true },
    formFields: { type: Array as PropType<FormField[]>, required: true },
    extraContentComponent: { type: Object as PropType<Component> },
    extraContentData: { type: Object as PropType<Record<string, unknown>> },
    deleteHandler: { type: Function as PropType<() => void | Promise<void>> },
    deleteLabel: { type: String, default: "" },
    deleteConsequence: { type: String, default: "" },
    fieldErrors: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
  },
  emits: ["close", "submit"],
  setup(props) {
    return useMountWhileOpen(() => props.isOpen);
  },
  mixins: [unsavedGuard],
  computed: {
    translatedTitle(): string {
      return this.t(this.modalTitle, this.modalTitle);
    },
  },
  methods: {
    t(key: string, fallback: string) {
      return localizationService.t(key, undefined, fallback);
    },
    currentSnapshot(): string {
      return formSnapshot(this.formData);
    },
    submitHandler() {
      this.$emit("submit", this.formData);
    },
    onDidDismiss() {
      this.$emit("close");
      this.release();
    },
  },
});
</script>
