import localizationService from "@/shared/services/general/LocalizationService";

/** A failed token refresh. `rejected` is true only when the server answered 401. */
export class RefreshError extends Error {
  constructor(
    message: string,
    public readonly rejected: boolean = false,
  ) {
    super(message);
    this.name = "RefreshError";
  }
}

/** A request that hit its time limit; the server may still have applied it. */
export class RequestTimeoutError extends TypeError {
  constructor() {
    super(
      localizationService.t(
        "toast2.network",
        undefined,
        "No connection. Check your network and try again.",
      ),
    );
    this.name = "RequestTimeoutError";
  }
}

export const isTimeout = (error: unknown): error is RequestTimeoutError =>
  error instanceof RequestTimeoutError;
