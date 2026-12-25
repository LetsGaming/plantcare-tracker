import { ref, type Ref } from "vue";
import type { WateringDraft } from "@/features/watering/components/WateringRecordModal.vue";
import { useWateringStore } from "@/features/watering/stores/watering";
import { UNDO_TOAST_MS } from "@/features/watering/utils/undo";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";

const RETRY_TOAST_MS = 6000;

interface RecordEditor {
  plantId: () => number;
  showModal: Ref<boolean>;
  modalMode: Ref<"add" | "edit">;
  selectedRecord: Ref<WateringEntry | null>;
}

const t = (key: string) => localizationService.t(key, undefined, key);

const toPayload = (draft: WateringDraft): AddWateringRecord => ({
  date: draft.date,
  usedFertilizer: draft.fertilizerTypeId !== undefined,
  fertilizerTypeId: draft.fertilizerTypeId,
});

/** Saving and deleting from the record form, each with its undo or retry toast. */
export const useRecordWrites = ({
  plantId,
  showModal,
  modalMode,
  selectedRecord,
}: RecordEditor) => {
  const isSaving = ref(false);

  const undoCreate = async (recordId: number) => {
    try {
      await useWateringStore().deleteRecord(plantId(), recordId);
      ToastService.showSuccess({ key: "plantdetail.undone" });
    } catch (error) {
      console.error("Undo watering failed:", error);
    }
  };

  const submitDraft = async (draft: WateringDraft) => {
    if (isSaving.value) return;
    const payload = toPayload(draft);
    const editing = modalMode.value === "edit" ? selectedRecord.value : null;

    isSaving.value = true;
    try {
      if (editing) {
        await useWateringStore().editRecord(plantId(), editing.id, payload);
        ToastService.showSuccess({ key: "plantdetail.record_updated" });
      } else {
        const created = await useWateringStore().addRecord(plantId(), payload);
        ToastService.showToastWithAction(
          { key: "plantdetail.record_saved" },
          t("plantdetail.undo"),
          () => void undoCreate(created.id),
          UNDO_TOAST_MS,
        );
      }
      isSaving.value = false;
      showModal.value = false;
    } catch (error) {
      console.error("Saving the watering failed:", error);
      isSaving.value = false;
      ToastService.showToastWithAction(
        { key: "plantdetail.save_failed" },
        t("toast.retry"),
        () => void submitDraft(draft),
        RETRY_TOAST_MS,
      );
    }
  };

  const restore = async (record: WateringEntry) => {
    try {
      await useWateringStore().addRecord(plantId(), {
        date: record.date,
        usedFertilizer: record.usedFertilizer,
        fertilizerTypeId: record.fertilizerTypeId,
      });
      ToastService.showSuccess({ key: "plantdetail.record_restored" });
    } catch (error) {
      console.error("Restoring the watering failed:", error);
    }
  };

  const deleteSelected = async () => {
    const record = selectedRecord.value;
    if (!record || isSaving.value) return;

    isSaving.value = true;
    try {
      await useWateringStore().deleteRecord(plantId(), record.id);
      isSaving.value = false;
      showModal.value = false;
      selectedRecord.value = null;
      ToastService.showToastWithAction(
        { key: "plantdetail.record_deleted" },
        t("plantdetail.undo"),
        () => void restore(record),
        UNDO_TOAST_MS,
      );
    } catch (error) {
      console.error("Deleting the watering failed:", error);
      isSaving.value = false;
      ToastService.showToastWithAction(
        { key: "plantdetail.delete_failed" },
        t("toast.retry"),
        () => void deleteSelected(),
        RETRY_TOAST_MS,
      );
    }
  };

  return { isSaving, submitDraft, deleteSelected };
};
