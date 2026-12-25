import { computed, ref, nextTick, type Ref } from "vue";
import { usePlantsStore } from "@/features/plants/stores/plants";
import { useWateringStore } from "@/features/watering/stores/watering";
import { useSnapSettingsStore } from "@/features/watering/stores/snapSettings";
import RecognitionService from "@/features/watering/services/RecognitionService";
import type { SnapCandidate } from "@/features/watering/components/SnapMatchSheet.vue";
import { UNDO_TOAST_MS } from "@/features/watering/utils/undo";
import { rerankCandidates, type RoundRow } from "@/features/watering/utils/waterRound";
import ImageService from "@/shared/services/ImageService";
import ToastService from "@/shared/services/general/ToastService";
import localizationService from "@/shared/services/general/LocalizationService";

interface LoggedSnap {
  plantId: number;
  name: string;
  recordId: number | null;
  imageId: number | null;
  fertilizerTypeId: number | null;
}

interface SnapTrigger {
  focusSnapButton?: () => void;
}

/** Logging one plant by photo: match, confirm, then add fertilizer or undo. */
export const useSnapFlow = (
  rowById: Readonly<Ref<ReadonlyMap<number, RoundRow>>>,
  trigger: Readonly<Ref<SnapTrigger | null>>,
) => {
  const sheet = ref({ open: false, state: "matching" as "matching" | "candidates" | "logged" });
  const pickerOpen = ref(false);
  const snapBusy = ref(false);
  const snapshotId = ref<string | null>(null);
  const rawTopId = ref<number | null>(null);
  const candidates = ref<RecognitionCandidate[]>([]);
  const threshold = ref(1);
  const logged = ref<LoggedSnap | null>(null);
  let matchToken = 0;

  const loggedImage = computed(() => rowById.value.get(logged.value?.plantId ?? -1)?.image ?? null);
  const sheetCandidates = computed<SnapCandidate[]>(() =>
    candidates.value.flatMap((candidate) => {
      const row = rowById.value.get(candidate.plantId);
      return row
        ? [{ plantId: row.plantId, name: row.name, image: row.image, tone: row.tone }]
        : [];
    }),
  );
  const confident = computed(() => {
    // The rerank only orders the list; confidence needs the server's own best match shown first.
    const first = sheetCandidates.value[0];
    if (!first || first.plantId !== rawTopId.value) return false;
    const raw = candidates.value.find((candidate) => candidate.plantId === first.plantId);
    return !!raw && raw.score >= threshold.value;
  });

  const focusSnapButton = () => {
    void nextTick(() => trigger.value?.focusSnapButton?.());
  };

  const closeSheet = () => {
    if (snapBusy.value) return;
    matchToken += 1;
    sheet.value.open = false;
    snapshotId.value = null;
    rawTopId.value = null;
    focusSnapButton();
  };

  const onPhoto = async (file: File) => {
    const token = ++matchToken;
    snapshotId.value = null;
    rawTopId.value = null;
    sheet.value = { open: true, state: "matching" };
    let match: MatchResult;
    try {
      match = await RecognitionService.match(file);
    } catch {
      if (token === matchToken) sheet.value.open = false;
      return;
    }
    if (token !== matchToken) return;
    const toneOf = (id: number) => rowById.value.get(id)?.tone;
    snapshotId.value = match.snapshotId;
    rawTopId.value = match.candidates[0]?.plantId ?? null;
    candidates.value = rerankCandidates(match.candidates, toneOf);
    threshold.value = match.threshold;
    sheet.value.state = "candidates";
  };

  const onUndo = async () => {
    const snap = logged.value;
    if (!snap || snapBusy.value) return;
    snapBusy.value = true;
    try {
      if (snap.recordId !== null) {
        await useWateringStore().deleteRecord(snap.plantId, snap.recordId);
        snap.recordId = null;
      }
      if (snap.imageId) {
        try {
          await ImageService.deleteImage(snap.imageId);
        } catch (error) {
          console.error("Removing the snapped photo failed:", error);
        }
      }
      try {
        await usePlantsStore().getPlant(snap.plantId, true);
      } catch (error) {
        console.error("Refreshing the plant after undo failed:", error);
      }
      logged.value = null;
      sheet.value.open = false;
      focusSnapButton();
    } catch (error) {
      console.error("Undoing the snapped watering failed:", error);
    } finally {
      snapBusy.value = false;
    }
  };

  const onPick = async (plantId: number) => {
    const id = snapshotId.value;
    if (!id || snapBusy.value) return;
    snapBusy.value = true;
    snapshotId.value = null;
    rawTopId.value = null;
    try {
      const result = await RecognitionService.confirm(id, {
        plantId,
        keepPhoto: useSnapSettingsStore().keepPhoto,
      });
      const name = rowById.value.get(plantId)?.name ?? "";
      logged.value = { plantId, name, fertilizerTypeId: null, ...result };
      try {
        await usePlantsStore().getPlant(plantId, true);
      } catch (error) {
        console.error("Refreshing the plant after a snap failed:", error);
      }
      if (sheet.value.open) {
        sheet.value.state = "logged";
      } else {
        ToastService.showToastWithAction(
          { key: "water.snap_logged", vars: { name } },
          localizationService.t("plantdetail.undo", undefined, "plantdetail.undo"),
          () => void onUndo(),
          UNDO_TOAST_MS,
        );
      }
    } catch {
      sheet.value.open = false;
    } finally {
      snapBusy.value = false;
    }
  };

  const onInvalidPhoto = (problem: "type" | "size") => {
    const key = problem === "type" ? "water.snap_bad_type" : "water.snap_too_large";
    ToastService.showError(localizationService.t(key, undefined, key));
  };

  const onPickerPick = (plantId: number) => {
    pickerOpen.value = false;
    return onPick(plantId);
  };

  const onFertilize = async (typeId: number) => {
    const snap = logged.value;
    if (!snap || snap.recordId === null || snapBusy.value) return;
    snapBusy.value = true;
    try {
      await useWateringStore().editRecord(snap.plantId, snap.recordId, {
        usedFertilizer: true,
        fertilizerTypeId: typeId,
      });
      snap.fertilizerTypeId = typeId;
    } catch (error) {
      console.error("Adding fertilizer to the snapped watering failed:", error);
    } finally {
      snapBusy.value = false;
    }
  };

  return {
    sheet,
    pickerOpen,
    snapBusy,
    rawTopId,
    logged,
    loggedImage,
    sheetCandidates,
    confident,
    closeSheet,
    onPhoto,
    onInvalidPhoto,
    onPick,
    onPickerPick,
    onFertilize,
    onUndo,
  };
};
