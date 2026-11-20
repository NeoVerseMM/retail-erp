import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "@retail-erp/api-contracts";
import { IDEMPOTENCY_KEY_HEADER, REQUEST_ID_HEADER } from "@retail-erp/shared-utils";

export type { components, operations, paths } from "@retail-erp/api-contracts";

export const CSRF_HEADER = "x-csrf-token" as const;

export type ClientCredentials = "omit" | "same-origin" | "include";

export interface ApiClientConfig {
  readonly baseUrl: string;
  readonly credentials?: ClientCredentials;
  readonly getAccessToken?: () => string | null | Promise<string | null>;
  readonly getCsrfToken?: () => string | null | Promise<string | null>;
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

  const authMiddleware: Middleware = {
    async onRequest({ request }) {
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

      if (!request.headers.has(REQUEST_ID_HEADER) && typeof crypto !== "undefined") {
        request.headers.set(REQUEST_ID_HEADER, crypto.randomUUID());
      }

      return request;
    },
  };

  client.use(authMiddleware);

  return client;
}

export { IDEMPOTENCY_KEY_HEADER, REQUEST_ID_HEADER };
export type RetailErpApiClient = ReturnType<typeof createApiClient>;
