<template>
  <IonModal
    v-if="mounted"
    :is-open="isOpen"
    :aria-label="t(title)"
    :can-dismiss="canDismissModal"
    @didPresent="captureBaseline"
    @didDismiss="onDidDismiss"
  >
    <ModalHeader :headerTitle="title" @close="requestClose" />

    <FormSteps :step="step" />

    <IonContent>
      <FormComponent
        v-if="step === 1"
        :item="form"
        :formFields="formFields"
        :cardTitle="t('substrate.info.title')"
        submitLabel="form.next"
        :is-loading="isLoading"
        :onSubmitClick="goToComponents"
        :onDeleteClick="deletable ? emitDelete : undefined"
        :delete-label="form.name"
        :delete-consequence="deleteConsequence"
      />

      <ComponentSelection
        v-else
        :title="selectionTitle"
        :components="availableComponents"
        :loading="catalogueLoading"
        :selectedComponentIds="selectedComponentIds"
        :componentParts="componentParts"
        :show-errors="showPartErrors"
        @toggle-component="toggleComponent"
        @update-part="setPart"
      />
    </IonContent>

    <SelectionFooter
      v-if="step === 2"
      :valid="selectionValid"
      :hint="selectionHint"
      :is-loading="isLoading"
      @back="step = 1"
      @save="submit"
    />
  </IonModal>

  <ConfirmDialog
    :is-open="showDiscard"
    :title="t('form2.discard_title')"
    :message="t('form2.discard_message')"
    :confirm-label="t('form2.discard_confirm')"
    :cancel-label="t('form2.keep_editing')"
    danger
    @confirm="discard"
    @cancel="showDiscard = false"
  />
</template>

<script lang="ts">
import { NAME_MAX_LENGTH } from "@/shared/utils/formLimits";
import { defineComponent, PropType } from "vue";
import { mapActions, mapState } from "pinia";
import { IonModal, IonContent } from "@ionic/vue";
import ModalHeader from "@/shared/components/modal/ModalHeader.vue";
import ConfirmDialog from "@/shared/components/modal/ConfirmDialog.vue";
import FormComponent from "@/shared/components/formcomponent/FormComponent.vue";
import ComponentSelection from "@/features/substrates/components/ComponentSelection.vue";
import FormSteps from "@/features/substrates/components/FormSteps.vue";
import SelectionFooter from "@/features/substrates/components/SelectionFooter.vue";
import { useComponentsStore } from "@/features/components/stores/components";
import localizationService from "@/shared/services/general/LocalizationService";
import { useMountWhileOpen } from "@/shared/components/modal/useMountWhileOpen";
import { formSnapshot } from "@/shared/utils/formState";
import { parsePart, selectionIsValid } from "@/features/substrates/utils/substrateParts";

interface SubstrateDraft {
  name: string;
  isPublic: boolean;
  image: File | null;
}

const blankForm = (): SubstrateDraft => ({ name: "", isPublic: false, image: null });

/** Two-step substrate editor shared by the add and edit modals: details, then components with parts. */
export default defineComponent({
  name: "SubstrateFormModal",
  emits: ["close", "save", "delete"],
  components: {
    IonModal,
    IonContent,
    ModalHeader,
    ConfirmDialog,
    FormComponent,
    ComponentSelection,
    FormSteps,
    SelectionFooter,
  },
  props: {
    isOpen: { type: Boolean, required: true },
    isLoading: { type: Boolean, default: false },
    title: { type: String, required: true },
    selectionTitle: { type: String, required: true },
    /** Existing substrate to edit; null starts an empty draft. */
    substrate: { type: Object as PropType<SubstrateView | null>, default: null },
    /** Offer the picture field (new substrates only; existing ones change pictures on the detail page). */
    allowImage: { type: Boolean, default: false },
    deletable: { type: Boolean, default: false },
  },
  setup(props) {
    return useMountWhileOpen(() => props.isOpen);
  },
  data() {
    return {
      step: 1,
      form: blankForm(),
      selectedComponentIds: [] as number[],
      componentParts: {} as Record<number, number | string>,
      showPartErrors: false,
      baseline: null as string | null,
      showDiscard: false,
    };
  },
  created() {
    this.resetDraft();
    if (this.isOpen) this.loadCatalogue();
  },
  computed: {
    ...mapState(useComponentsStore, {
      availableComponents: "selectableComponents",
      componentsStatus: (store) => store.status,
    }),
    catalogueLoading(): boolean {
      return (
        this.availableComponents.length === 0 &&
        (this.componentsStatus === "idle" || this.componentsStatus === "loading")
      );
    },
    formFields(): FormField[] {
      const fields: FormField[] = [
        {
          type: "input",
          modelKey: "name",
          label: this.t("substrate.field.name"),
          required: true,
          autocapitalize: "words",
          maxlength: NAME_MAX_LENGTH,
          enterkeyhint: "done",
        },
        {
          type: "radio",
          modelKey: "isPublic",
          label: this.t("substrate.field.visibility"),
          options: [
            { value: true, label: this.t("substrate.visibility.public") },
            { value: false, label: this.t("substrate.visibility.private") },
          ],
          defaultValue: Boolean(this.substrate?.isPublic),
        },
      ];
      if (this.allowImage) {
        fields.push({ type: "file", modelKey: "image", label: this.t("plant.image.upload") });
      }
      return fields;
    },
    deleteConsequence(): string {
      return this.t("modal2.substrate_delete_consequence");
    },
    selectionValid(): boolean {
      return selectionIsValid(this.selectedComponentIds, this.componentParts);
    },
    selectionHint(): string {
      return this.selectedComponentIds.length === 0
        ? this.t("substrate.select_component_required")
        : this.t("component.selection.error_positive");
    },
    isDirty(): boolean {
      return this.baseline !== null && this.currentSnapshot() !== this.baseline;
    },
  },
  watch: {
    isOpen(open: boolean) {
      this.baseline = null;
      if (open) {
        this.resetDraft();
        this.loadCatalogue();
      } else this.showDiscard = false;
    },
    "substrate.id"() {
      this.resetDraft();
    },
  },
  methods: {
    ...mapActions(useComponentsStore, { ensureComponentsLoaded: "ensureLoaded" }),
    async loadCatalogue() {
      try {
        await this.ensureComponentsLoaded();
      } catch (error: unknown) {
        console.error("Error loading components", error);
      }
    },
    t(key: string, vars?: Record<string, string | number>) {
      return localizationService.t(key, vars, key);
    },
    currentSnapshot(): string {
      return `${formSnapshot(this.form)}|${JSON.stringify([
        [...this.selectedComponentIds].sort(),
        this.selectedComponentIds.map((id) => [id, String(this.componentParts[id] ?? "")]),
      ])}`;
    },
    captureBaseline() {
      this.baseline = this.currentSnapshot();
    },
    resetDraft() {
      this.step = 1;
      this.showPartErrors = false;
      const source = this.substrate;
      this.form = source
        ? { name: source.name, isPublic: source.isPublic, image: null }
        : blankForm();
      this.selectedComponentIds = source ? (source.components ?? []).map((c) => c.id) : [];
      this.componentParts = source
        ? Object.fromEntries((source.components ?? []).map((c) => [c.id, c.parts]))
        : {};
    },
    goToComponents() {
      this.step = 2;
    },
    setPart(id: number, value: number | string) {
      this.componentParts[id] = value;
    },
    toggleComponent(id: number) {
      const index = this.selectedComponentIds.indexOf(id);
      if (index > -1) {
        this.selectedComponentIds.splice(index, 1);
        delete this.componentParts[id];
      } else {
        this.selectedComponentIds.push(id);
      }
    },
    submit() {
      if (!this.selectionValid) {
        this.showPartErrors = true;
        return;
      }
      const parts: Record<number, number> = {};
      for (const id of this.selectedComponentIds) {
        parts[id] = parsePart(this.componentParts[id]) as number;
      }
      this.$emit("save", {
        meta: { ...this.form },
        componentIds: [...this.selectedComponentIds],
        parts,
      });
    },
    emitDelete() {
      this.$emit("delete", this.substrate?.id);
    },
    requestClose() {
      if (this.isLoading) return;
      if (this.isDirty) {
        this.showDiscard = true;
        return;
      }
      this.$emit("close");
    },
    discard() {
      this.showDiscard = false;
      this.$emit("close");
    },
    canDismissModal(): Promise<boolean> {
      if (!this.isOpen) return Promise.resolve(true);
      if (this.isLoading) return Promise.resolve(false);
      if (this.isDirty) {
        this.showDiscard = true;
        return Promise.resolve(false);
      }
      return Promise.resolve(true);
    },
    onDidDismiss() {
      this.$emit("close");
      this.release();
    },
  },
});
</script>
