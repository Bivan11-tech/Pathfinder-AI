import type { ApiErrorDetail } from "@/types/api";

export interface NormalizedApiErrorOptions {
  status: number;
  code: string;
  message: string;
  requestId?: string | null;
  details?: ApiErrorDetail[] | unknown;
  retryAfterSeconds?: number | null;
  isNetworkError?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly details: ApiErrorDetail[] | unknown;
  readonly retryAfterSeconds: number | null;
  readonly isNetworkError: boolean;

  constructor(options: NormalizedApiErrorOptions) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId ?? null;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Parse Retry-After header (delta-seconds or HTTP-date).
 * Returns null if header is missing or unparseable.
 */
export function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    const diffSeconds = Math.ceil((timestamp - Date.now()) / 1000);
    return diffSeconds > 0 ? diffSeconds : 0;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function extractValidationMessage(details: unknown): string | null {
  if (!Array.isArray(details) || details.length === 0) return null;
  const first = details[0];
  if (!isRecord(first)) return null;
  const msg = typeof first.msg === "string" ? first.msg : null;
  const loc = Array.isArray(first.loc)
    ? first.loc.filter((part) => part !== "body").join(".")
    : "";
  if (msg && loc) return `${loc}: ${msg}`;
  return msg;
}

/**
 * Normalizes all three PathfinderAI backend error envelopes:
 * 1. HTTPException: { error: { code, message, request_id }, detail }
 * 2. RequestValidationError (422): { error: { code, message, details, request_id }, detail: [...] }
 * 3. slowapi RateLimitExceeded (429): { error: "Rate limit exceeded: ..." }
 */
export function normalizeApiError(
  status: number,
  body: unknown,
  headers?: Pick<Headers, "get">,
): ApiError {
  const retryAfterHeader = headers?.get("Retry-After") ?? null;
  const parsedRetryAfter = parseRetryAfter(retryAfterHeader);
  const headerRequestId = headers?.get("X-Request-ID") ?? null;

  let code = `http_${status}`;
  let message = getDefaultMessageForStatus(status);
  let requestId: string | null = headerRequestId;
  let details: unknown;

  if (isRecord(body)) {
    const errField = body.error;
    if (typeof errField === "string" && errField.trim()) {
      // slowapi 429 format: { error: "Rate limit exceeded: ..." }
      code = status === 429 ? "rate_limit_exceeded" : code;
      message = errField.trim();
    } else if (isRecord(errField)) {
      if (typeof errField.code === "string" && errField.code) {
        code = errField.code;
      }
      if (typeof errField.request_id === "string" && errField.request_id) {
        requestId = errField.request_id;
      }
      if (errField.details !== undefined) {
        details = errField.details;
      }
      if (typeof errField.message === "string" && errField.message.trim()) {
        message = errField.message.trim();
      }
      const fieldMsg = extractValidationMessage(details);
      if (status === 422 && fieldMsg) {
        message = fieldMsg;
      }
    } else if (typeof body.detail === "string" && body.detail.trim()) {
      message = body.detail.trim();
    } else if (Array.isArray(body.detail)) {
      details = body.detail;
      const fieldMsg = extractValidationMessage(body.detail);
      if (fieldMsg) message = fieldMsg;
    }
  } else if (typeof body === "string" && body.trim() && body.length < 300) {
    message = body.trim();
  }

  return new ApiError({
    status,
    code,
    message,
    requestId,
    details,
    retryAfterSeconds:
      status === 429 ? (parsedRetryAfter ?? 30) : parsedRetryAfter,
  });
}

function getDefaultMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return "The request could not be processed. Please review your input.";
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 409:
      return "This action conflicts with existing data.";
    case 422:
      return "Please check the highlighted fields and try again.";
    case 429:
      return "Too many requests. Please wait a moment before trying again.";
    case 503:
      return "The service is temporarily unavailable. Please try again shortly.";
    default:
      return status >= 500
        ? "An unexpected server error occurred. Please try again."
        : "Request failed. Please try again.";
  }
}

export function getFieldErrorsFromApiError(
  error: unknown,
): Record<string, string> {
  if (!isApiError(error) || !Array.isArray(error.details)) return {};
  const result: Record<string, string> = {};
  for (const item of error.details) {
    if (!isRecord(item)) continue;
    const loc = Array.isArray(item.loc)
      ? item.loc.filter((part) => part !== "body" && part !== "query").join(".")
      : "";
    const msg = typeof item.msg === "string" ? item.msg : "";
    if (loc && msg && !(loc in result)) {
      result[loc] = msg;
    }
  }
  return result;
}
