export type LoadPhase = "loading" | "ready" | "error" | "not-found";

export function phaseFromError(error: unknown): LoadPhase {
  const status = (error as { status?: number } | null)?.status;
  return status === 404 ? "not-found" : "error";
}
