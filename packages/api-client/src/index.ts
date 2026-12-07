import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@retail-erp/api-contracts";
import {
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
  generateSafeUuid,
} from "@retail-erp/shared-utils";

export type { components, operations, paths } from "@retail-erp/api-contracts";

export const CSRF_HEADER = "x-csrf-token" as const;
export const DEFAULT_API_TIMEOUT_MS = 25_000 as const;

export type ClientCredentials = "omit" | "same-origin" | "include";

export interface ApiClientConfig {
  readonly baseUrl: string;
  readonly credentials?: ClientCredentials;
  readonly defaultTimeoutMs?: number;
  readonly getAccessToken?: () => string | null | Promise<string | null>;
  readonly getCsrfToken?: () => string | null | Promise<string | null>;
  readonly onUnauthorized?: () => Promise<string | null>;
  readonly fetch?: typeof globalThis.fetch;
}

function fallbackErrorCodeForStatus(status: number): string {
  switch (status) {
    case 401:
      return "SESSION_REVOKED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "RESOURCE_NOT_FOUND";
    case 408:
      return "REQUEST_TIMEOUT";
    case 409:
      return "CONCURRENT_MODIFICATION_CONFLICT";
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

function isRequestObject(candidate: unknown): candidate is Request {
  if (typeof Request !== "undefined" && candidate instanceof Request) {
    return true;
  }
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "url" in candidate &&
    "method" in candidate &&
    "headers" in candidate &&
    "signal" in candidate &&
    typeof (candidate as Request).clone === "function"
  );
}

function createTimedFetch(
  rawFetch: typeof globalThis.fetch,
  timeoutMs: number,
): typeof globalThis.fetch {
  if (timeoutMs <= 0 || typeof AbortController === "undefined") {
    return rawFetch;
  }

  return async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: Parameters<typeof globalThis.fetch>[1],
  ): Promise<Response> => {
    const requestInput = isRequestObject(input) ? input : null;
    const callerSignal = init?.signal ?? requestInput?.signal;
    if (callerSignal?.aborted) {
      return rawFetch(input, init);
    }

    const controller = new AbortController();
    const onCallerAbort = () => {
      controller.abort(
        callerSignal?.reason ?? new DOMException("The operation was aborted.", "AbortError"),
      );
    };
    callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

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
      const nextInit = { ...init, signal: controller.signal };
      const fetchPromise = requestInput
        ? rawFetch(new Request(requestInput, nextInit), nextInit)
        : rawFetch(input, nextInit);
      void fetchPromise.catch(() => undefined);
      return await Promise.race([fetchPromise, timeoutPromise]);
    } catch (err) {
      if (timedOutError !== null) {
        throw timedOutError;
      }
      throw err;
    } finally {
      clearTimeout(timerId);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    }
  };
}

async function normalizeErrorResponse(request: Request, response: Response): Promise<Response> {
  if (response.ok) {
    return response;
  }

  const headerRequestId =
    response.headers.get(REQUEST_ID_HEADER) ?? request.headers.get(REQUEST_ID_HEADER) ?? undefined;
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("json")) {
    try {
      const parsed: unknown = await response.clone().json();
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;
        const needsEnrichment =
          typeof record["statusCode"] !== "number" ||
          typeof record["code"] !== "string" ||
          (headerRequestId !== undefined && typeof record["requestId"] !== "string");
        if (!needsEnrichment) {
          return response;
        }
        const enriched = {
          statusCode:
            typeof record["statusCode"] === "number" ? record["statusCode"] : response.status,
          code:
            typeof record["code"] === "string"
              ? record["code"]
              : fallbackErrorCodeForStatus(response.status),
          message:
            typeof record["message"] === "string" && record["message"].trim().length > 0
              ? record["message"]
              : response.statusText || `HTTP ${response.status}`,
          ...(headerRequestId && typeof record["requestId"] !== "string"
            ? { requestId: headerRequestId }
            : {}),
          ...record,
        };
        const headers = new Headers(response.headers);
        headers.set("content-type", "application/json; charset=utf-8");
        return new Response(JSON.stringify(enriched), {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }
    } catch {
      // Fall through to synthetic JSON envelope when body claims JSON but is malformed/empty.
    }
  }

  const headers = new Headers(response.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(
    JSON.stringify({
      statusCode: response.status,
      code: fallbackErrorCodeForStatus(response.status),
      message: response.statusText || `HTTP ${response.status}`,
      ...(headerRequestId ? { requestId: headerRequestId } : {}),
    }),
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
}

/**
 * Creates a strongly typed REST client for the Retail ERP API.
 * Supports either HttpOnly cookie sessions (`credentials: "include"` + CSRF header)
 * or Bearer token headers (mobile / API callers), and never injects client-trusted
 * `tenant_id` headers.
 */
export function createApiClient(config: ApiClientConfig) {
  const timeoutMs = config.defaultTimeoutMs ?? DEFAULT_API_TIMEOUT_MS;
  const baseFetch = config.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const timedFetch = createTimedFetch(baseFetch, timeoutMs);

  const client = createClient<paths>({
    baseUrl: config.baseUrl,
    credentials: config.credentials ?? "include",
    fetch: timedFetch,
  });

  const clonedRequests = new Map<string, Request>();
  const retriedRequestIds = new Set<string>();

  const authMiddleware: Middleware = {
    async onRequest({ request, id }) {
      if (config.getAccessToken) {
        const token = await config.getAccessToken();
        if (token) {
          request.headers.set("Authorization", `Bearer ${token}`);
        }
      }

      if (
        config.getCsrfToken &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())
      ) {
        const csrfToken = await config.getCsrfToken();
        if (csrfToken) {
          request.headers.set(CSRF_HEADER, csrfToken);
        }
      }

      if (!request.headers.has(REQUEST_ID_HEADER)) {
        request.headers.set(REQUEST_ID_HEADER, generateSafeUuid());
      }

      if (config.onUnauthorized) {
        clonedRequests.set(id, request.clone());
      }

      return request;
    },
    onError({ id }) {
      clonedRequests.delete(id);
    },
    async onResponse({ request, response, options, id }) {
      const retryTemplate = clonedRequests.get(id);
      clonedRequests.delete(id);

      if (!config.onUnauthorized || response.status !== 401 || retriedRequestIds.has(id)) {
        return normalizeErrorResponse(request, response);
      }

      let pathname: string;
      try {
        pathname = new URL(request.url, "http://localhost").pathname;
      } catch {
        pathname = request.url;
      }
      if (pathname.startsWith("/api/v1/auth/")) {
        return normalizeErrorResponse(request, response);
      }

      retriedRequestIds.add(id);
      try {
        const freshToken = await config.onUnauthorized();
        if (!freshToken) {
          return normalizeErrorResponse(request, response);
        }

        const retryRequest = retryTemplate ?? request;
        retryRequest.headers.set("Authorization", `Bearer ${freshToken}`);
        if (
          config.getCsrfToken &&
          !["GET", "HEAD", "OPTIONS"].includes(retryRequest.method.toUpperCase())
        ) {
          const csrfToken = await config.getCsrfToken();
          if (csrfToken) {
            retryRequest.headers.set(CSRF_HEADER, csrfToken);
          }
        }

        const fetchImpl =
          options.fetch && options.fetch !== timedFetch
            ? createTimedFetch(options.fetch, timeoutMs)
            : timedFetch;
        const retriedResponse = await fetchImpl(retryRequest);
        return normalizeErrorResponse(retryRequest, retriedResponse);
      } catch {
        return normalizeErrorResponse(request, response);
      } finally {
        retriedRequestIds.delete(id);
      }
    },
  };

  client.use(authMiddleware);

  return client;
}

export { IDEMPOTENCY_KEY_HEADER, REQUEST_ID_HEADER };
export type RetailErpApiClient = ReturnType<typeof createApiClient>;
