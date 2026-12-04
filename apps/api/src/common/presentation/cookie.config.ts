import type { ConfigService } from "@nestjs/config";
import type { CookieOptions } from "express";

export const POS_DEVICE_COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export interface AuthCookieNames {
  readonly refreshCookieName: string;
  readonly csrfCookieName: string;
  readonly posDeviceCookieName: string;
  readonly secure: boolean;
}

export function shouldUseSecureCookies(configService: ConfigService): boolean {
  const nodeEnv = configService.get<string>("NODE_ENV");
  if (nodeEnv === "production") {
    return true;
  }
  const override = configService.get<string>("COOKIE_SECURE");
  if (override === "true") {
    return true;
  }
  if (override === "false") {
    return false;
  }
  return nodeEnv === "staging" || nodeEnv === "uat";
}

export function getAuthCookieNames(configService: ConfigService): AuthCookieNames {
  const secure = shouldUseSecureCookies(configService);
  return {
    refreshCookieName: secure ? "__Host-staff_rt" : "staff_rt",
    csrfCookieName: secure ? "__Host-csrf_token" : "csrf_token",
    posDeviceCookieName: secure ? "__Host-pos_dt" : "pos_dt",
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

export function buildPosDeviceCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: POS_DEVICE_COOKIE_MAX_AGE_MS,
  };
}
