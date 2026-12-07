import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { shouldRetryQuery } from "./query-provider";

describe("shouldRetryQuery", () => {
  it("never retries any 4xx status code (400, 401, 403, 404, 409, 413, 422, 423, 429)", () => {
    const clientStatuses = [400, 401, 403, 404, 409, 413, 422, 423, 429] as const;

    for (const statusCode of clientStatuses) {
      const apiErr = new ApiClientError({
        message: `HTTP ${statusCode}`,
        statusCode,
        code: "HTTP_ERROR",
      });
      expect(shouldRetryQuery(0, apiErr), `Expected false for status ${statusCode}`).toBe(false);
      expect(shouldRetryQuery(0, { statusCode, message: "Rejected" })).toBe(false);
    }
  });

  it("never retries 500 INTERNAL_SERVER_ERROR or explicit AbortError cancellations", () => {
    const internalErr = new ApiClientError({
      message: "Internal error",
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(shouldRetryQuery(0, internalErr)).toBe(false);

    const abortErr = new DOMException("The user aborted a request.", "AbortError");
    expect(shouldRetryQuery(0, abortErr)).toBe(false);
  });

  it("retries at most once on transient 502/503/504 gateway errors, network failures, and timeouts", () => {
    for (const statusCode of [502, 503, 504] as const) {
      const transientHttp = new ApiClientError({
        message: "Gateway unavailable",
        statusCode,
        code: "SERVICE_UNAVAILABLE",
      });
      expect(shouldRetryQuery(0, transientHttp)).toBe(true);
      expect(shouldRetryQuery(1, transientHttp)).toBe(false);
      expect(shouldRetryQuery(2, transientHttp)).toBe(false);
    }

    const networkErr = new TypeError("Failed to fetch");
    expect(shouldRetryQuery(0, networkErr)).toBe(true);
    expect(shouldRetryQuery(1, networkErr)).toBe(false);

    const timeoutErr = new DOMException("Request timed out after 25000ms", "TimeoutError");
    expect(shouldRetryQuery(0, timeoutErr)).toBe(true);
    expect(shouldRetryQuery(1, timeoutErr)).toBe(false);
  });
});
