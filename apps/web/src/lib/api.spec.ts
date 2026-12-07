import { CSRF_HEADER, REQUEST_ID_HEADER } from "@retail-erp/api-client";
import { describe, expect, it, vi } from "vitest";
import { translate } from "@/i18n/helpers";
import type { TranslateFn } from "@/i18n/types";
import { invalidateBootstrapSession } from "@/providers/auth-bootstrap";
import {
  ApiClientError,
  createSingleFlightTokenRefresh,
  extractApiErrorRequestId,
  formatLocalizedApiError,
  getInMemoryAccessToken,
  normalizeApiBaseUrl,
  parseApiError,
  postAuthenticatedFormData,
  setInMemoryAccessToken,
  type RefreshedAuthSession,
  type RefreshTokenExecutorResult,
} from "./api";

const SAMPLE_SESSION = {
  accessToken: "fresh-access-token",
  expiresInSeconds: 900,
  audience: "retail-erp:staff",
  actorType: "STAFF",
  user: {
    id: "user-1",
    email: "owner@duwun-star.local",
    fullName: "Duwun Star Owner",
  },
  memberships: [],
  permissions: ["sales.create"],
} as RefreshedAuthSession;

describe("api helpers", () => {
  describe("normalizeApiBaseUrl", () => {
    it("supports explicit same-origin mode for empty string and root slash", () => {
      expect(normalizeApiBaseUrl("")).toBe("");
      expect(normalizeApiBaseUrl("/")).toBe("");
      expect(normalizeApiBaseUrl("  /  ")).toBe("");
      expect(normalizeApiBaseUrl("/api/v1")).toBe("");
      expect(normalizeApiBaseUrl("https://erp.example.com/api/v1/")).toBe(
        "https://erp.example.com",
      );
      expect(normalizeApiBaseUrl(undefined)).toBe("http://localhost:4000");
    });
  });

  describe("createSingleFlightTokenRefresh", () => {
    it("deduplicates concurrent refreshes and notifies session handler once", async () => {
      invalidateBootstrapSession();
      setInMemoryAccessToken("expired-token");

      let resolveRefresh!: (result: RefreshTokenExecutorResult) => void;
      const executeRefresh = vi.fn(
        () =>
          new Promise<RefreshTokenExecutorResult>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
      const onSessionRefreshed = vi.fn();
      const onSessionExpired = vi.fn();

      const refresh = createSingleFlightTokenRefresh(executeRefresh, () => ({
        onSessionRefreshed,
        onSessionExpired,
      }));

      const first = refresh();
      const second = refresh();
      expect(executeRefresh).toHaveBeenCalledTimes(1);

      resolveRefresh({ session: SAMPLE_SESSION, status: 200 });
      const [tokenA, tokenB] = await Promise.all([first, second]);

      expect(tokenA).toBe("fresh-access-token");
      expect(tokenB).toBe("fresh-access-token");
      expect(getInMemoryAccessToken()).toBe("fresh-access-token");
      expect(onSessionRefreshed).toHaveBeenCalledTimes(1);
      expect(onSessionRefreshed).toHaveBeenCalledWith(SAMPLE_SESSION);
      expect(onSessionExpired).not.toHaveBeenCalled();
    });

    it("ignores an in-flight refresh result if logout or login invalidated the epoch", async () => {
      invalidateBootstrapSession();
      setInMemoryAccessToken("initial-token");

      let resolveRefresh!: (result: RefreshTokenExecutorResult) => void;
      const executeRefresh = vi.fn(
        () =>
          new Promise<RefreshTokenExecutorResult>((resolve) => {
            resolveRefresh = resolve;
          }),
      );
      const onSessionRefreshed = vi.fn();
      const onSessionExpired = vi.fn();

      const refresh = createSingleFlightTokenRefresh(executeRefresh, () => ({
        onSessionRefreshed,
        onSessionExpired,
      }));

      const pending = refresh();
      invalidateBootstrapSession();
      setInMemoryAccessToken(null);

      resolveRefresh({ session: SAMPLE_SESSION, status: 200 });
      const result = await pending;

      expect(result).toBeNull();
      expect(getInMemoryAccessToken()).toBeNull();
      expect(onSessionRefreshed).not.toHaveBeenCalled();
      expect(onSessionExpired).not.toHaveBeenCalled();
    });

    it("preserves existing auth state on transient network/5xx errors and clears only on 401/403", async () => {
      invalidateBootstrapSession();
      setInMemoryAccessToken("existing-token");

      const onSessionRefreshed = vi.fn();
      const onSessionExpired = vi.fn();
      const handlers = () => ({ onSessionRefreshed, onSessionExpired });

      const refresh502 = createSingleFlightTokenRefresh(
        async () => ({ session: null, status: 502 }),
        handlers,
      );
      expect(await refresh502()).toBeNull();
      expect(getInMemoryAccessToken()).toBe("existing-token");
      expect(onSessionExpired).not.toHaveBeenCalled();

      const refreshNetworkErr = createSingleFlightTokenRefresh(async () => {
        throw new Error("Network offline");
      }, handlers);
      expect(await refreshNetworkErr()).toBeNull();
      expect(getInMemoryAccessToken()).toBe("existing-token");
      expect(onSessionExpired).not.toHaveBeenCalled();

      const refresh401 = createSingleFlightTokenRefresh(
        async () => ({ session: null, status: 401 }),
        handlers,
      );
      expect(await refresh401()).toBeNull();
      expect(getInMemoryAccessToken()).toBeNull();
      expect(onSessionExpired).toHaveBeenCalledTimes(1);
    });
  });

  describe("formatLocalizedApiError & parseApiError", () => {
    const tEn: TranslateFn = (key, params) => translate("EN", key, params);
    const tMy: TranslateFn = (key, params) => translate("MY", key, params);

    it("localizes canonical ApiErrorEnvelope codes in both EN and MY and extracts requestId", () => {
      const forbiddenEnvelope = {
        statusCode: 403,
        code: "INSUFFICIENT_PERMISSIONS",
        message: "Missing reports.read permission",
        requestId: "req-403-abc",
      };

      expect(extractApiErrorRequestId(forbiddenEnvelope)).toBe("req-403-abc");
      expect(formatLocalizedApiError(forbiddenEnvelope, tEn)).toBe(
        translate("EN", "apiErrors.INSUFFICIENT_PERMISSIONS"),
      );
      expect(formatLocalizedApiError(forbiddenEnvelope, tMy)).toBe(
        translate("MY", "apiErrors.INSUFFICIENT_PERMISSIONS"),
      );

      const lockedErr = new ApiClientError({
        message: "Locked",
        statusCode: 423,
        code: "ACCOUNT_LOCKED",
        requestId: "req-423-xyz",
      });
      expect(extractApiErrorRequestId(lockedErr)).toBe("req-423-xyz");
      expect(formatLocalizedApiError(lockedErr, tEn)).toBe(
        translate("EN", "apiErrors.ACCOUNT_LOCKED"),
      );
      expect(formatLocalizedApiError(lockedErr, tMy)).toBe(
        translate("MY", "apiErrors.ACCOUNT_LOCKED"),
      );
    });

    it("sanitizes raw browser TypeError: Failed to fetch, timeouts, HTML, and stack traces", () => {
      const rawFetchError = new TypeError("Failed to fetch");
      expect(parseApiError(rawFetchError).isNetworkError).toBe(true);
      expect(formatLocalizedApiError(rawFetchError, tEn)).toBe(
        translate("EN", "apiErrors.NETWORK_ERROR"),
      );
      expect(formatLocalizedApiError(rawFetchError, tMy)).toBe(
        translate("MY", "apiErrors.NETWORK_ERROR"),
      );
      expect(formatLocalizedApiError(rawFetchError, tEn)).not.toContain("Failed to fetch");

      const timeoutErr = new DOMException("Request timed out after 25000ms", "TimeoutError");
      expect(parseApiError(timeoutErr).isTimeoutError).toBe(true);
      expect(formatLocalizedApiError(timeoutErr, tEn)).toBe(
        translate("EN", "apiErrors.REQUEST_TIMEOUT"),
      );
      expect(formatLocalizedApiError(timeoutErr, tMy)).toBe(
        translate("MY", "apiErrors.REQUEST_TIMEOUT"),
      );

      const syntaxErr = new SyntaxError("Unexpected token '<' in \"<html>502</html>\"");
      expect(formatLocalizedApiError(syntaxErr, tEn)).toBe(
        translate("EN", "apiErrors.UNEXPECTED_ERROR"),
      );
      expect(formatLocalizedApiError(syntaxErr, tEn)).not.toContain("Unexpected token");

      const leakedStackErr = new Error(
        "PrismaClientKnownRequestError\n    at PrismaService.execute (/app/dist/main.js:42:9)",
      );
      expect(formatLocalizedApiError(leakedStackErr, tEn)).toBe(
        translate("EN", "apiErrors.UNEXPECTED_ERROR"),
      );
    });
  });

  describe("postAuthenticatedFormData", () => {
    it("handles non-JSON 502 and 413 HTML responses safely without throwing SyntaxError", async () => {
      setInMemoryAccessToken("staff-token");
      const tEn: TranslateFn = (key, params) => translate("EN", key, params);

      const html502Fetch: typeof fetch = async () =>
        new Response("<!DOCTYPE html><html><body>502 Bad Gateway</body></html>", {
          status: 502,
          statusText: "Bad Gateway",
          headers: {
            "content-type": "text/html",
            [REQUEST_ID_HEADER]: "gw-import-502",
          },
        });

      const formData = new FormData();
      formData.append("importType", "PRODUCTS");

      await expect(
        postAuthenticatedFormData("/api/v1/imports/excel/preview", formData, {
          baseUrl: "http://localhost:4000",
          fetchImpl: html502Fetch,
          getCsrfToken: () => "csrf-token-1",
        }),
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ApiClientError);
        expect(err).not.toBeInstanceOf(SyntaxError);
        expect(extractApiErrorRequestId(err)).toBe("gw-import-502");
        expect(formatLocalizedApiError(err, tEn)).toBe(
          translate("EN", "apiErrors.SERVICE_UNAVAILABLE"),
        );
        return true;
      });

      const html413Fetch: typeof fetch = async () =>
        new Response("<html>413 Request Entity Too Large</html>", {
          status: 413,
          statusText: "Payload Too Large",
          headers: { "content-type": "text/html" },
        });

      await expect(
        postAuthenticatedFormData("/api/v1/imports/excel/preview", formData, {
          baseUrl: "http://localhost:4000",
          fetchImpl: html413Fetch,
          getCsrfToken: () => "csrf-token-1",
        }),
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(ApiClientError);
        expect((err as ApiClientError).code).toBe("PAYLOAD_TOO_LARGE");
        expect(formatLocalizedApiError(err, tEn)).toBe(
          translate("EN", "apiErrors.PAYLOAD_TOO_LARGE"),
        );
        return true;
      });
    });

    it("attaches Authorization, x-csrf-token, x-request-id, and retries once after 401 refresh", async () => {
      setInMemoryAccessToken("expired-import-token");
      let activeCsrf = "csrf-initial";
      const attempts: Array<{
        readonly auth: string | null;
        readonly csrf: string | null;
        readonly requestId: string | null;
      }> = [];

      const mockFetch: typeof fetch = async (_url, init) => {
        const headers = new Headers(init?.headers);
        attempts.push({
          auth: headers.get("Authorization"),
          csrf: headers.get(CSRF_HEADER),
          requestId: headers.get(REQUEST_ID_HEADER),
        });

        if (attempts.length === 1) {
          return new Response(JSON.stringify({ statusCode: 401, code: "UNAUTHORIZED" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }

        return new Response(JSON.stringify({ id: "batch-1", validRows: 10, totalRows: 10 }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      };

      const onUnauthorized = vi.fn(async () => {
        setInMemoryAccessToken("fresh-import-token");
        activeCsrf = "csrf-rotated";
        return "fresh-import-token";
      });

      const result = await postAuthenticatedFormData<{
        readonly id: string;
        readonly validRows: number;
      }>("/api/v1/imports/excel/preview", new FormData(), {
        baseUrl: "http://localhost:4000",
        fetchImpl: mockFetch,
        getCsrfToken: () => activeCsrf,
        onUnauthorized,
      });

      expect(result).toEqual({ id: "batch-1", validRows: 10, totalRows: 10 });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(attempts).toHaveLength(2);
      expect(attempts[0]).toMatchObject({
        auth: "Bearer expired-import-token",
        csrf: "csrf-initial",
      });
      expect(attempts[1]).toMatchObject({
        auth: "Bearer fresh-import-token",
        csrf: "csrf-rotated",
      });
      expect(attempts[0]?.requestId).toBeTruthy();
      expect(attempts[1]?.requestId).toBe(attempts[0]?.requestId);
    });
  });
});
