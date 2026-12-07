import { beforeEach, describe, expect, it } from "vitest";
import {
  clearClientErrorEvents,
  getRecentClientErrorEvents,
  MAX_CLIENT_TELEMETRY_EVENTS,
  recordClientErrorEvent,
  registerClientTelemetryReporter,
  sanitizeTelemetryMessage,
  sanitizeTelemetryRoute,
} from "./client-telemetry";

describe("client-telemetry", () => {
  beforeEach(() => {
    clearClientErrorEvents();
    registerClientTelemetryReporter(null);
  });

  it("caps the in-memory ring buffer strictly at 100 events by evicting the oldest entries", () => {
    for (let i = 1; i <= 125; i += 1) {
      recordClientErrorEvent({
        kind: "UNHANDLED_ERROR",
        route: `/admin/pos?step=${i}`,
        message: `Synthetic error #${i}`,
      });
    }

    const events = getRecentClientErrorEvents();
    expect(events).toHaveLength(MAX_CLIENT_TELEMETRY_EVENTS);
    expect(events[0]?.message).toBe("Synthetic error #26");
    expect(events[events.length - 1]?.message).toBe("Synthetic error #125");
    expect(events[0]?.route).toBe("/admin/pos");
  });

  it("redacts Bearer tokens, JWTs, query/body secrets, emails, stack traces, and route query params", () => {
    const sampleJwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudElkIjoidGVuYW50LTEifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

    const raw = `Auth failed for owner@duwun-star.local with Authorization: Bearer ${sampleJwt} and pin=123456&password=SuperSecret99&X-Amz-Signature=deadbeef\n    at CheckoutPage (/app/pos.tsx:100:12)`;
    const sanitized = sanitizeTelemetryMessage(raw);

    expect(sanitized).not.toContain("owner@duwun-star.local");
    expect(sanitized).not.toContain(sampleJwt);
    expect(sanitized).not.toContain("123456");
    expect(sanitized).not.toContain("SuperSecret99");
    expect(sanitized).not.toContain("deadbeef");
    expect(sanitized).not.toContain("CheckoutPage");
    expect(sanitized).toContain("[REDACTED_EMAIL]");
    expect(sanitized).toContain("Bearer [REDACTED_TOKEN]");
    expect(sanitized).toContain("pin=[REDACTED]");
    expect(sanitized).toContain("password=[REDACTED]");
    expect(sanitized).toContain("X-Amz-Signature=[REDACTED]");

    expect(sanitizeTelemetryRoute("/admin/expenses/new?token=secret&tab=1#frag")).toBe(
      "/admin/expenses/new",
    );
  });

  it("correlates x-request-id on API_FAILURE and RENDER_ERROR events, deduplicates per requestId, and isolates reporter errors", () => {
    const reportedIds: string[] = [];
    const unregister = registerClientTelemetryReporter((evt) => {
      if (evt.requestId) {
        reportedIds.push(evt.requestId);
      }
      if (evt.requestId === "req-throw-test") {
        throw new Error("sink unavailable");
      }
    });

    const first = recordClientErrorEvent({
      kind: "API_FAILURE",
      route: "/api/v1/sales",
      statusCode: 503,
      errorCode: "SERVICE_UNAVAILABLE",
      requestId: "req-corr-503",
      message: "Upstream gateway unavailable",
    });
    const duplicate = recordClientErrorEvent({
      kind: "API_FAILURE",
      route: "/api/v1/sales",
      statusCode: 503,
      errorCode: "SERVICE_UNAVAILABLE",
      requestId: "req-corr-503",
      message: "Upstream gateway unavailable",
    });

    expect(first?.requestId).toBe("req-corr-503");
    expect(duplicate).toBeNull();

    // Faulty external sink must never throw into application code
    expect(() =>
      recordClientErrorEvent({
        kind: "RENDER_ERROR",
        route: "/admin/reports",
        requestId: "req-throw-test",
        error: new Error("Boundary render failure"),
      }),
    ).not.toThrow();

    const events = getRecentClientErrorEvents();
    expect(events).toHaveLength(2);
    expect(reportedIds).toEqual(["req-corr-503", "req-throw-test"]);

    unregister();
  });
});
