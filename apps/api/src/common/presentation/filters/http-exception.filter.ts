import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { RateLimitExceededException } from "../guards/throttle.decorator.js";
import type { ApiErrorDetail, ApiErrorEnvelope } from "@retail-erp/shared-utils";
import type { Response } from "express";
import { DomainError } from "../../domain/domain-error.js";
import type { RequestWithContext } from "../http-request.types.js";

const STATUS_CODE_MAP: Readonly<Record<number, string>> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "UNPROCESSABLE_ENTITY",
  423: "ACCOUNT_LOCKED",
  429: "RATE_LIMIT_EXCEEDED",
  503: "SERVICE_UNAVAILABLE",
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

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithContext>();
    const response = ctx.getResponse<Response>();

    const requestId = request.requestId ?? "unknown";
    const rawPath = request.originalUrl ?? request.url ?? "/";
    const path = rawPath.split("?")[0] ?? "/";
    const timestamp = new Date().toISOString();

    if (exception instanceof DomainError) {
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

      const code =
        typeof parsed?.code === "string"
          ? parsed.code
          : (STATUS_CODE_MAP[statusCode] ?? "HTTP_ERROR");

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
      response.status(statusCode).json(envelope);
      return;
    }

    this.logger.error(
      `Unhandled error on ${request.method} ${path} [requestId=${requestId}]`,
      exception instanceof Error ? exception.stack : String(exception),
    );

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
