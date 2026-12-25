import { afterEach, beforeEach, vi } from "vitest";
import { cancelPendingPersistence } from "./helpers";

beforeEach(async () => {
  // Imported late so each test file's own mocks apply to the module.
  const { default: TokenUtils } = await import("@/shared/utils/tokenUtils");
  if (typeof TokenUtils.userIdSync === "function") {
    vi.spyOn(TokenUtils, "userIdSync").mockReturnValue(1);
  }
});

afterEach(() => {
  cancelPendingPersistence();
});
