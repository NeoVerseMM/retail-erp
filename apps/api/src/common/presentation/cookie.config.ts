import type { ConfigService } from "@nestjs/config";
import type { CookieOptions } from "express";

export interface AuthCookieNames {
  readonly refreshCookieName: string;
  readonly csrfCookieName: string;
  readonly secure: boolean;
}

export function shouldUseSecureCookies(configService: ConfigService): boolean {
  if (configService.get<string>("NODE_ENV") === "production") {
    return true;
  }
  const override = configService.get<string>("COOKIE_SECURE");
  if (override === "true") {
    return true;
  }
  if (override === "false") {
    return false;
  }
  return configService.get<string>("NODE_ENV") === "staging";
}

export function getAuthCookieNames(configService: ConfigService): AuthCookieNames {
  const secure = shouldUseSecureCookies(configService);
  return {
    refreshCookieName: secure ? "__Host-staff_rt" : "staff_rt",
    csrfCookieName: secure ? "__Host-csrf_token" : "csrf_token",
    secure,
  };
}

export function buildRefreshCookieOptions(secure: boolean, maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeMs,
  };
}

export function buildCsrfCookieOptions(secure: boolean, maxAgeMs: number): CookieOptions {
  return {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeMs,
  };
}
