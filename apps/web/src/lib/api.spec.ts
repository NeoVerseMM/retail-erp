import { describe, expect, it, vi } from "vitest";
import { invalidateBootstrapSession } from "@/providers/auth-bootstrap";
import {
  createSingleFlightTokenRefresh,
  getInMemoryAccessToken,
  normalizeApiBaseUrl,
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
});
