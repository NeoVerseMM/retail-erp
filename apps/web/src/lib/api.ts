import {
  CSRF_HEADER,
  DEFAULT_API_TIMEOUT_MS,
  REQUEST_ID_HEADER,
  createApiClient,
  type RetailErpApiClient,
  type components,
} from "@retail-erp/api-client";
import { generateSafeUuid, type ApiErrorEnvelope } from "@retail-erp/shared-utils";
import type { TranslateFn, TranslationKey } from "@/i18n/types";
import { recordClientErrorEvent } from "@/lib/client-telemetry";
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
  defaultTimeoutMs: DEFAULT_API_TIMEOUT_MS,
  getAccessToken: () => inMemoryAccessToken,
  getCsrfToken: () => readCsrfTokenFromCookie(),
  onUnauthorized: refreshAccessToken,
});

function extractRequestPathname(rawUrl: string): string {
  try {
    return new URL(rawUrl, "http://localhost").pathname;
  } catch {
    return rawUrl;
  }
}

apiClient.use({
  onResponse({ request, response }) {
    if (response.status >= 500) {
      const requestId =
        response.headers.get(REQUEST_ID_HEADER) ??
        request.headers.get(REQUEST_ID_HEADER) ??
        undefined;
      recordClientErrorEvent({
        kind: "API_FAILURE",
        route: extractRequestPathname(request.url),
        statusCode: response.status,
        errorCode: statusFallbackCode(response.status),
        requestId,
        message: `API ${request.method} ${extractRequestPathname(request.url)} failed with HTTP ${response.status}`,
      });
    }
    return undefined;
  },
  onError({ request, error }) {
    if (isExplicitAbortError(error)) {
      return;
    }
    const parsed = parseApiError(error);
    const requestId = parsed.requestId ?? request.headers.get(REQUEST_ID_HEADER) ?? undefined;
    recordClientErrorEvent({
      kind: "API_FAILURE",
      route: extractRequestPathname(request.url),
      statusCode: parsed.statusCode,
      errorCode: parsed.code ?? (parsed.isTimeoutError ? "REQUEST_TIMEOUT" : "NETWORK_ERROR"),
      requestId,
      error,
      message: parsed.message,
    });
  },
});

const DEFAULT_FALLBACK_ERROR_MESSAGE = "Unable to complete the request. Please try again.";
const RAW_NETWORK_MESSAGE_RE =
  /^(failed to fetch|load failed|networkerror\b|network request failed|fetch failed|err_network|econnrefused|enotfound|socket hang up)/i;
const RAW_INTERNAL_MESSAGE_RE =
  /(^<!doctype\s+html|^<html\b|\n\s+at\s+\S+|prismaclient|unexpected token\s+['"<]|is not valid json)/i;
const TIMEOUT_MESSAGE_RE =
  /(request timed?\s*out|the operation was aborted due to timeout|etimedout)/i;

const API_ERROR_CODE_TRANSLATION_KEYS: Readonly<Record<string, TranslationKey>> = {
  INVALID_CREDENTIALS: "apiErrors.INVALID_CREDENTIALS",
  ACCOUNT_LOCKED: "apiErrors.ACCOUNT_LOCKED",
  MFA_CODE_REQUIRED: "apiErrors.MFA_CODE_REQUIRED",
  INVALID_MFA_CODE: "apiErrors.INVALID_MFA_CODE",
  SESSION_REVOKED: "apiErrors.SESSION_REVOKED",
  UNAUTHORIZED: "apiErrors.SESSION_REVOKED",
  FORBIDDEN: "apiErrors.FORBIDDEN",
  INSUFFICIENT_PERMISSIONS: "apiErrors.INSUFFICIENT_PERMISSIONS",
  BRANCH_ACCESS_DENIED: "apiErrors.BRANCH_ACCESS_DENIED",
  PASSWORD_SESSION_REQUIRED: "apiErrors.PASSWORD_SESSION_REQUIRED",
  TENANT_SUSPENDED: "apiErrors.TENANT_SUSPENDED",
  TENANT_ARCHIVED: "apiErrors.TENANT_ARCHIVED",
  TENANT_INACTIVE: "apiErrors.TENANT_INACTIVE",
  RESOURCE_NOT_FOUND: "apiErrors.RESOURCE_NOT_FOUND",
  NOT_FOUND: "apiErrors.RESOURCE_NOT_FOUND",
  RESOURCE_ALREADY_EXISTS: "apiErrors.RESOURCE_ALREADY_EXISTS",
  RELATED_RESOURCE_CONFLICT: "apiErrors.RELATED_RESOURCE_CONFLICT",
  CONCURRENT_MODIFICATION_CONFLICT: "apiErrors.CONCURRENT_MODIFICATION_CONFLICT",
  IMMUTABLE_RECORD: "apiErrors.IMMUTABLE_RECORD",
  INSUFFICIENT_STOCK: "apiErrors.INSUFFICIENT_STOCK",
  CREDIT_LIMIT_EXCEEDED: "apiErrors.CREDIT_LIMIT_EXCEEDED",
  DISCOUNT_LIMIT_EXCEEDED: "apiErrors.DISCOUNT_LIMIT_EXCEEDED",
  MANAGER_APPROVAL_REQUIRED: "apiErrors.MANAGER_APPROVAL_REQUIRED",
  MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN: "apiErrors.MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
  THREE_WAY_MATCH_GRN_REQUIRED: "apiErrors.THREE_WAY_MATCH_GRN_REQUIRED",
  THREE_WAY_MATCH_VARIANCE_EXCEEDED: "apiErrors.THREE_WAY_MATCH_VARIANCE_EXCEEDED",
  UNBALANCED_JOURNAL_ENTRY: "apiErrors.UNBALANCED_JOURNAL_ENTRY",
  SYSTEM_GL_ACCOUNT_LOCKED: "apiErrors.SYSTEM_GL_ACCOUNT_LOCKED",
  DUPLICATE_GL_ACCOUNT_CODE: "apiErrors.DUPLICATE_GL_ACCOUNT_CODE",
  JOURNAL_ENTRY_ALREADY_REVERSED: "apiErrors.JOURNAL_ENTRY_ALREADY_REVERSED",
  CASH_DRAWER_HAS_OPEN_SESSION: "apiErrors.CASH_DRAWER_HAS_OPEN_SESSION",
  CASH_DRAWER_HAS_PENDING_HANDOVER: "apiErrors.CASH_DRAWER_HAS_PENDING_HANDOVER",
  CASHIER_SESSION_NOT_HANDOVER: "apiErrors.CASHIER_SESSION_NOT_HANDOVER",
  HANDOVER_ALREADY_ACCEPTED: "apiErrors.HANDOVER_ALREADY_ACCEPTED",
  INVALID_RESOLUTION_NOTE: "apiErrors.INVALID_RESOLUTION_NOTE",
  OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED: "apiErrors.OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED",
  OFFLINE_SYNC_CONFLICT_NOT_FOUND: "apiErrors.OFFLINE_SYNC_CONFLICT_NOT_FOUND",
  RATE_LIMIT_EXCEEDED: "apiErrors.RATE_LIMIT_EXCEEDED",
  PAYLOAD_TOO_LARGE: "apiErrors.PAYLOAD_TOO_LARGE",
  DATABASE_OPERATION_TIMEOUT: "apiErrors.DATABASE_OPERATION_TIMEOUT",
  GATEWAY_TIMEOUT: "apiErrors.DATABASE_OPERATION_TIMEOUT",
  REQUEST_TIMEOUT: "apiErrors.REQUEST_TIMEOUT",
  REQUEST_ABORTED: "apiErrors.REQUEST_ABORTED",
  NETWORK_ERROR: "apiErrors.NETWORK_ERROR",
  DATABASE_UNAVAILABLE: "apiErrors.DATABASE_UNAVAILABLE",
  SERVICE_UNAVAILABLE: "apiErrors.SERVICE_UNAVAILABLE",
  TENANT_DATABASE_UNAVAILABLE: "apiErrors.TENANT_DATABASE_UNAVAILABLE",
  INTERNAL_SERVER_ERROR: "apiErrors.INTERNAL_SERVER_ERROR",
};

export interface ParsedApiError {
  readonly statusCode?: number;
  readonly code?: string;
  readonly message: string;
  readonly requestId?: string;
  readonly isNetworkError: boolean;
  readonly isTimeoutError: boolean;
}

export class ApiClientError extends Error {
  readonly statusCode?: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly isNetworkError: boolean;
  readonly isTimeoutError: boolean;

  constructor(input: {
    readonly message: string;
    readonly statusCode?: number;
    readonly code?: string;
    readonly requestId?: string;
    readonly isNetworkError?: boolean;
    readonly isTimeoutError?: boolean;
  }) {
    super(input.message);
    this.name = "ApiClientError";
    this.statusCode = input.statusCode;
    this.code = input.code;
    this.requestId = input.requestId;
    this.isNetworkError = Boolean(input.isNetworkError);
    this.isTimeoutError = Boolean(input.isTimeoutError);
  }
}

export function isExplicitAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { readonly name?: unknown; readonly message?: unknown };
  if (candidate.name !== "AbortError") {
    return false;
  }
  const msg = typeof candidate.message === "string" ? candidate.message : "";
  return !TIMEOUT_MESSAGE_RE.test(msg);
}

function sanitizeSafeMessage(rawMessage: unknown, fallback: string): string {
  if (typeof rawMessage !== "string") {
    return fallback;
  }
  const trimmed = rawMessage.trim();
  if (
    trimmed.length === 0 ||
    RAW_NETWORK_MESSAGE_RE.test(trimmed) ||
    RAW_INTERNAL_MESSAGE_RE.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

function statusFallbackCode(status: number): string {
  switch (status) {
    case 401:
      return "SESSION_REVOKED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "RESOURCE_NOT_FOUND";
    case 408:
      return "REQUEST_TIMEOUT";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 423:
      return "ACCOUNT_LOCKED";
    case 429:
      return "RATE_LIMIT_EXCEEDED";
    case 502:
    case 503:
      return "SERVICE_UNAVAILABLE";
    case 504:
      return "DATABASE_OPERATION_TIMEOUT";
    default:
      return status >= 500 ? "INTERNAL_SERVER_ERROR" : "HTTP_ERROR";
  }
}

export function parseApiError(
  error: unknown,
  fallback = DEFAULT_FALLBACK_ERROR_MESSAGE,
): ParsedApiError {
  if (error instanceof ApiClientError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: sanitizeSafeMessage(error.message, fallback),
      requestId: error.requestId,
      isNetworkError: error.isNetworkError,
      isTimeoutError: error.isTimeoutError,
    };
  }

  if (isExplicitAbortError(error)) {
    return {
      code: "REQUEST_ABORTED",
      message: fallback,
      isNetworkError: false,
      isTimeoutError: false,
    };
  }

  if (error && typeof error === "object") {
    const obj = error as Record<string, unknown>;
    const errName = typeof obj["name"] === "string" ? obj["name"] : "";
    const rawMessage = typeof obj["message"] === "string" ? obj["message"] : "";
    const statusCode = typeof obj["statusCode"] === "number" ? obj["statusCode"] : undefined;
    const rawCode =
      typeof obj["code"] === "string" && obj["code"].trim() ? obj["code"].trim() : undefined;
    const requestId =
      typeof obj["requestId"] === "string" && obj["requestId"].trim().length > 0
        ? obj["requestId"].trim()
        : undefined;

    if (
      errName === "TimeoutError" ||
      rawCode === "REQUEST_TIMEOUT" ||
      TIMEOUT_MESSAGE_RE.test(rawMessage)
    ) {
      return {
        statusCode,
        code: rawCode ?? "REQUEST_TIMEOUT",
        message: fallback,
        requestId,
        isNetworkError: false,
        isTimeoutError: true,
      };
    }

    if (
      error instanceof TypeError ||
      errName === "TypeError" ||
      rawCode === "NETWORK_ERROR" ||
      RAW_NETWORK_MESSAGE_RE.test(rawMessage.trim())
    ) {
      return {
        statusCode,
        code: rawCode ?? "NETWORK_ERROR",
        message: fallback,
        requestId,
        isNetworkError: true,
        isTimeoutError: false,
      };
    }

    const isRawRuntimeException =
      error instanceof SyntaxError ||
      error instanceof ReferenceError ||
      error instanceof RangeError ||
      error instanceof URIError ||
      errName === "SyntaxError" ||
      errName === "ReferenceError" ||
      errName === "RangeError";

    const safeMessage =
      isRawRuntimeException || (statusCode !== undefined && statusCode >= 500)
        ? fallback
        : sanitizeSafeMessage(rawMessage, fallback);

    return {
      statusCode,
      code: rawCode,
      message: safeMessage,
      requestId,
      isNetworkError: Boolean(obj["isNetworkError"]),
      isTimeoutError: Boolean(obj["isTimeoutError"]),
    };
  }

  return {
    message: fallback,
    isNetworkError: false,
    isTimeoutError: false,
  };
}

export function toApiClientError(
  error: unknown,
  fallback = DEFAULT_FALLBACK_ERROR_MESSAGE,
  statusCodeHint?: number,
): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }
  const parsed = parseApiError(error, fallback);
  const effectiveStatus = parsed.statusCode ?? statusCodeHint;
  const effectiveCode =
    parsed.code ??
    (effectiveStatus !== undefined ? statusFallbackCode(effectiveStatus) : undefined);
  return new ApiClientError({
    message: parsed.message,
    statusCode: effectiveStatus,
    code: effectiveCode,
    requestId: parsed.requestId,
    isNetworkError: parsed.isNetworkError,
    isTimeoutError: parsed.isTimeoutError,
  });
}

export function extractApiErrorRequestId(error: unknown): string | undefined {
  return parseApiError(error).requestId;
}

export function formatLocalizedApiError(error: unknown, t: TranslateFn, fallback?: string): string {
  const effectiveFallback = fallback ?? t("apiErrors.UNEXPECTED_ERROR");
  const parsed = parseApiError(error, effectiveFallback);

  if (parsed.code) {
    const mappedKey = API_ERROR_CODE_TRANSLATION_KEYS[parsed.code];
    if (mappedKey) {
      return t(mappedKey);
    }
  }

  if (parsed.isTimeoutError) {
    return t("apiErrors.REQUEST_TIMEOUT");
  }

  if (parsed.isNetworkError) {
    return t("apiErrors.NETWORK_ERROR");
  }

  if (typeof parsed.statusCode === "number") {
    const fallbackCode = statusFallbackCode(parsed.statusCode);
    const statusKey = API_ERROR_CODE_TRANSLATION_KEYS[fallbackCode];
    if (statusKey) {
      return t(statusKey);
    }
  }

  return parsed.message || effectiveFallback;
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = DEFAULT_FALLBACK_ERROR_MESSAGE,
): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const candidate = error as Partial<ApiErrorEnvelope>;
    const sanitized = sanitizeSafeMessage(candidate.message, "");
    if (sanitized.length > 0) {
      return sanitized;
    }
  }
  return fallback;
}

export interface PostAuthenticatedFormDataOptions {
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly headers?: Record<string, string>;
  readonly fallbackErrorMessage?: string;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly onUnauthorized?: () => Promise<string | null>;
  readonly baseUrl?: string;
  readonly getCsrfToken?: () => string | null;
}

/**
 * Authenticated `multipart/form-data` POST helper that preserves CSRF protection,
 * `x-request-id` correlation, deterministic request timeouts (default 30s), single-flight
 * `401` token refresh + retry, and safe non-JSON (`413`/`502` HTML) error handling.
 */
export async function postAuthenticatedFormData<TResponse>(
  path: string,
  formData: FormData,
  options: PostAuthenticatedFormDataOptions = {},
): Promise<TResponse> {
  const fetchFn = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const resolvedBaseUrl = options.baseUrl ?? API_BASE_URL;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${resolvedBaseUrl}${normalizedPath}`;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const fallbackMessage = options.fallbackErrorMessage ?? DEFAULT_FALLBACK_ERROR_MESSAGE;
  const outboundRequestId = options.headers?.[REQUEST_ID_HEADER] ?? generateSafeUuid();
  const readCsrf = options.getCsrfToken ?? (() => readCsrfTokenFromCookie());

  async function sendAttempt(accessToken: string | null): Promise<Response> {
    const headers = new Headers(options.headers);
    // Let browser/fetch generate multipart boundary automatically.
    headers.delete("content-type");
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    } else {
      headers.delete("Authorization");
    }
    const csrfToken = readCsrf();
    if (csrfToken) {
      headers.set(CSRF_HEADER, csrfToken);
    }
    headers.set(REQUEST_ID_HEADER, outboundRequestId);

    if (timeoutMs <= 0 || typeof AbortController === "undefined") {
      return fetchFn(url, {
        method: "POST",
        credentials: "include",
        headers,
        body: formData,
        signal: options.signal,
      });
    }

    if (options.signal?.aborted) {
      throw options.signal.reason ?? new DOMException("The operation was aborted.", "AbortError");
    }

    const controller = new AbortController();
    const onCallerAbort = () => {
      controller.abort(
        options.signal?.reason ?? new DOMException("The operation was aborted.", "AbortError"),
      );
    };
    options.signal?.addEventListener("abort", onCallerAbort, { once: true });

    let timedOutError: Error | null = null;
    let rejectOnTimeout: ((reason: Error) => void) | null = null;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      rejectOnTimeout = reject;
    });

    const timerId = setTimeout(() => {
      const timeoutError =
        typeof DOMException === "function"
          ? new DOMException(`Request timed out after ${timeoutMs}ms`, "TimeoutError")
          : Object.assign(new Error(`Request timed out after ${timeoutMs}ms`), {
              name: "TimeoutError",
            });
      timedOutError = timeoutError;
      controller.abort(timeoutError);
      rejectOnTimeout?.(timeoutError);
    }, timeoutMs);

    try {
      const reqPromise = fetchFn(url, {
        method: "POST",
        credentials: "include",
        headers,
        body: formData,
        signal: controller.signal,
      });
      void reqPromise.catch(() => undefined);
      return await Promise.race([reqPromise, timeoutPromise]);
    } catch (err) {
      if (timedOutError !== null) {
        recordClientErrorEvent({
          kind: "API_FAILURE",
          route: normalizedPath,
          statusCode: 408,
          errorCode: "REQUEST_TIMEOUT",
          requestId: outboundRequestId,
          error: timedOutError,
        });
        throw timedOutError;
      }
      if (!isExplicitAbortError(err)) {
        recordClientErrorEvent({
          kind: "API_FAILURE",
          route: normalizedPath,
          errorCode: "NETWORK_ERROR",
          requestId: outboundRequestId,
          error: err,
        });
      }
      throw toApiClientError(err, fallbackMessage);
    } finally {
      clearTimeout(timerId);
      options.signal?.removeEventListener("abort", onCallerAbort);
    }
  }

  let response = await sendAttempt(getInMemoryAccessToken());

  if (response.status === 401 && !normalizedPath.startsWith("/api/v1/auth/")) {
    const unauthorizedHandler = options.onUnauthorized ?? refreshAccessToken;
    const freshToken = await unauthorizedHandler();
    if (freshToken) {
      response = await sendAttempt(freshToken);
    }
  }

  const resolvedRequestId = response.headers.get(REQUEST_ID_HEADER) ?? outboundRequestId;
  const rawBody = await response.text();
  let parsedBody: unknown = null;
  let hasValidJson = false;

  if (rawBody.trim().length > 0) {
    try {
      parsedBody = JSON.parse(rawBody);
      hasValidJson = true;
    } catch {
      hasValidJson = false;
    }
  }

  if (!response.ok) {
    if (response.status >= 500) {
      recordClientErrorEvent({
        kind: "API_FAILURE",
        route: normalizedPath,
        statusCode: response.status,
        errorCode: statusFallbackCode(response.status),
        requestId: resolvedRequestId,
        message: `Form upload ${normalizedPath} failed with HTTP ${response.status}`,
      });
    }
    if (hasValidJson && typeof parsedBody === "object" && parsedBody !== null) {
      const record = parsedBody as Record<string, unknown>;
      throw toApiClientError(
        {
          ...record,
          statusCode:
            typeof record["statusCode"] === "number" ? record["statusCode"] : response.status,
          code:
            typeof record["code"] === "string"
              ? record["code"]
              : statusFallbackCode(response.status),
          requestId:
            typeof record["requestId"] === "string" ? record["requestId"] : resolvedRequestId,
        },
        fallbackMessage,
        response.status,
      );
    }

    throw new ApiClientError({
      message: fallbackMessage,
      statusCode: response.status,
      code: statusFallbackCode(response.status),
      requestId: resolvedRequestId,
    });
  }

  if (!hasValidJson) {
    throw new ApiClientError({
      message: fallbackMessage,
      statusCode: response.status,
      code: "INTERNAL_SERVER_ERROR",
      requestId: resolvedRequestId,
    });
  }

  return parsedBody as TResponse;
}
