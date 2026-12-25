import { toastController, ToastButton } from "@ionic/vue";
import localizationService from "@/shared/services/general/LocalizationService";

type ToastPosition = "top" | "middle" | "bottom";

type ToastColor =
  | "primary"
  | "secondary"
  | "tertiary"
  | "success"
  | "warning"
  | "danger"
  | "light"
  | "medium"
  | "dark";

interface LocalizedMessage {
  key: string;
  vars?: Record<string, string | number>;
  fallback?: string;
}

interface ToastOptions {
  message: string | LocalizedMessage;
  duration?: number;
  position?: ToastPosition;
  positionAnchor?: string;
  color?: ToastColor;
  showCloseButton?: boolean;
  closeButtonText?: string;
  actionText?: string;
  actionHandler?: () => void;
}

export interface ToastAction {
  text: string;
  handler: () => void;
}

const MIN_DURATION_MS = 3000;
const MAX_DURATION_MS = 9000;
const BASE_DURATION_MS = 2000;
const MS_PER_CHARACTER = 55;
const ERROR_EXTRA_MS = 1500;

type ResolvedToast = ToastOptions & { text: string };

/** Reading time for a message: short ones stay short, long ones stay long enough to read. */
export const toastDurationFor = (text: string, isError = false): number => {
  const raw = BASE_DURATION_MS + text.length * MS_PER_CHARACTER + (isError ? ERROR_EXTRA_MS : 0);
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, raw));
};

const dedupeKey = (toast: ResolvedToast): string => `${toast.color ?? "dark"}|${toast.text}`;

class ToastService {
  private static toastQueue: ResolvedToast[] = [];
  private static activeKey: string | null = null;
  private static isDisplayingToast: boolean = false;

  private static async showNextToast(): Promise<void> {
    if (this.toastQueue.length === 0 || this.isDisplayingToast) {
      return;
    }

    this.isDisplayingToast = true;

    const options = this.toastQueue.shift()!;
    this.activeKey = dedupeKey(options);
    const {
      text: finalMessage,
      duration = toastDurationFor(options.text, options.color === "danger"),
      position = "bottom",
      positionAnchor = "nav-tab-bar",
      color = "dark",
      showCloseButton,
      closeButtonText,
      actionText,
      actionHandler,
    } = options;

    const buttons: ToastButton[] = [];
    if (actionText) buttons.push({ text: actionText, handler: actionHandler });
    if (showCloseButton) {
      buttons.push({
        text: closeButtonText || localizationService.t("toast.dismiss", undefined, "Dismiss"),
        role: "cancel",
      });
    }

    try {
      const toast = await toastController.create({
        message: finalMessage,
        duration,
        position,
        positionAnchor: positionAnchor || undefined,
        color,
        buttons: buttons.length > 0 ? buttons : undefined,
        cssClass: "toast-custom-class",
      });

      await toast.present();

      toast.onDidDismiss().then(() => {
        this.isDisplayingToast = false;
        this.activeKey = null;
        this.showNextToast();
      });
    } catch (error) {
      console.error("[ToastService] Failed to present toast:", error);
      this.isDisplayingToast = false;
      this.activeKey = null;
      this.showNextToast();
    }
  }

  static addToast(options: ToastOptions): void {
    const text =
      typeof options.message === "string"
        ? options.message
        : localizationService.t(
            options.message.key,
            options.message.vars,
            options.message.fallback,
          );
    const resolved: ResolvedToast = { ...options, text };
    const key = dedupeKey(resolved);
    if (key === this.activeKey || this.toastQueue.some((queued) => dedupeKey(queued) === key)) {
      return;
    }
    this.toastQueue.push(resolved);
    this.showNextToast();
  }

  static showSuccess(
    message: string | LocalizedMessage,
    duration?: number,
    position?: ToastPosition,
    positionAnchor?: string,
  ): void {
    this.addToast({
      message,
      duration,
      position,
      positionAnchor,
      color: "success",
    });
  }

  static showError(
    message: string | LocalizedMessage,
    duration?: number,
    position?: ToastPosition,
    positionAnchor?: string,
    action?: ToastAction,
  ): void {
    this.addToast({
      message,
      duration,
      position,
      positionAnchor,
      color: "danger",
      showCloseButton: true,
      actionText: action?.text,
      actionHandler: action?.handler,
    });
  }

  static showWarning(
    message: string | LocalizedMessage,
    duration?: number,
    position?: ToastPosition,
    positionAnchor?: string,
  ): void {
    this.addToast({
      message,
      duration,
      position,
      positionAnchor,
      color: "warning",
    });
  }

  static showToastWithAction(
    message: string | LocalizedMessage,
    actionText: string = localizationService.t("toast.retry", undefined, "Retry"),
    actionHandler: () => void,
    duration: number = 4000,
    position: ToastPosition = "bottom",
    positionAnchor?: string,
    color: ToastColor = "dark",
  ): void {
    this.addToast({
      message,
      actionText,
      actionHandler,
      duration,
      position,
      positionAnchor,
      color,
    });
  }

  static showDismissableToast(
    message: string | LocalizedMessage,
    position: ToastPosition = "bottom",
    positionAnchor?: string,
    color: ToastColor = "medium",
    dismissButtonText?: string,
  ): void {
    this.addToast({
      message,
      position,
      positionAnchor,
      color,
      showCloseButton: true,
      closeButtonText:
        dismissButtonText || localizationService.t("toast.dismiss", undefined, "Dismiss"),
    });
  }

  static async dismissAllToasts(): Promise<void> {
    this.toastQueue = [];
    this.activeKey = null;
    await toastController.dismiss();
    this.isDisplayingToast = false;
  }
}

export default ToastService;
