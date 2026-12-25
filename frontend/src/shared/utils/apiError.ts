export const abortError = (): DOMException =>
  new DOMException("The request was aborted.", "AbortError");

/**
 * Custom Error class for API-level failures.
 * Extends the native Error to include HTTP status codes, the V2 error type,
 * and optional per-field validation details.
 */
export class ApiError extends Error {
  /** V2 error type discriminator e.g. 'ValidationError', 'NotFoundError' */
  public readonly errorType?: string;
  /** Per-field validation errors from V2 ValidationError (400) responses */
  public readonly fields?: Record<string, string>;

  constructor(
    public status: number,
    public data: any,
    message?: string,
  ) {
    const errorObj = data?.error ?? null;
    const finalMessage = message || errorObj?.message || data?.message || "API error";

    super(finalMessage);
    this.name = "ApiError";
    this.errorType = errorObj?.type;
    this.fields = errorObj?.fields;

    if ((Error as any).captureStackTrace) {
      (Error as any).captureStackTrace(this, ApiError);
    }
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  toString(): string {
    return `${this.name} (${this.status}): ${this.message}`;
  }

  toJSON() {
    return {
      name: this.name,
      status: this.status,
      errorType: this.errorType,
      message: this.message,
      fields: this.fields,
      data: this.data,
      stack: this.stack,
    };
  }
}

/**
 * Processes the raw Fetch Response into a typed data object.
 * Supports both the V2 envelope { success, data } / { error: { type, message } }
 * and the legacy V1 shape { error: string, message: string }.
 */
export const handleResponse = async (response: Response, signal?: AbortSignal): Promise<any> => {
  // 204 No Content: no body, just signal success
  if (response.status === 204) return null;

  // Read the body exactly once to avoid consuming the stream twice
  let rawText: string;
  try {
    rawText = await response.text();
  } catch {
    if (signal?.aborted) throw signal.reason ?? abortError();
    rawText = "";
  }

  let responseData: any;
  try {
    responseData = JSON.parse(rawText);
  } catch {
    throw new ApiError(
      response.status,
      { message: rawText },
      rawText || "Failed to parse response.",
    );
  }

  // Success path: HTTP 2xx. Return .data if present, else the full body.
  // Guard against null / primitive JSON bodies before using the `in` operator.
  if (response.ok) {
    if (responseData && typeof responseData === "object" && !Array.isArray(responseData)) {
      return "data" in responseData ? responseData.data : responseData;
    }
    return responseData ?? null;
  }

  // Error path: extract the best human-readable message.
  // Handles V2 { error: { message } }, V1 { error: "string" }, and { message }.
  const errObj =
    responseData.error && typeof responseData.error === "object" ? responseData.error : null;
  const message =
    errObj?.message ||
    (typeof responseData.error === "string" ? responseData.error : undefined) ||
    responseData.message ||
    `Error: ${response.status}`;

  throw new ApiError(response.status, responseData, message);
};
