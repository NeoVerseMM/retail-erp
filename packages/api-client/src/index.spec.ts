import { describe, expect, it, vi } from "vitest";
import { CSRF_HEADER, REQUEST_ID_HEADER, createApiClient, type components } from "./index.js";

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

  it("aborts hung requests deterministically after defaultTimeoutMs", async () => {
    const mockFetch: typeof fetch = (input) =>
      new Promise<Response>((_resolve, reject) => {
        const req = input instanceof Request ? input : new Request(input);
        if (req.signal.aborted) {
          reject(req.signal.reason);
          return;
        }
        req.signal.addEventListener(
          "abort",
          () => {
            reject(req.signal.reason ?? new DOMException("Timed out", "TimeoutError"));
          },
          { once: true },
        );
      });

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      defaultTimeoutMs: 25,
      fetch: mockFetch,
    });

    await expect(client.GET("/api/v1/health")).rejects.toSatisfy(
      (err: unknown) => err instanceof Error && err.name === "TimeoutError",
    );
  });

  it("preserves caller AbortSignal cancellation and normalizes non-JSON 502 HTML responses with requestId", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("User cancelled", "AbortError"));

    const abortAwareFetch: typeof fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      if (req.signal.aborted) {
        throw req.signal.reason;
      }
      return new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        statusText: "Bad Gateway",
        headers: {
          "content-type": "text/html",
          [REQUEST_ID_HEADER]: "gw-req-502",
        },
      });
    };

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      defaultTimeoutMs: 5_000,
      fetch: abortAwareFetch,
    });

    await expect(client.GET("/api/v1/health", { signal: controller.signal })).rejects.toMatchObject(
      { name: "AbortError" },
    );

    const gatewayErr = await client.GET("/api/v1/branches");
    expect(gatewayErr.response.status).toBe(502);
    expect(gatewayErr.error).toMatchObject({
      statusCode: 502,
      code: "SERVICE_UNAVAILABLE",
      requestId: "gw-req-502",
    });
  });

  it("exposes additive portal search query params and receipt branding/wallet detail fields from generated contracts", async () => {
    const capturedUrls: string[] = [];
    const receiptFixture: components["schemas"]["PortalReceiptDetailDto"] = {
      id: "00000000-0000-4000-8000-000000000001",
      paymentId: "00000000-0000-4000-8000-000000000002",
      receiptNumber: "RCP-2026-0001",
      paymentNumber: "PAY-2026-0001",
      paymentMethod: "KBZ_PAY",
      paymentMethodLabel: "KBZPay",
      paymentStatus: "POSTED",
      amount: "15000.00",
      issuedAt: "2026-12-22T10:00:00.000Z",
      notes: null,
      referenceNo: "TXN-123",
      unallocatedAmount: "0.00",
      tenantName: "Duwun Star",
      tenantNameSecondary: "ဓူဝံကြယ်",
      shopTagline: "Quality Fabrics",
      shopPhone: "09-123456789",
      shopAddress: "Yangon",
      receiptHeaderNote: "Thank you for shopping",
      footerNote: null,
      kbzPayPhone: "09-111111111",
      kbzPayName: "Duwun Star Shop",
      wavePayPhone: null,
      wavePayName: null,
      allocations: [],
    };

    const mockFetch: typeof fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      capturedUrls.push(req.url);
      if (req.url.includes("/api/v1/portal/receipts/")) {
        return new Response(JSON.stringify(receiptFixture), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      getAccessToken: () => "portal-token",
      fetch: mockFetch,
    });

    const invoicesRes = await client.GET("/api/v1/portal/invoices", {
      params: { query: { search: "INV-2026", page: 1, limit: 20 } },
    });
    expect(invoicesRes.response.status).toBe(200);

    const receiptsRes = await client.GET("/api/v1/portal/receipts", {
      params: { query: { search: "RCP-2026", page: 1, limit: 20 } },
    });
    expect(receiptsRes.response.status).toBe(200);

    const receiptDetailRes = await client.GET("/api/v1/portal/receipts/{id}", {
      params: { path: { id: receiptFixture.id } },
    });
    expect(receiptDetailRes.response.status).toBe(200);
    expect(receiptDetailRes.data?.tenantName).toBe("Duwun Star");
    expect(receiptDetailRes.data?.tenantNameSecondary).toBe("ဓူဝံကြယ်");
    expect(receiptDetailRes.data?.shopTagline).toBe("Quality Fabrics");
    expect(receiptDetailRes.data?.shopPhone).toBe("09-123456789");
    expect(receiptDetailRes.data?.shopAddress).toBe("Yangon");
    expect(receiptDetailRes.data?.receiptHeaderNote).toBe("Thank you for shopping");
    expect(receiptDetailRes.data?.footerNote).toBeNull();
    expect(receiptDetailRes.data?.kbzPayPhone).toBe("09-111111111");
    expect(receiptDetailRes.data?.kbzPayName).toBe("Duwun Star Shop");
    expect(receiptDetailRes.data?.wavePayPhone).toBeNull();
    expect(receiptDetailRes.data?.wavePayName).toBeNull();

    expect(capturedUrls[0]).toContain("/api/v1/portal/invoices?");
    expect(capturedUrls[0]).toContain("search=INV-2026");
    expect(capturedUrls[1]).toContain("/api/v1/portal/receipts?");
    expect(capturedUrls[1]).toContain("search=RCP-2026");
  });
});
