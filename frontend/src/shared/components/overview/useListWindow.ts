import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import type { InfiniteScrollCustomEvent } from "@ionic/vue";
import { WINDOW_STEP } from "@/shared/components/overview/overviewList";

interface InfiniteTarget {
  complete: () => unknown;
}

interface ListWindowProps {
  readonly items: readonly unknown[];
  readonly listKey: string | number;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
}

/** How many cards are mounted, grown by infinite scroll, then by asking the parent for more. */
export const useListWindow = (props: ListWindowProps, loadMore: () => void) => {
  const windowSize = ref(WINDOW_STEP);
  let pendingInfinite: InfiniteTarget | null = null;

  const completeInfinite = () => {
    const target = pendingInfinite;
    pendingInfinite = null;
    target?.complete();
  };

  const requestMore = (target: InfiniteTarget) => {
    completeInfinite();
    pendingInfinite = target;
    if (!props.loadingMore) loadMore();
    // A parent that does not report `loadingMore` would leave the spinner pending forever.
    void nextTick(() => {
      if (!props.loadingMore) completeInfinite();
    });
  };

  const onInfinite = (event: InfiniteScrollCustomEvent, available: number) => {
    const target = event.target;
    if (windowSize.value < available) windowSize.value += WINDOW_STEP;
    if (windowSize.value >= available && props.hasMore) {
      requestMore(target);
      return;
    }
    target.complete();
  };

  const resetWindow = () => {
    windowSize.value = WINDOW_STEP;
  };

  watch(
    () => props.items,
    (newItems) => {
      if (windowSize.value > WINDOW_STEP && newItems.length < windowSize.value) {
        windowSize.value = Math.max(
          WINDOW_STEP,
          Math.ceil(newItems.length / WINDOW_STEP) * WINDOW_STEP,
        );
      }
      completeInfinite();
    },
  );
  watch(
    () => props.listKey,
    () => {
      resetWindow();
      completeInfinite();
    },
  );
  watch(() => props.hasMore, completeInfinite);
  watch(
    () => props.loadingMore,
    (loading) => {
      if (!loading) completeInfinite();
    },
  );
  onBeforeUnmount(() => {
    pendingInfinite = null;
  });

  return { windowSize, resetWindow, onInfinite };
};
