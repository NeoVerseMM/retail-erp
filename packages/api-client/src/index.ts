import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@retail-erp/api-contracts";
import {
  IDEMPOTENCY_KEY_HEADER,
  REQUEST_ID_HEADER,
  generateSafeUuid,
} from "@retail-erp/shared-utils";

export type { components, operations, paths } from "@retail-erp/api-contracts";

export const CSRF_HEADER = "x-csrf-token" as const;

export type ClientCredentials = "omit" | "same-origin" | "include";

export interface ApiClientConfig {
  readonly baseUrl: string;
  readonly credentials?: ClientCredentials;
  readonly getAccessToken?: () => string | null | Promise<string | null>;
  readonly getCsrfToken?: () => string | null | Promise<string | null>;
  readonly onUnauthorized?: () => Promise<string | null>;
  readonly fetch?: typeof globalThis.fetch;
}

/**
 * Creates a strongly typed REST client for the Retail ERP API.
 * Supports either HttpOnly cookie sessions (`credentials: "include"` + CSRF header)
 * or Bearer token headers (mobile / API callers), and never injects client-trusted
 * `tenant_id` headers.
 */
export function createApiClient(config: ApiClientConfig) {
  const client = createClient<paths>({
    baseUrl: config.baseUrl,
    credentials: config.credentials ?? "include",
    fetch: config.fetch,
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
        return response;
      }

      let pathname: string;
      try {
        pathname = new URL(request.url, "http://localhost").pathname;
      } catch {
        pathname = request.url;
      }
      if (pathname.startsWith("/api/v1/auth/")) {
        return response;
      }

      retriedRequestIds.add(id);
      try {
        const freshToken = await config.onUnauthorized();
        if (!freshToken) {
          return response;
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

        const fetchImpl = options.fetch ?? config.fetch ?? globalThis.fetch;
        return await fetchImpl(retryRequest);
      } catch {
        return response;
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
