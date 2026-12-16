import { describe, expect, it } from "vitest";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import {
  buildStructuredLogRecord,
  classifyError,
  formatStructuredLog,
  normalizeRouteTemplate,
  REDACTED_VALUE,
  redactSensitiveData,
  redactSensitiveString,
  SERVICE_NAME,
} from "./structured-logger.js";

describe("structured-logger", () => {
  it("redacts database URLs, Redis URLs, bearer tokens, JWTs, opaque refresh tokens, and inline secrets", () => {
    const raw = [
      "db=postgresql://retail_erp_app:SuperSecret123@ep-demo.aws.neon.tech/duwunstar?sslmode=require",
      "redis=rediss://default:RedisPass99@redis.example.com:6379",
      "auth=Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
      "refresh=pt_01930000-0000-7000-8000-000000000001_abcdef1234567890",
      "pin=123456 password=MyPassword! secret=top-secret-key",
    ].join(" ");

    const redacted = redactSensitiveString(raw);
    expect(redacted).not.toContain("SuperSecret123");
    expect(redacted).not.toContain("ep-demo.aws.neon.tech");
    expect(redacted).not.toContain("RedisPass99");
    expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiIs");
    expect(redacted).not.toContain("abcdef1234567890");
    expect(redacted).not.toContain("123456");
    expect(redacted).not.toContain("MyPassword!");
    expect(redacted).not.toContain("top-secret-key");
    expect(redacted).toContain("postgresql://[REDACTED]");
    expect(redacted).toContain("redis://[REDACTED]");
    expect(redacted).toContain("Bearer [REDACTED]");
    expect(redacted).toContain("[REDACTED_TOKEN]");
  });

  it("deeply redacts sensitive keys and handles circular objects without throwing", () => {
    const payload: Record<string, unknown> = {
      password: "Password123!",
      posPin: "849201",
      refreshToken: "rt_secret_value_12345",
      nested: {
        authorization: "Bearer secret-jwt-token-xyz",
        databaseUrl: "postgresql://u:p@localhost:5432/db",
        safeField: "ok-value",
      },
    };
    payload["self"] = payload;

    const sanitized = redactSensitiveData(payload) as Record<string, unknown>;
    expect(sanitized["password"]).toBe(REDACTED_VALUE);
    expect(sanitized["posPin"]).toBe(REDACTED_VALUE);
    expect(sanitized["refreshToken"]).toBe(REDACTED_VALUE);
    expect(sanitized["self"]).toBe("[CIRCULAR]");
    expect(sanitized["nested"]).toEqual({
      authorization: REDACTED_VALUE,
      databaseUrl: REDACTED_VALUE,
      safeField: "ok-value",
    });
  });

  it("normalizes matched Express route templates and masks raw UUIDs, numeric IDs, and query strings", () => {
    expect(
      normalizeRouteTemplate({
        baseUrl: "/api/v1/customers",
        route: { path: "/:id/invoices" },
        originalUrl: "/api/v1/customers/01930000-0000-7000-8000-000000000001/invoices?phone=0999",
      }),
    ).toBe("/api/v1/customers/:id/invoices");

    expect(
      normalizeRouteTemplate({
        originalUrl:
          "/api/v1/invoices/01930000-0000-7000-8000-000000000099/payments/12345?token=abc",
      }),
    ).toBe("/api/v1/invoices/:id/payments/:id");
  });

  it("classifies HTTP and DB errors deterministically", () => {
    expect(classifyError(200)).toBe("NONE");
    expect(classifyError(400, "VALIDATION_ERROR")).toBe("VALIDATION_ERROR");
    expect(classifyError(401)).toBe("AUTH_ERROR");
    expect(classifyError(403)).toBe("FORBIDDEN");
    expect(classifyError(404)).toBe("NOT_FOUND");
    expect(classifyError(409)).toBe("CONFLICT");
    expect(classifyError(429)).toBe("RATE_LIMIT");
    expect(classifyError(504, "DATABASE_OPERATION_TIMEOUT")).toBe("DATABASE_TIMEOUT");
    expect(classifyError(503, "DATABASE_UNAVAILABLE")).toBe("DATABASE_UNAVAILABLE");
    expect(classifyError(503, "SERVICE_UNAVAILABLE")).toBe("DEPENDENCY_UNAVAILABLE");
    expect(classifyError(500)).toBe("INTERNAL_ERROR");
  });

  it("correlates structured log entries from AsyncLocalStorage with consistent fields and redaction", () => {
    const serialized = requestCorrelationStorage.run(
      {
        requestId: "req-corr-99",
        tenantId: "01930000-0000-7000-8000-00000000000a",
        dbKey: "duwunstardev",
      },
      () =>
        formatStructuredLog({
          severity: "INFO",
          event: "HTTP_REQUEST",
          environment: "development",
          fields: {
            method: "POST",
            routeTemplate: "/api/v1/auth/login",
            statusCode: 200,
            durationMs: 14.5,
            password: "never-log-this-password",
          },
        }),
    );

    const parsed = JSON.parse(serialized) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      severity: "INFO",
      environment: "development",
      service: SERVICE_NAME,
      event: "HTTP_REQUEST",
      requestId: "req-corr-99",
      tenantId: "01930000-0000-7000-8000-00000000000a",
      dbKey: "duwunstardev",
      method: "POST",
      routeTemplate: "/api/v1/auth/login",
      statusCode: 200,
      durationMs: 14.5,
      password: REDACTED_VALUE,
    });
    expect(typeof parsed["timestamp"]).toBe("string");
    expect(serialized).not.toContain("never-log-this-password");

    const fallbackRecord = buildStructuredLogRecord({ severity: "WARN", event: "TEST" });
    expect(fallbackRecord["requestId"]).toBe("system");
  });
});
