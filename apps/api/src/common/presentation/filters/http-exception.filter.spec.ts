import {
  type ArgumentsHost,
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  MethodNotAllowedException,
  RequestTimeoutException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import { ConflictDomainError, ForbiddenDomainError } from "../../domain/domain-error.js";
import { MetricsRegistryService } from "../../infrastructure/observability/metrics-registry.service.js";
import { RateLimitExceededException } from "../guards/throttle.decorator.js";
import { validationExceptionFactory } from "../pipes/validation-exception.factory.js";
import { HttpExceptionFilter } from "./http-exception.filter.js";

function invokeFilter(
  exception: unknown,
  options: { readonly requestId?: string; readonly url?: string; readonly method?: string } = {},
): {
  readonly statusCode: number;
  readonly body: Record<string, unknown>;
} {
  const filter = new HttpExceptionFilter();
  // Silence expected error/warn logs during unit test assertions
  vi.spyOn(
    (filter as unknown as { logger: { error: () => void; warn: () => void } }).logger,
    "error",
  ).mockImplementation(() => undefined);
  vi.spyOn(
    (filter as unknown as { logger: { error: () => void; warn: () => void } }).logger,
    "warn",
  ).mockImplementation(() => undefined);

  let capturedStatus = 200;
  let capturedBody: Record<string, unknown> = {};

  const response = {
    status: (code: number) => {
      capturedStatus = code;
      return response;
    },
    json: (payload: Record<string, unknown>) => {
      capturedBody = payload;
      return response;
    },
  };

  const request = {
    requestId: options.requestId ?? "req-filter-test-1",
    originalUrl: options.url ?? "/api/v1/sales?branchId=123",
    url: options.url ?? "/api/v1/sales?branchId=123",
    method: options.method ?? "POST",
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  filter.catch(exception, host);

  return {
    statusCode: capturedStatus,
    body: capturedBody,
  };
}

function makePrismaKnownError(
  code: string,
  message: string,
  meta?: Record<string, unknown>,
): Error {
  const err = new Error(message) as Error & {
    code: string;
    meta?: Record<string, unknown>;
  };
  err.name = "PrismaClientKnownRequestError";
  err.code = code;
  if (meta) {
    err.meta = meta;
  }
  return err;
}

describe("HttpExceptionFilter", () => {
  it("formats DomainError instances with details and strips query strings from path", () => {
    const err = new ConflictDomainError("Duplicate invoice number.", "DUPLICATE_INVOICE", [
      { field: "invoiceNumber", message: "Already used" },
    ]);

    const { statusCode, body } = invokeFilter(err);
    expect(statusCode).toBe(409);
    expect(body).toMatchObject({
      statusCode: 409,
      code: "DUPLICATE_INVOICE",
      message: "Duplicate invoice number.",
      requestId: "req-filter-test-1",
      path: "/api/v1/sales",
      details: [{ field: "invoiceNumber", message: "Already used" }],
    });
  });

  it("formats RateLimitExceededException as 429 RATE_LIMIT_EXCEEDED", () => {
    const { statusCode, body } = invokeFilter(new RateLimitExceededException());
    expect(statusCode).toBe(429);
    expect(body).toMatchObject({
      statusCode: 429,
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests. Please try again later.",
      requestId: "req-filter-test-1",
    });
  });

  it("formats ValidationPipe 400 errors with structured field details", () => {
    const validationErr = validationExceptionFactory([
      {
        property: "unitPrice",
        constraints: {
          matches: "unitPrice must have at most 2 decimal places",
        },
        children: [],
      },
    ]);

    const { statusCode, body } = invokeFilter(validationErr);
    expect(statusCode).toBe(400);
    expect(body).toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Request validation failed.",
      requestId: "req-filter-test-1",
      details: [
        {
          field: "unitPrice",
          message: "unitPrice must have at most 2 decimal places",
          code: "matches",
        },
      ],
    });
  });

  it("translates Prisma P2002, P2003, P2025, P2028, and P2034 without leaking SQL constraint names", () => {
    const p2002 = invokeFilter(
      makePrismaKnownError(
        "P2002",
        "Unique constraint failed on the fields: (`tenant_id`,`sku`) index `products_tenant_id_sku_key`",
        { target: ["tenant_id", "sku"] },
      ),
    );
    expect(p2002.statusCode).toBe(409);
    expect(p2002.body).toMatchObject({
      statusCode: 409,
      code: "RESOURCE_ALREADY_EXISTS",
      message: "A record with the same unique value already exists.",
    });
    expect(JSON.stringify(p2002.body)).not.toContain("products_tenant_id_sku_key");
    expect(JSON.stringify(p2002.body)).not.toContain("tenant_id");

    const p2003 = invokeFilter(
      makePrismaKnownError(
        "P2003",
        "Foreign key constraint violated on `invoice_items_tenant_id_product_id_fkey`",
      ),
    );
    expect(p2003.statusCode).toBe(409);
    expect(p2003.body).toMatchObject({
      statusCode: 409,
      code: "RELATED_RESOURCE_CONFLICT",
      message: "This operation conflicts with a related record reference.",
    });
    expect(JSON.stringify(p2003.body)).not.toContain("fkey");

    const p2025 = invokeFilter(
      makePrismaKnownError("P2025", "An operation failed because records were not found."),
    );
    expect(p2025.statusCode).toBe(404);
    expect(p2025.body).toMatchObject({
      statusCode: 404,
      code: "RESOURCE_NOT_FOUND",
      message: "The requested record could not be found.",
    });

    const p2028 = invokeFilter(
      makePrismaKnownError("P2028", "Transaction API error: Transaction already closed: timeout"),
    );
    expect(p2028.statusCode).toBe(504);
    expect(p2028.body).toMatchObject({
      statusCode: 504,
      code: "DATABASE_OPERATION_TIMEOUT",
      message: "The operation timed out while waiting for the database. Please try again.",
    });

    const p2034 = invokeFilter(
      makePrismaKnownError("P2034", "Transaction failed due to a write conflict or a deadlock."),
    );
    expect(p2034.statusCode).toBe(409);
    expect(p2034.body).toMatchObject({
      statusCode: 409,
      code: "CONCURRENT_MODIFICATION_CONFLICT",
      message: "The resource is currently being modified by another request. Please try again.",
    });
  });

  it("translates PostgreSQL SQLSTATE 55P03 (lock timeout), 57014 (statement timeout), and 42501 (immutability trigger vs RLS)", () => {
    const lockTimeout = invokeFilter(
      makePrismaKnownError("P2010", "Raw query failed.", {
        driverAdapterError: {
          cause: {
            originalCode: "55P03",
            originalMessage: "canceling statement due to lock timeout",
          },
        },
      }),
    );
    expect(lockTimeout.statusCode).toBe(409);
    expect(lockTimeout.body.code).toBe("CONCURRENT_MODIFICATION_CONFLICT");

    const stmtTimeout = invokeFilter(
      Object.assign(new Error("canceling statement due to statement timeout"), {
        code: "57014",
      }),
    );
    expect(stmtTimeout.statusCode).toBe(504);
    expect(stmtTimeout.body.code).toBe("DATABASE_OPERATION_TIMEOUT");

    const immutableTriggerErr = Object.assign(
      new Error("Invalid `prisma.invoice.update()` invocation"),
      {
        name: "PrismaClientUnknownRequestError",
        cause: {
          originalCode: "42501",
          originalMessage: "Finalized invoices are immutable and cannot be modified.",
        },
      },
    );
    const immutableRes = invokeFilter(immutableTriggerErr);
    expect(immutableRes.statusCode).toBe(409);
    expect(immutableRes.body).toMatchObject({
      statusCode: 409,
      code: "IMMUTABLE_RECORD",
      message: "Finalized financial and ledger records cannot be modified or deleted.",
    });

    const rlsViolationErr = makePrismaKnownError("P2010", "Raw query failed.", {
      code: "42501",
      message: 'new row violates row-level security policy for table "invoices"',
    });
    const rlsRes = invokeFilter(rlsViolationErr);
    expect(rlsRes.statusCode).toBe(403);
    expect(rlsRes.body).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
      message: "Operation not permitted by data access policy.",
    });
    expect(JSON.stringify(rlsRes.body)).not.toContain("invoices");
  });

  it("translates PrismaClientInitializationError and PG connection/pool errors to 503 DATABASE_UNAVAILABLE", () => {
    const initErr = new Error("Can't reach database server at `ep-internal-db.aws.neon.tech:5432`");
    initErr.name = "PrismaClientInitializationError";

    const initRes = invokeFilter(initErr);
    expect(initRes.statusCode).toBe(503);
    expect(initRes.body).toMatchObject({
      statusCode: 503,
      code: "DATABASE_UNAVAILABLE",
      message: "Database service is temporarily unavailable. Please try again shortly.",
    });
    expect(JSON.stringify(initRes.body)).not.toContain("neon.tech");

    for (const pgConnCode of ["08006", "57P01", "53300", "ECONNREFUSED", "ETIMEDOUT"]) {
      const connRes = invokeFilter(
        Object.assign(new Error("db connect failed"), { code: pgConnCode }),
      );
      expect(connRes.statusCode).toBe(503);
      expect(connRes.body.code).toBe("DATABASE_UNAVAILABLE");
    }
  });

  it("handles Express 413 entity.too.large and 400 malformed JSON parser errors cleanly", () => {
    const payloadTooLarge = Object.assign(new Error("request entity too large"), {
      status: 413,
      statusCode: 413,
      type: "entity.too.large",
    });
    const res413 = invokeFilter(payloadTooLarge, { requestId: "req-413" });
    expect(res413.statusCode).toBe(413);
    expect(res413.body).toMatchObject({
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request payload exceeds the maximum allowed size.",
      requestId: "req-413",
    });

    const rawSyntaxErr = Object.assign(
      new SyntaxError("Unexpected token } in JSON at position 4"),
      {
        status: 400,
        body: "{ bad }",
        type: "entity.parse.failed",
      },
    );
    const res400Raw = invokeFilter(rawSyntaxErr, { requestId: "req-400-raw" });
    expect(res400Raw.statusCode).toBe(400);
    expect(res400Raw.body).toMatchObject({
      statusCode: 400,
      code: "INVALID_JSON_PAYLOAD",
      message: "Malformed JSON request body.",
      requestId: "req-400-raw",
    });

    const nestWrappedSyntaxErr = new BadRequestException(
      "Unexpected token } in JSON at position 4",
    );
    const res400Nest = invokeFilter(nestWrappedSyntaxErr, { requestId: "req-400-nest" });
    expect(res400Nest.statusCode).toBe(400);
    expect(res400Nest.body).toMatchObject({
      statusCode: 400,
      code: "INVALID_JSON_PAYLOAD",
      message: "Malformed JSON request body.",
      requestId: "req-400-nest",
    });
  });

  it("maps 405, 408, 415, 502, 503, and 504 status codes and strictly sanitizes all 5xx messages", () => {
    expect(invokeFilter(new MethodNotAllowedException()).body.code).toBe("METHOD_NOT_ALLOWED");
    expect(invokeFilter(new RequestTimeoutException()).body.code).toBe("REQUEST_TIMEOUT");
    expect(invokeFilter(new UnsupportedMediaTypeException()).body.code).toBe(
      "UNSUPPORTED_MEDIA_TYPE",
    );

    const internal500 = invokeFilter(
      new InternalServerErrorException(
        'Connection string postgresql://retail_erp_app:secret@10.0.0.12/duwunstar failed for dbKey="shop_vip"',
      ),
    );
    expect(internal500.statusCode).toBe(500);
    expect(internal500.body).toMatchObject({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred.",
    });
    expect(JSON.stringify(internal500.body)).not.toContain("shop_vip");
    expect(JSON.stringify(internal500.body)).not.toContain("postgresql://");

    const badGateway502 = invokeFilter(new BadGatewayException("Upstream host 10.12.0.9 reset"));
    expect(badGateway502.statusCode).toBe(502);
    expect(badGateway502.body).toMatchObject({
      statusCode: 502,
      code: "BAD_GATEWAY",
      message: "An unexpected internal error occurred.",
    });
    expect(JSON.stringify(badGateway502.body)).not.toContain("10.12.0.9");

    const leakAttempt503 = invokeFilter(
      new ServiceUnavailableException({
        code: "TENANT_DATABASE_UNAVAILABLE",
        message: 'Missing BUSINESS_DB_URL_SHOP_SECRET for dbKey="shop_secret"',
      }),
    );
    expect(leakAttempt503.statusCode).toBe(503);
    expect(leakAttempt503.body).toMatchObject({
      statusCode: 503,
      code: "TENANT_DATABASE_UNAVAILABLE",
      message: "Tenant business database is temporarily unavailable.",
    });
    expect(JSON.stringify(leakAttempt503.body)).not.toContain("shop_secret");
    expect(JSON.stringify(leakAttempt503.body)).not.toContain("BUSINESS_DB_URL");

    const gateway504 = invokeFilter(
      new GatewayTimeoutException("Internal worker timed out on shard-3"),
    );
    expect(gateway504.statusCode).toBe(504);
    expect(gateway504.body).toMatchObject({
      statusCode: 504,
      code: "GATEWAY_TIMEOUT",
      message: "The request timed out.",
    });
    expect(JSON.stringify(gateway504.body)).not.toContain("shard-3");

    const genericHttp500 = invokeFilter(
      new HttpException(
        { code: "CUSTOM_INTERNAL_FAILURE", message: "raw stack info" },
        HttpStatus.INTERNAL_SERVER_ERROR,
      ),
    );
    expect(genericHttp500.statusCode).toBe(500);
    expect(genericHttp500.body.message).toBe("An unexpected internal error occurred.");

    const domain403 = invokeFilter(new ForbiddenDomainError("Denied.", "BRANCH_ACCESS_DENIED"));
    expect(domain403.statusCode).toBe(403);
    expect(domain403.body.code).toBe("BRANCH_ACCESS_DENIED");
  });

  it("attributes DB timeout and conflict errors to the request tenant in MetricsRegistryService", () => {
    const metricsRegistry = new MetricsRegistryService();
    const filter = new HttpExceptionFilter(metricsRegistry);
    vi.spyOn(
      (filter as unknown as { logger: { error: () => void; warn: () => void } }).logger,
      "error",
    ).mockImplementation(() => undefined);
    vi.spyOn(
      (filter as unknown as { logger: { error: () => void; warn: () => void } }).logger,
      "warn",
    ).mockImplementation(() => undefined);

    const makeHost = (principal?: { readonly actorType: string; readonly tenantId?: string }) => {
      const response = {
        status: () => response,
        json: () => response,
      };
      const request = {
        requestId: "req-db-timeout-1",
        originalUrl: "/api/v1/sales/checkout",
        method: "POST",
        principal,
      };
      return {
        switchToHttp: () => ({
          getRequest: () => request,
          getResponse: () => response,
        }),
      } as unknown as ArgumentsHost;
    };

    filter.catch(
      makePrismaKnownError("P2028", "Transaction already closed: timeout"),
      makeHost({ actorType: "STAFF", tenantId: "tenant-timeout-a" }),
    );

    requestCorrelationStorage.run(
      { requestId: "req-db-conflict-2", tenantId: "tenant-conflict-b" },
      () => {
        filter.catch(
          makePrismaKnownError("P2034", "Transaction failed due to a write conflict"),
          makeHost(undefined),
        );
      },
    );

    const snap = metricsRegistry.getSnapshot();
    expect(snap.dbTimeoutsAndConflicts).toBe(2);
    expect(snap.topTenants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tenantId: "tenant-timeout-a",
          dbTimeoutsAndConflicts: 1,
        }),
        expect.objectContaining({
          tenantId: "tenant-conflict-b",
          dbTimeoutsAndConflicts: 1,
        }),
      ]),
    );
  });

  it("emits redacted structured JSON logs on 5xx errors and isolates throwing metrics registries", () => {
    const brokenMetrics = {
      recordDbTimeoutOrConflict: () => {
        throw new Error("Metrics registry crashed");
      },
      recordAuthFailure: () => {
        throw new Error("Metrics registry crashed");
      },
    } as unknown as MetricsRegistryService;
    const filter = new HttpExceptionFilter(brokenMetrics);
    const errorSpy = vi
      .spyOn((filter as unknown as { logger: { error: (msg: string) => void } }).logger, "error")
      .mockImplementation(() => undefined);

    let capturedStatus = 200;
    let capturedBody: Record<string, unknown> = {};
    const response = {
      status: (code: number) => {
        capturedStatus = code;
        return response;
      },
      json: (payload: Record<string, unknown>) => {
        capturedBody = payload;
        return response;
      },
    };
    const request = {
      requestId: "req-redaction-500",
      originalUrl: "/api/v1/customers/01930000-0000-7000-8000-000000000011?secret=abc",
      method: "POST",
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new InternalServerErrorException(
        "Failed postgresql://retail_erp_app:TopSecretPass@db.neon.tech/duwunstar Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature12345",
      ),
      host,
    );

    expect(capturedStatus).toBe(500);
    expect(capturedBody).toMatchObject({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      requestId: "req-redaction-500",
    });

    expect(errorSpy).toHaveBeenCalledOnce();
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? "");
    const parsed = JSON.parse(logged) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      severity: "ERROR",
      event: "HTTP_EXCEPTION_5XX",
      requestId: "req-redaction-500",
      routeTemplate: "/api/v1/customers/:id",
      errorClassification: "INTERNAL_ERROR",
    });
    expect(logged).not.toContain("TopSecretPass");
    expect(logged).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(logged).toContain("postgresql://[REDACTED]");
  });
});
