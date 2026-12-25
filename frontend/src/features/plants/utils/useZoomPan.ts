import { ref, watch } from "vue";
import {
  PAN_LIMIT_PER_LEVEL,
  PAN_STEP,
  ZOOM_MIN,
  clampZoom,
  stepZoom,
} from "@/features/plants/utils/zoom";

export const useZoomPan = (imageUrl: () => string) => {
  const zoomScale = ref(1);
  const offsetX = ref(0);
  const offsetY = ref(0);
  const lastX = ref(0);
  const lastY = ref(0);
  const isDragging = ref(false);
  let startDistance = 0;
  let startOffsetX = 0;
  let startOffsetY = 0;

  const getDistance = (touches: TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      startDistance = getDistance(event.touches);
      startOffsetX = offsetX.value;
      startOffsetY = offsetY.value;
    }
  };

  const onTouchEnd = () => {
    startDistance = 0;
    isDragging.value = false;
  };

  const resetZoom = () => {
    zoomScale.value = ZOOM_MIN;
    offsetX.value = 0;
    offsetY.value = 0;
  };

  const panLimit = () => (zoomScale.value - ZOOM_MIN) * PAN_LIMIT_PER_LEVEL;
  const clampOffset = (value: number) => Math.min(Math.max(value, -panLimit()), panLimit());

  const applyZoom = (next: number) => {
    if (next === zoomScale.value) return;
    if (next <= ZOOM_MIN) {
      resetZoom();
      return;
    }
    zoomScale.value = next;
    offsetX.value = clampOffset(offsetX.value);
    offsetY.value = clampOffset(offsetY.value);
  };

  const zoomIn = () => applyZoom(stepZoom(zoomScale.value, 1));
  const zoomOut = () => applyZoom(stepZoom(zoomScale.value, -1));

  const panOffsets: Record<string, [number, number]> = {
    ArrowLeft: [PAN_STEP, 0],
    ArrowRight: [-PAN_STEP, 0],
    ArrowUp: [0, PAN_STEP],
    ArrowDown: [0, -PAN_STEP],
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomIn();
    } else if (event.key === "-") {
      event.preventDefault();
      zoomOut();
    } else if (event.key === "0") {
      event.preventDefault();
      resetZoom();
    } else if (event.key in panOffsets && zoomScale.value > ZOOM_MIN) {
      event.preventDefault();
      const [dx, dy] = panOffsets[event.key];
      offsetX.value = clampOffset(offsetX.value + dx);
      offsetY.value = clampOffset(offsetY.value + dy);
    }
  };

  watch(imageUrl, resetZoom);

  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length === 2) {
      event.preventDefault();
      const newDistance = getDistance(event.touches);
      if (startDistance > 0) {
        const scaleChange = newDistance / startDistance;
        zoomScale.value = clampZoom(zoomScale.value * scaleChange);

        const centerX =
          (event.touches[0].clientX + event.touches[1].clientX) / 2 - window.innerWidth / 2;
        const centerY =
          (event.touches[0].clientY + event.touches[1].clientY) / 2 - window.innerHeight / 2;

        offsetX.value = startOffsetX + centerX * (zoomScale.value - 1);
        offsetY.value = startOffsetY + centerY * (zoomScale.value - 1);
        offsetX.value = clampOffset(offsetX.value);
        offsetY.value = clampOffset(offsetY.value);
        startDistance = newDistance;
        startOffsetX = offsetX.value;
        startOffsetY = offsetY.value;
      }
    }

    if (zoomScale.value === 1) {
      offsetX.value = 0;
      offsetY.value = 0;
    }
  };

  const onWheelZoom = (event: WheelEvent) => {
    event.preventDefault();

    const zoomFactor = 1.2;
    const newScale = event.deltaY < 0 ? zoomScale.value * zoomFactor : zoomScale.value / zoomFactor;
    const limitedScale = clampZoom(newScale);

    const target = event.currentTarget as HTMLElement;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;

    if (limitedScale > 1) {
      offsetX.value -= (mouseX - rect.width / 2) * (limitedScale - zoomScale.value);
      offsetY.value -= (mouseY - rect.height / 2) * (limitedScale - zoomScale.value);
    } else {
      offsetX.value = 0;
      offsetY.value = 0;
    }

    zoomScale.value = limitedScale;
    offsetX.value = clampOffset(offsetX.value);
    offsetY.value = clampOffset(offsetY.value);
  };

  const onMouseDown = (event: MouseEvent) => {
    if (zoomScale.value > 1) {
      isDragging.value = true;
      lastX.value = event.clientX;
      lastY.value = event.clientY;
    }
  };

  const onMouseMove = (event: MouseEvent) => {
    if (isDragging.value && zoomScale.value > 1) {
      offsetX.value += event.clientX - lastX.value;
      offsetY.value += event.clientY - lastY.value;
      offsetX.value = clampOffset(offsetX.value);
      offsetY.value = clampOffset(offsetY.value);
      lastX.value = event.clientX;
      lastY.value = event.clientY;
    }
  };

  const onMouseUp = () => {
    isDragging.value = false;
  };

  return {
    zoomScale,
    offsetX,
    offsetY,
    onWheelZoom,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onKeyDown,
    zoomIn,
    zoomOut,
    resetZoom,
    onMouseDown,
    onMouseMove,
    onMouseUp,
  };
};
