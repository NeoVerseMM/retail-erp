import { describe, expect, it, vi } from "vitest";
import { CSRF_HEADER, REQUEST_ID_HEADER, createApiClient } from "./index.js";

describe("createApiClient", () => {
  it("attaches bearer token, request id, and credentials without client tenant headers", async () => {
    let capturedRequest: Request | undefined;
    const mockFetch: typeof fetch = async (input) => {
      capturedRequest = input instanceof Request ? input : new Request(input);
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "retail-erp-api",
          version: "0.1.0",
          timestamp: new Date().toISOString(),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      getAccessToken: () => "test-token",
      getCsrfToken: () => "csrf-123",
      fetch: mockFetch,
    });

    const response = await client.GET("/api/v1/health");
    expect(response.data?.status).toBe("ok");
    expect(capturedRequest?.headers.get("authorization")).toBe("Bearer test-token");
    expect(capturedRequest?.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
    expect(capturedRequest?.headers.get(CSRF_HEADER)).toBeNull();
    expect(capturedRequest?.headers.get("x-tenant-id")).toBeNull();
  });

  it("attaches x-csrf-token on POST requests and retries once with a fresh token after 401", async () => {
    let currentToken = "expired-token";
    let currentCsrf = "csrf-old";
    const calls: Array<{ auth: string | null; csrf: string | null; body: string }> = [];

    const mockFetch: typeof fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      const body = await req.clone().text();
      calls.push({
        auth: req.headers.get("authorization"),
        csrf: req.headers.get(CSRF_HEADER),
        body,
      });

      if (calls.length === 1) {
        return new Response(JSON.stringify({ message: "Unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const onUnauthorized = vi.fn(async () => {
      currentToken = "fresh-token";
      currentCsrf = "csrf-new";
      return currentToken;
    });

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      getAccessToken: () => currentToken,
      getCsrfToken: () => currentCsrf,
      onUnauthorized,
      fetch: mockFetch,
    });

    const response = await client.POST("/api/v1/auth/logout", { body: {} });
    // Auth endpoints must never trigger onUnauthorized refresh retries.
    expect(response.response.status).toBe(401);
    expect(onUnauthorized).not.toHaveBeenCalled();

    calls.length = 0;
    const retried = await client.POST("/api/v1/branches", {
      body: { code: "MAIN", name: "Main Branch", isDefault: true, isActive: true },
    });
    expect(retried.response.status).toBe(200);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      auth: "Bearer expired-token",
      csrf: "csrf-old",
    });
    expect(calls[1]).toMatchObject({
      auth: "Bearer fresh-token",
      csrf: "csrf-new",
    });
    expect(calls[1]?.body).toBe(calls[0]?.body);
  });

  it("retries at most once even if the retried request also returns 401", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });

    const onUnauthorized = vi.fn(async () => "fresh-token");

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      getAccessToken: () => "old-token",
      onUnauthorized,
      fetch: mockFetch,
    });

    const response = await client.GET("/api/v1/branches");
    expect(response.response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
