import { createApiClient, type components, type RetailErpApiClient } from "@retail-erp/api-client";
import type { ApiErrorEnvelope } from "@retail-erp/shared-utils";
import { getAuthMutationEpoch, invalidateBootstrapSession } from "@/providers/auth-bootstrap";

export type RefreshedAuthSession = components["schemas"]["AuthSessionResponseDto"];

export interface AuthRefreshHandlers {
  readonly onSessionRefreshed?: (session: RefreshedAuthSession) => void;
  readonly onSessionExpired?: () => void;
}

export interface RefreshTokenExecutorResult {
  readonly session: RefreshedAuthSession | null;
  readonly status: number | null;
}

let inMemoryAccessToken: string | null = null;
let authRefreshHandlers: AuthRefreshHandlers = {};

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function registerAuthRefreshHandlers(handlers: AuthRefreshHandlers): () => void {
  authRefreshHandlers = handlers;
  return () => {
    if (authRefreshHandlers === handlers) {
      authRefreshHandlers = {};
    }
  };
}

export function normalizeApiBaseUrl(rawUrl: string | undefined): string {
  const isBrowserLanHost =
    typeof window !== "undefined" &&
    Boolean(window.location.hostname) &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1";

  if (rawUrl !== undefined) {
    let trimmed = rawUrl.trim().replace(/\/+$/, "");
    if (trimmed === "") {
      return "";
    }
    if (trimmed.endsWith("/api/v1")) {
      trimmed = trimmed.slice(0, -"/api/v1".length);
      if (trimmed === "") {
        return "";
      }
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

/**
 * Deduplicates concurrent 401 token refreshes and guards against stale refresh responses
 * overwriting a newer login/logout epoch. Preserves auth state on transient network/5xx errors.
 */
export function createSingleFlightTokenRefresh(
  executeRefresh: () => Promise<RefreshTokenExecutorResult>,
  getHandlers: () => AuthRefreshHandlers = () => authRefreshHandlers,
): () => Promise<string | null> {
  let inFlight: { readonly epoch: number; readonly promise: Promise<string | null> } | null = null;

  return () => {
    const currentEpoch = getAuthMutationEpoch();
    if (inFlight && inFlight.epoch === currentEpoch) {
      return inFlight.promise;
    }

    const capturedEpoch = currentEpoch;
    let entry: { readonly epoch: number; readonly promise: Promise<string | null> } | null = null;
    const promise = (async () => {
      try {
        const result = await executeRefresh();
        if (getAuthMutationEpoch() !== capturedEpoch) {
          return null;
        }
        if (result.session) {
          setInMemoryAccessToken(result.session.accessToken);
          getHandlers().onSessionRefreshed?.(result.session);
          return result.session.accessToken;
        }
        if (result.status === 401 || result.status === 403) {
          invalidateBootstrapSession();
          setInMemoryAccessToken(null);
          getHandlers().onSessionExpired?.();
        }
        return null;
      } catch {
        return null;
      } finally {
        if (inFlight === entry) {
          inFlight = null;
        }
      }
    })();

    entry = { epoch: capturedEpoch, promise };
    inFlight = entry;
    return promise;
  };
}

const refreshAccessToken = createSingleFlightTokenRefresh(async () => {
  const { data, error, response } = await apiClient.POST("/api/v1/auth/refresh", {
    body: {},
  });
  if (data && !error) {
    return { session: data, status: response.status };
  }
  return { session: null, status: response.status };
});

export const apiClient: RetailErpApiClient = createApiClient({
  baseUrl: API_BASE_URL,
  credentials: "include",
  getAccessToken: () => inMemoryAccessToken,
  getCsrfToken: () => readCsrfTokenFromCookie(),
  onUnauthorized: refreshAccessToken,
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
