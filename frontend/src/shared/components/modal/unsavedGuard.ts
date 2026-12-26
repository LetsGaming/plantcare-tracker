import { defineComponent } from "vue";

/**
 * Asks before a form dialog drops what was typed. The dialog overrides `currentSnapshot`, calls
 * `captureBaseline` once presented and renders `DiscardDialog` while `showDiscard` is set.
 */
export const unsavedGuard = defineComponent({
  props: {
    isOpen: { type: Boolean, required: true },
    isLoading: { type: Boolean, default: false },
    guardUnsaved: { type: Boolean, default: true },
  },
  emits: ["close"],
  data() {
    return { baseline: null as string | null, showDiscard: false };
  },
  watch: {
    isOpen(open: boolean) {
      this.baseline = null;
      if (!open) this.showDiscard = false;
    },
  },
  methods: {
    currentSnapshot(): string {
      return "";
    },
    captureBaseline() {
      this.baseline = this.currentSnapshot();
    },
    hasUnsavedChanges(): boolean {
      return (
        this.guardUnsaved && this.baseline !== null && this.currentSnapshot() !== this.baseline
      );
    },
    canDismissModal(): Promise<boolean> {
      if (!this.isOpen) return Promise.resolve(true);
      if (this.isLoading) return Promise.resolve(false);
      if (this.hasUnsavedChanges()) {
        this.showDiscard = true;
        return Promise.resolve(false);
      }
      return Promise.resolve(true);
    },
    requestClose() {
      if (this.isLoading) return;
      if (this.hasUnsavedChanges()) {
        this.showDiscard = true;
        return;
      }
      this.$emit("close");
    },
    discard() {
      this.showDiscard = false;
      this.$emit("close");
    },
  },
});
