import { describe, expect, it, vi } from "vitest";
import { reloadOnExternalHashChange } from "@/shared/utils/externalNavigation";

describe("reloadOnExternalHashChange", () => {
  it("reloads when a popstate carries no router state", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadOnExternalHashChange(target as unknown as Window, reload);
    target.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("leaves router navigations alone", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadOnExternalHashChange(target as unknown as Window, reload);
    target.dispatchEvent(new PopStateEvent("popstate", { state: { position: 3 } }));
    expect(reload).not.toHaveBeenCalled();
  });
});
