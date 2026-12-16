import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from "@nestjs/common";
import type { ApiErrorDetail, ApiErrorEnvelope } from "@retail-erp/shared-utils";
import type { Response } from "express";
import {
  requestCorrelationStorage,
  setRequestCorrelationErrorCode,
} from "../../application/request-context.store.js";
import { DomainError } from "../../domain/domain-error.js";
import { translateDatabaseError } from "../../infrastructure/database/prisma-error-translator.js";
import type { MetricsRegistryService } from "../../infrastructure/observability/metrics-registry.service.js";
import {
  classifyError,
  formatStructuredLog,
  normalizeRouteTemplate,
  redactSensitiveString,
} from "../../infrastructure/observability/structured-logger.js";
import { RateLimitExceededException } from "../guards/throttle.decorator.js";
import type { RequestWithContext } from "../http-request.types.js";

const STATUS_CODE_MAP: Readonly<Record<number, string>> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  408: "REQUEST_TIMEOUT",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "UNPROCESSABLE_ENTITY",
  423: "ACCOUNT_LOCKED",
  429: "RATE_LIMIT_EXCEEDED",
  500: "INTERNAL_SERVER_ERROR",
  502: "BAD_GATEWAY",
  503: "SERVICE_UNAVAILABLE",
  504: "GATEWAY_TIMEOUT",
};

const SAFE_5XX_CODE_MESSAGES: Readonly<Record<string, string>> = {
  SERVICE_UNAVAILABLE: "Service is temporarily unavailable.",
  DATABASE_UNAVAILABLE: "Database service is temporarily unavailable. Please try again shortly.",
  DATABASE_OPERATION_TIMEOUT:
    "The operation timed out while waiting for the database. Please try again.",
  TENANT_DATABASE_UNAVAILABLE: "Tenant business database is temporarily unavailable.",
};

interface StructuredHttpErrorBody {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly details?: unknown;
}

function isErrorDetail(value: unknown): value is ApiErrorDetail {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate["message"] === "string";
}

function resolveSafe5xxMessage(statusCode: number, code: string): string {
  const mapped = SAFE_5XX_CODE_MESSAGES[code];
  if (mapped) {
    return mapped;
  }
  if (statusCode === 503) {
    return "Service is temporarily unavailable.";
  }
  if (statusCode === 504) {
    return "The request timed out.";
  }
  return "An unexpected internal error occurred.";
}

function extractExpressParserError(
  exception: unknown,
): { readonly statusCode: number; readonly code: string; readonly message: string } | null {
  if (typeof exception !== "object" || exception === null) {
    return null;
  }
  const candidate = exception as Record<string, unknown>;
  const rawStatus =
    typeof candidate["statusCode"] === "number"
      ? candidate["statusCode"]
      : typeof candidate["status"] === "number"
        ? candidate["status"]
        : undefined;
  const errorType = typeof candidate["type"] === "string" ? candidate["type"] : "";

  if (rawStatus === 413 || errorType === "entity.too.large") {
    return {
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request payload exceeds the maximum allowed size.",
    };
  }

  if (
    errorType === "entity.parse.failed" ||
    (exception instanceof SyntaxError && ("body" in candidate || rawStatus === 400))
  ) {
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      code: "INVALID_JSON_PAYLOAD",
      message: "Malformed JSON request body.",
    };
  }

  if (rawStatus !== undefined && rawStatus >= 400 && rawStatus < 500) {
    return {
      statusCode: rawStatus,
      code: STATUS_CODE_MAP[rawStatus] ?? "HTTP_ERROR",
      message:
        rawStatus === 415
          ? "Unsupported media type."
          : rawStatus === 405
            ? "Method not allowed."
            : "Bad request.",
    };
  }

  return null;
}

const DB_TIMEOUT_OR_CONFLICT_CODES = new Set([
  "DATABASE_OPERATION_TIMEOUT",
  "CONCURRENT_MODIFICATION_CONFLICT",
  "DATABASE_UNAVAILABLE",
]);

const TENANT_ROUTING_FAILURE_CODES = new Set([
  "TENANT_SUSPENDED",
  "TENANT_ARCHIVED",
  "TENANT_INACTIVE",
  "TENANT_DATABASE_UNAVAILABLE",
  "INVALID_TENANT_DB_KEY",
]);

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(@Optional() private readonly metricsRegistry?: MetricsRegistryService) {}

  private recordErrorMetrics(statusCode: number, code: string, tenantId?: string): void {
    try {
      setRequestCorrelationErrorCode(code);
      if (!this.metricsRegistry) {
        return;
      }
      if (statusCode === HttpStatus.UNAUTHORIZED) {
        this.metricsRegistry.recordAuthFailure();
      }
      if (statusCode === HttpStatus.LOCKED || code === "ACCOUNT_LOCKED") {
        this.metricsRegistry.recordAccountLockout();
      }
      if (DB_TIMEOUT_OR_CONFLICT_CODES.has(code)) {
        this.metricsRegistry.recordDbTimeoutOrConflict(tenantId);
      }
      if (TENANT_ROUTING_FAILURE_CODES.has(code)) {
        this.metricsRegistry.recordTenantRoutingFailure();
      }
    } catch {
      // Never allow monitoring errors to disrupt HTTP error handling.
    }
  }

  private emitStructuredErrorLog(input: {
    readonly severity: "WARN" | "ERROR";
    readonly event: string;
    readonly request: RequestWithContext;
    readonly requestId: string;
    readonly tenantId?: string;
    readonly statusCode: number;
    readonly code: string;
    readonly message: string;
    readonly internalReason?: string;
  }): void {
    try {
      const entry = formatStructuredLog({
        severity: input.severity,
        event: input.event,
        requestId: input.requestId,
        tenantId: input.tenantId ?? null,
        fields: {
          method: input.request.method,
          routeTemplate: normalizeRouteTemplate(input.request),
          statusCode: input.statusCode,
          errorCode: input.code,
          errorClassification: classifyError(input.statusCode, input.code),
          internalReason: input.internalReason ?? null,
          reason: redactSensitiveString(input.message),
        },
      });
      if (input.severity === "ERROR") {
        this.logger.error(entry);
      } else {
        this.logger.warn(entry);
      }
    } catch {
      // Isolate logging failures from response emission.
    }
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithContext>();
    const response = ctx.getResponse<Response>();

    const requestId = request.requestId ?? "unknown";
    const tenantId =
      request.principal && "tenantId" in request.principal
        ? request.principal.tenantId
        : requestCorrelationStorage.getStore()?.tenantId;
    const rawPath = request.originalUrl ?? request.url ?? "/";
    const path = rawPath.split("?")[0] ?? "/";
    const timestamp = new Date().toISOString();

    if (exception instanceof DomainError) {
      this.recordErrorMetrics(exception.statusCode, exception.code, tenantId);
      if (exception.statusCode >= 500) {
        this.emitStructuredErrorLog({
          severity: "ERROR",
          event: "DOMAIN_ERROR_5XX",
          request,
          requestId,
          tenantId,
          statusCode: exception.statusCode,
          code: exception.code,
          message: exception.message,
        });
        const safeMessage = resolveSafe5xxMessage(exception.statusCode, exception.code);
        const envelope: ApiErrorEnvelope = {
          statusCode: exception.statusCode,
          code: exception.code,
          message: safeMessage,
          requestId,
          timestamp,
          path,
        };
        response.status(exception.statusCode).json(envelope);
        return;
      }

      const envelope: ApiErrorEnvelope = {
        statusCode: exception.statusCode,
        code: exception.code,
        message: exception.message,
        requestId,
        timestamp,
        path,
        ...(exception.details ? { details: exception.details } : {}),
      };
      response.status(exception.statusCode).json(envelope);
      return;
    }

    if (exception instanceof RateLimitExceededException) {
      setRequestCorrelationErrorCode("RATE_LIMIT_EXCEEDED");
      const envelope: ApiErrorEnvelope = {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please try again later.",
        requestId,
        timestamp,
        path,
      };
      response.status(HttpStatus.TOO_MANY_REQUESTS).json(envelope);
      return;
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const body = exception.getResponse();
      const parsed =
        typeof body === "object" && body !== null ? (body as StructuredHttpErrorBody) : undefined;

      let code =
        typeof parsed?.code === "string"
          ? parsed.code
          : (STATUS_CODE_MAP[statusCode] ?? "HTTP_ERROR");

      if (statusCode >= 500) {
        this.recordErrorMetrics(statusCode, code, tenantId);
        this.emitStructuredErrorLog({
          severity: "ERROR",
          event: "HTTP_EXCEPTION_5XX",
          request,
          requestId,
          tenantId,
          statusCode,
          code,
          message: exception.message,
        });
        const safeMessage = resolveSafe5xxMessage(statusCode, code);
        const envelope: ApiErrorEnvelope = {
          statusCode,
          code,
          message: safeMessage,
          requestId,
          timestamp,
          path,
        };
        response.status(statusCode).json(envelope);
        return;
      }

      let message: string;
      if (typeof parsed?.message === "string") {
        message = parsed.message;
      } else if (Array.isArray(parsed?.message)) {
        message = parsed.message.filter((item) => typeof item === "string").join("; ");
      } else if (typeof body === "string") {
        message = body;
      } else {
        message = exception.message;
      }

      if (
        statusCode === HttpStatus.BAD_REQUEST &&
        typeof parsed?.code !== "string" &&
        (exception.cause instanceof SyntaxError ||
          /^(Unexpected token|Expected property name|Unexpected end of JSON|Bad control character|JSON at position)/i.test(
            message,
          ))
      ) {
        code = "INVALID_JSON_PAYLOAD";
        message = "Malformed JSON request body.";
      } else if (statusCode === HttpStatus.PAYLOAD_TOO_LARGE && typeof parsed?.code !== "string") {
        code = "PAYLOAD_TOO_LARGE";
        message = "Request payload exceeds the maximum allowed size.";
      }

      const details = Array.isArray(parsed?.details)
        ? parsed.details.filter(isErrorDetail)
        : undefined;

      const envelope: ApiErrorEnvelope = {
        statusCode,
        code,
        message,
        requestId,
        timestamp,
        path,
        ...(details && details.length > 0 ? { details } : {}),
      };
      this.recordErrorMetrics(statusCode, code, tenantId);
      response.status(statusCode).json(envelope);
      return;
    }

    const dbTranslated = translateDatabaseError(exception);
    if (dbTranslated) {
      this.recordErrorMetrics(dbTranslated.statusCode, dbTranslated.code, tenantId);
      if (dbTranslated.statusCode >= 500) {
        this.emitStructuredErrorLog({
          severity: "ERROR",
          event: "DATABASE_ERROR_5XX",
          request,
          requestId,
          tenantId,
          statusCode: dbTranslated.statusCode,
          code: dbTranslated.code,
          internalReason: dbTranslated.internalReason,
          message: exception instanceof Error ? exception.message : String(exception),
        });
      } else {
        this.emitStructuredErrorLog({
          severity: "WARN",
          event: "DATABASE_POLICY_OR_CONSTRAINT_ERROR",
          request,
          requestId,
          tenantId,
          statusCode: dbTranslated.statusCode,
          code: dbTranslated.code,
          internalReason: dbTranslated.internalReason,
          message: dbTranslated.message,
        });
      }
      const envelope: ApiErrorEnvelope = {
        statusCode: dbTranslated.statusCode,
        code: dbTranslated.code,
        message: dbTranslated.message,
        requestId,
        timestamp,
        path,
      };
      response.status(dbTranslated.statusCode).json(envelope);
      return;
    }

    const parserError = extractExpressParserError(exception);
    if (parserError) {
      setRequestCorrelationErrorCode(parserError.code);
      const envelope: ApiErrorEnvelope = {
        statusCode: parserError.statusCode,
        code: parserError.code,
        message: parserError.message,
        requestId,
        timestamp,
        path,
      };
      response.status(parserError.statusCode).json(envelope);
      return;
    }

    setRequestCorrelationErrorCode("INTERNAL_SERVER_ERROR");
    this.emitStructuredErrorLog({
      severity: "ERROR",
      event: "UNHANDLED_EXCEPTION",
      request,
      requestId,
      tenantId,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: "INTERNAL_SERVER_ERROR",
      message:
        exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception),
    });

    const envelope: ApiErrorEnvelope = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred.",
      requestId,
      timestamp,
      path,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(envelope);
  }
}
