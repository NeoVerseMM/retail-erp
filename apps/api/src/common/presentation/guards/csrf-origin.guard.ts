import { timingSafeEqual } from "node:crypto";
import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { ForbiddenDomainError } from "../../domain/domain-error.js";
import { isStrictEnv } from "../../infrastructure/config/env.validation.js";
import { getAuthCookieNames } from "../cookie.config.js";
import { REQUIRE_CSRF_COOKIE_CHECK_KEY } from "../decorators/auth.decorators.js";
import type { RequestWithContext } from "../http-request.types.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getAllowedOrigins(configService: ConfigService): readonly string[] {
  const configured = configService
    .get<string>("CORS_ORIGIN")
    ?.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (configured && configured.length > 0) {
    return configured;
  }
  return ["http://localhost:3000"];
}

const LOCAL_NETWORK_ORIGIN_PATTERN =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.\d+\.\d+\.\d+)(:\d+)?$/;

function isOriginAllowed(origin: string | undefined, configService: ConfigService): boolean {
  if (!origin) {
    return false;
  }
  const allowedOrigins = getAllowedOrigins(configService);
  if (allowedOrigins.includes(origin)) {
    return true;
  }

  const nodeEnv = configService.get<string>("NODE_ENV") ?? "development";
  if (nodeEnv === "development" || nodeEnv === "test") {
    return LOCAL_NETWORK_ORIGIN_PATTERN.test(origin);
  }

  return false;
}

function extractRefererOrigin(referer: string | undefined): string | undefined {
  if (!referer) {
    return undefined;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return undefined;
  }
}

function constantTimeMatch(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length === 0 || leftBuf.length !== rightBuf.length) {
    return false;
  }
  return timingSafeEqual(leftBuf, rightBuf);
}

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
      return true;
    }

    const originHeader = request.headers.origin;
    if (originHeader && !isOriginAllowed(originHeader, this.configService)) {
      throw new ForbiddenDomainError("Untrusted request origin.", "CSRF_ORIGIN_FORBIDDEN");
    }

    const requiresCookieCsrf = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_CSRF_COOKIE_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiresCookieCsrf) {
      return true;
    }

    const { refreshCookieName, csrfCookieName } = getAuthCookieNames(this.configService);
    const cookies = (request.cookies ?? {}) as Record<string, unknown>;
    const refreshCookie = cookies[refreshCookieName];
    const hasRefreshCookie = typeof refreshCookie === "string" && refreshCookie.length > 0;

    if (!hasRefreshCookie) {
      return true;
    }

    const refererOrigin = extractRefererOrigin(request.headers.referer);
    if (!originHeader && refererOrigin && !isOriginAllowed(refererOrigin, this.configService)) {
      throw new ForbiddenDomainError("Untrusted referer origin.", "CSRF_ORIGIN_FORBIDDEN");
    }

    const nodeEnv = this.configService.get<string>("NODE_ENV") ?? "development";
    if (isStrictEnv(nodeEnv) && !originHeader && !refererOrigin) {
      throw new ForbiddenDomainError(
        "Origin or Referer header is required for cookie authentication.",
        "CSRF_ORIGIN_REQUIRED",
      );
    }

    const csrfCookie = cookies[csrfCookieName];
    const rawHeader = request.headers["x-csrf-token"];
    const csrfHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    if (
      typeof csrfCookie !== "string" ||
      typeof csrfHeader !== "string" ||
      !constantTimeMatch(csrfCookie, csrfHeader)
    ) {
      throw new ForbiddenDomainError("Missing or invalid CSRF token.", "CSRF_TOKEN_INVALID");
    }

    return true;
  }
}
