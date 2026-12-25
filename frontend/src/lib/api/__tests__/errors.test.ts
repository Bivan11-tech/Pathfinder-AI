import { describe, expect, it } from "vitest";
import {
  getFieldErrorsFromApiError,
  normalizeApiError,
  parseRetryAfter,
} from "../errors";

describe("normalizeApiError", () => {
  it("normalizes standard FastAPI HTTPException envelope", () => {
    const err = normalizeApiError(
      403,
      {
        error: {
          code: "http_403",
          message: "Admin privileges required.",
          request_id: "req123",
        },
        detail: "Admin privileges required.",
      },
      new Headers(),
    );
    expect(err.status).toBe(403);
    expect(err.code).toBe("http_403");
    expect(err.message).toBe("Admin privileges required.");
    expect(err.requestId).toBe("req123");
  });

  it("normalizes 422 validation errors and extracts field map", () => {
    const err = normalizeApiError(422, {
      error: {
        code: "validation_error",
        message: "Request validation failed.",
        details: [
          { loc: ["body", "cgpa"], msg: "Input should be less than or equal to 10" },
        ],
      },
    });
    expect(err.status).toBe(422);
    expect(err.message).toBe("cgpa: Input should be less than or equal to 10");
    expect(getFieldErrorsFromApiError(err)).toEqual({
      cgpa: "Input should be less than or equal to 10",
    });
  });

  it("normalizes slowapi 429 plain string error and Retry-After fallback", () => {
    const withoutHeader = normalizeApiError(
      429,
      { error: "Rate limit exceeded: 10 per 1 minute" },
      new Headers(),
    );
    expect(withoutHeader.status).toBe(429);
    expect(withoutHeader.code).toBe("rate_limit_exceeded");
    expect(withoutHeader.message).toBe("Rate limit exceeded: 10 per 1 minute");
    expect(withoutHeader.retryAfterSeconds).toBe(30);

    const withHeader = normalizeApiError(
      429,
      { error: "Rate limit exceeded: 10 per 1 minute" },
      new Headers({ "Retry-After": "45" }),
    );
    expect(withHeader.retryAfterSeconds).toBe(45);
  });

  it("parses Retry-After integer seconds and ignores invalid values", () => {
    expect(parseRetryAfter("12")).toBe(12);
    expect(parseRetryAfter("not-a-date")).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
  });
});
