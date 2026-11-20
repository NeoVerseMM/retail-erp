import { describe, expect, it } from "vitest";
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
});
