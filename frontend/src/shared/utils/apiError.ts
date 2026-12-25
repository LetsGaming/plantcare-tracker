export const abortError = (): DOMException =>
  new DOMException("The request was aborted.", "AbortError");

interface ErrorBody {
  error?: { type?: string; message?: string; fields?: Record<string, string> } | string;
  message?: string;
}

export class ApiError extends Error {
  public readonly errorType?: string;
  public readonly fields?: Record<string, string>;

  constructor(
    public status: number,
    public data: unknown,
    message?: string,
  ) {
    const body = data as ErrorBody | null | undefined;
    const errorObj = typeof body?.error === "object" ? body.error : null;
    const finalMessage = message || errorObj?.message || body?.message || "API error";

    super(finalMessage);
    this.name = "ApiError";
    this.errorType = errorObj?.type;
    this.fields = errorObj?.fields;

    Error.captureStackTrace?.(this, ApiError);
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

export const handleResponse = async (
  response: Response,
  signal?: AbortSignal,
): Promise<unknown> => {
  if (response.status === 204) return null;

  let rawText: string;
  try {
    rawText = await response.text();
  } catch {
    if (signal?.aborted) throw signal.reason ?? abortError();
    rawText = "";
  }

  let responseData: unknown;
  try {
    responseData = JSON.parse(rawText);
  } catch {
    throw new ApiError(
      response.status,
      { message: rawText },
      rawText || "Failed to parse response.",
    );
  }

  if (response.ok) {
    if (responseData && typeof responseData === "object" && !Array.isArray(responseData)) {
      return "data" in responseData ? responseData.data : responseData;
    }
    return responseData ?? null;
  }

  const body = responseData as ErrorBody;
  const errObj = body.error && typeof body.error === "object" ? body.error : null;
  const message =
    errObj?.message ||
    (typeof body.error === "string" ? body.error : undefined) ||
    body.message ||
    `Error: ${response.status}`;

  throw new ApiError(response.status, responseData, message);
};
