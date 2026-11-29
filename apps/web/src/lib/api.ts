import { createApiClient, type RetailErpApiClient } from "@retail-erp/api-client";
import type { ApiErrorEnvelope } from "@retail-erp/shared-utils";

let inMemoryAccessToken: string | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function normalizeApiBaseUrl(rawUrl: string | undefined): string {
  const isBrowserLanHost =
    typeof window !== "undefined" &&
    Boolean(window.location.hostname) &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1";

  if (rawUrl && rawUrl.trim().length > 0) {
    let trimmed = rawUrl.trim().replace(/\/+$/, "");
    if (trimmed.endsWith("/api/v1")) {
      trimmed = trimmed.slice(0, -"/api/v1".length);
    }
    const pointsToLoopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed);
    if (!pointsToLoopback || !isBrowserLanHost) {
      return trimmed;
    }
  }

  if (isBrowserLanHost) {
    if (window.location.protocol === "https:") {
      return window.location.origin;
    }
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }
  return "http://localhost:4000";
}

/**
 * Always prioritizes `__Host-csrf_token` over `csrf_token` regardless of cookie ordering
 * to mitigate subdomain cookie-tossing precedence attacks.
 */
export function readCsrfTokenFromCookie(rawCookie?: string): string | null {
  const source = rawCookie ?? (typeof document !== "undefined" ? document.cookie : "");
  if (!source) {
    return null;
  }

  let fallbackToken: string | null = null;

  for (const part of source.split(";")) {
    const trimmedPart = part.trim();
    const eqIndex = trimmedPart.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = trimmedPart.slice(0, eqIndex);
    const rawValue = trimmedPart.slice(eqIndex + 1);
    if (rawValue.length === 0) {
      continue;
    }
    if (name === "__Host-csrf_token") {
      return decodeURIComponent(rawValue);
    }
    if (name === "csrf_token" && fallbackToken === null) {
      fallbackToken = decodeURIComponent(rawValue);
    }
  }

  return fallbackToken;
}

export const API_BASE_URL = normalizeApiBaseUrl(process.env["NEXT_PUBLIC_API_BASE_URL"]);

export const apiClient: RetailErpApiClient = createApiClient({
  baseUrl: API_BASE_URL,
  credentials: "include",
  getAccessToken: () => inMemoryAccessToken,
  getCsrfToken: () => readCsrfTokenFromCookie(),
});

export function extractApiErrorMessage(
  error: unknown,
  fallback = "Unable to complete the request. Please try again.",
): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const candidate = error as Partial<ApiErrorEnvelope>;
    if (typeof candidate.message === "string" && candidate.message.length > 0) {
      return candidate.message;
    }
  }
  return fallback;
}
