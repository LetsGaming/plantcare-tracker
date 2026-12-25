import { onBeforeUnmount, ref } from "vue";
import { useWateringStore } from "@/features/watering/stores/watering";
import ToastService from "@/shared/services/general/ToastService";

const LAST_ROUND_MS = 5 * 60 * 1000;

export interface LoggedRound {
  ids: number[];
  plantIds: number[];
  count: number;
}

/** Undo for a logged round, from its toast or from the banner that stays for a few minutes. */
export const useRoundUndo = () => {
  const lastRound = ref<LoggedRound | null>(null);
  const undoing = ref(false);
  const undone = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const rememberRound = (round: LoggedRound) => {
    clearTimeout(timer);
    lastRound.value = round;
    timer = setTimeout(() => {
      lastRound.value = null;
    }, LAST_ROUND_MS);
  };

  const undoRound = async (ids: number[], plantIds: number[]) => {
    const roundKey = ids.join();
    if (undoing.value || undone.has(roundKey)) return;
    undoing.value = true;
    try {
      await useWateringStore().removeBatch(ids, plantIds);
      undone.add(roundKey);
      if (lastRound.value?.ids.join() === roundKey) {
        clearTimeout(timer);
        lastRound.value = null;
      }
      ToastService.showSuccess({ key: "plantdetail.undone" });
    } catch (error) {
      console.error("Undoing the watering round failed:", error);
    } finally {
      undoing.value = false;
    }
  };

  const undoLastRound = async () => {
    const round = lastRound.value;
    if (!round) return;
    await undoRound(round.ids, round.plantIds);
  };

  onBeforeUnmount(() => clearTimeout(timer));

  return { lastRound, undoing, rememberRound, undoRound, undoLastRound };
};
