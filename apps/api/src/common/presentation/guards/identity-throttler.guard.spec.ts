import { createHmac } from "node:crypto";
import type { ExecutionContext } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { describe, expect, it, vi } from "vitest";
import type { RedisRateLimitStore } from "../../infrastructure/security/redis-rate-limit.store.js";
import {
  extractIdentityTracker,
  IdentityThrottlerGuard,
  MAX_TRACKED_BUCKETS,
} from "./identity-throttler.guard.js";
import { RateLimitExceededException, type ThrottleOverrides } from "./throttle.decorator.js";

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

function makeSignedHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(`${header}.${body}`, "utf8").digest("base64url");
  return `${header}.${body}.${sig}`;
}

describe("extractIdentityTracker", () => {
  it("tracks /users/me/change-password by hashed Authorization header without trusting unverified JWT claims", () => {
    const forgedJwt1 = makeFakeJwt({ sub: "victim-user-001", iat: 1000 });
    const forgedJwt2 = makeFakeJwt({ sub: "victim-user-001", iat: 2000 });

    const reqJwt1 = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: `Bearer ${forgedJwt1}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqJwt1Repeat = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: `Bearer ${forgedJwt1}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqJwt2 = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: `Bearer ${forgedJwt2}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqWithoutBearer = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: {},
      ip: "203.0.113.42",
    } as unknown as Request;

    const tracker1 = extractIdentityTracker(reqJwt1);
    const tracker1Repeat = extractIdentityTracker(reqJwt1Repeat);
    const tracker2 = extractIdentityTracker(reqJwt2);
    const trackerIp = extractIdentityTracker(reqWithoutBearer);

    expect(tracker1).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(tracker1).toBe(tracker1Repeat);
    expect(tracker2).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(tracker1).not.toBe(tracker2);
    expect(trackerIp).toMatch(/^change-password-ip:[0-9a-f]{16}$/);
  });

  it("tracks /users/me/pos-pin by hashed Authorization header and falls back to IP when absent", () => {
    const token1 = makeFakeJwt({ sub: "user-pin-1", jti: "a" });
    const token2 = makeFakeJwt({ sub: "user-pin-1", jti: "b" });
    const req1 = {
      originalUrl: "/api/v1/users/me/pos-pin",
      headers: { authorization: `Bearer ${token1}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const req2 = {
      originalUrl: "/api/v1/users/me/pos-pin",
      headers: { authorization: `Bearer ${token2}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqNoAuth = {
      originalUrl: "/api/v1/users/me/pos-pin",
      headers: {},
      ip: "198.51.100.7",
    } as unknown as Request;

    const tracker1 = extractIdentityTracker(req1);
    const tracker2 = extractIdentityTracker(req2);
    expect(tracker1).toMatch(/^pos-pin-actor:[0-9a-f]{16}$/);
    expect(tracker2).toMatch(/^pos-pin-actor:[0-9a-f]{16}$/);
    expect(tracker1).not.toBe(tracker2);
    expect(extractIdentityTracker(reqNoAuth)).toMatch(/^pos-pin-ip:[0-9a-f]{16}$/);
  });

  it("tracks staff PIN login, PIN roster, manager approvals, and discount override approverMembershipId", () => {
    const pinLoginReq = {
      originalUrl: "/api/v1/auth/staff/pin-login",
      headers: {},
      body: {
        domainCode: " duwunstar ",
        membershipId: " 01930000-0000-7000-8000-000000000111 ",
      },
    } as unknown as Request;

    const pinRosterReq = {
      originalUrl: "/api/v1/auth/staff/pin-roster",
      headers: {},
      body: {
        domainCode: " duwunstar ",
        terminalId: " 01930000-0000-7000-8000-000000000222 ",
      },
    } as unknown as Request;

    const approvalReq = {
      originalUrl: "/api/v1/approvals",
      headers: {},
      body: {
        approverMembershipId: " 01930000-0000-7000-8000-000000000333 ",
      },
    } as unknown as Request;

    const discountOverridePinReq = {
      originalUrl: "/api/v1/sales/discount-overrides",
      headers: {},
      body: {
        approverMembershipId: " 01930000-0000-7000-8000-000000000444 ",
      },
    } as unknown as Request;

    expect(extractIdentityTracker(pinLoginReq)).toBe(
      "pin:DUWUNSTAR:01930000-0000-7000-8000-000000000111",
    );
    expect(extractIdentityTracker(pinRosterReq)).toBe(
      "pin-roster:DUWUNSTAR:01930000-0000-7000-8000-000000000222",
    );
    expect(extractIdentityTracker(approvalReq)).toBe(
      "approval:01930000-0000-7000-8000-000000000333",
    );
    expect(extractIdentityTracker(discountOverridePinReq)).toBe(
      "override:01930000-0000-7000-8000-000000000444",
    );
  });

  it("tracks staff login by (domainCode, email) and portal login by (tenantCode, phone)", () => {
    const staffReq = {
      originalUrl: "/api/v1/auth/staff/login",
      headers: {},
      body: { domainCode: " duwunstar ", email: " Owner@Duwun-Star.local " },
    } as unknown as Request;

    const platformReq = {
      originalUrl: "/api/v1/auth/staff/login",
      headers: {},
      body: { email: "SuperAdmin@Retail-Erp.local", surface: "platform" },
    } as unknown as Request;

    const portalReq = {
      originalUrl: "/api/v1/auth/portal/login",
      headers: {},
      body: { tenantCode: " duwunstar ", phone: " 09-250 (000) 001 " },
    } as unknown as Request;

    expect(extractIdentityTracker(staffReq)).toBe("staff:DUWUNSTAR:owner@duwun-star.local");
    expect(extractIdentityTracker(platformReq)).toBe("staff:superadmin@retail-erp.local");
    expect(extractIdentityTracker(portalReq)).toBe("portal:DUWUNSTAR:09250000001");
  });

  it("binds verified HS256 rotated access tokens to the same sub hash while keeping forged tokens isolated", () => {
    const jwtSecret = "unit-test-jwt-secret-at-least-32-chars!!";
    const validJwt1 = makeSignedHs256Jwt(
      { sub: "user-rot-1", jti: "jti-1", exp: Math.floor(Date.now() / 1000) + 900 },
      jwtSecret,
    );
    const validJwt2 = makeSignedHs256Jwt(
      { sub: "user-rot-1", jti: "jti-2", exp: Math.floor(Date.now() / 1000) + 900 },
      jwtSecret,
    );
    const forgedJwt = makeFakeJwt({ sub: "user-rot-1", jti: "forged" });

    const req1 = {
      originalUrl: "/api/v1/users/me/mfa/confirm",
      method: "POST",
      headers: { authorization: `Bearer ${validJwt1}` },
    } as unknown as Request;
    const req2 = {
      originalUrl: "/api/v1/users/me/mfa/confirm",
      method: "POST",
      headers: { authorization: `Bearer ${validJwt2}` },
    } as unknown as Request;
    const reqForged = {
      originalUrl: "/api/v1/users/me/mfa/confirm",
      method: "POST",
      headers: { authorization: `Bearer ${forgedJwt}` },
    } as unknown as Request;
    const refreshReq = {
      originalUrl: "/api/v1/auth/refresh",
      method: "POST",
      headers: {},
      cookies: { "__Host-staff_rt": "rt-opaque-secret-token" },
      body: {},
    } as unknown as Request;

    const t1 = extractIdentityTracker(req1, jwtSecret);
    const t2 = extractIdentityTracker(req2, jwtSecret);
    const tForged = extractIdentityTracker(reqForged, jwtSecret);

    expect(t1).toMatch(/^mfa-confirm-actor:[0-9a-f]{16}$/);
    expect(t1).toBe(t2);
    expect(tForged).not.toBe(t1);
    expect(extractIdentityTracker(refreshReq, jwtSecret)).toMatch(/^refresh:[0-9a-f]{16}$/);
  });

  it("ignores non-identity endpoints", () => {
    const req = {
      originalUrl: "/api/v1/users/me/profile",
      headers: { authorization: "Bearer token-abc-123" },
      body: { fullName: "Owner" },
    } as unknown as Request;

    expect(extractIdentityTracker(req)).toBeUndefined();
  });
});

describe("IdentityThrottlerGuard", () => {
  function createHttpContext(req: Partial<Request>, headers: Record<string, string>) {
    class TestController {
      handle(): void {}
    }
    const res = {
      setHeader(name: string, value: string): void {
        headers[name] = value;
      },
    };
    return {
      getType: () => "http",
      getClass: () => TestController,
      getHandler: () => TestController.prototype.handle,
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;
  }

  it("enforces per-route default and identity throttle limits and throws RateLimitExceededException", async () => {
    const overrides: ThrottleOverrides = {
      default: { limit: 10, ttl: 60_000 },
      identity: { limit: 2, ttl: 60_000 },
    };
    const reflector = {
      getAllAndOverride: () => overrides,
    } as unknown as Reflector;

    const guard = new IdentityThrottlerGuard(reflector);
    const headers: Record<string, string> = {};

    const makeCtx = (ip: string) =>
      createHttpContext(
        {
          originalUrl: "/api/v1/auth/staff/login",
          ip,
          headers: {},
          body: { domainCode: "DUWUNSTAR", email: "owner@duwunstar.local" },
        },
        headers,
      );

    await expect(guard.canActivate(makeCtx("10.0.0.1"))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx("10.0.0.2"))).resolves.toBe(true);
    await expect(guard.canActivate(makeCtx("10.0.0.3"))).rejects.toThrow(
      RateLimitExceededException,
    );
    expect(headers["Retry-After"]).toBeDefined();
  });

  it("isolates default and identity buckets and preserves active throttled buckets on eviction", async () => {
    const overrides: ThrottleOverrides = {
      default: { limit: 2, ttl: 60_000 },
      identity: { limit: 2, ttl: 60_000 },
    };
    const reflector = {
      getAllAndOverride: () => overrides,
    } as unknown as Reflector;

    const guard = new IdentityThrottlerGuard(reflector);
    const headers: Record<string, string> = {};

    const makeLoginCtx = (ip: string, email: string) =>
      createHttpContext(
        {
          originalUrl: "/api/v1/auth/staff/login",
          ip,
          headers: {},
          body: { domainCode: "DUWUNSTAR", email },
        },
        headers,
      );

    const makePublicCtx = (ip: string) =>
      createHttpContext(
        {
          originalUrl: "/api/v1/branches",
          ip,
          headers: {},
        },
        headers,
      );

    // Exhaust identity bucket for victim@duwunstar.local (now throttled: count=3 > limit=2)
    await expect(
      guard.canActivate(makeLoginCtx("10.0.0.1", "victim@duwunstar.local")),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(makeLoginCtx("10.0.0.2", "victim@duwunstar.local")),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(makeLoginCtx("10.0.0.3", "victim@duwunstar.local")),
    ).rejects.toThrow(RateLimitExceededException);

    // Exhaust default bucket for attacker IP 192.0.2.99 (throttled: count=3 > limit=2)
    await expect(guard.canActivate(makePublicCtx("192.0.2.99"))).resolves.toBe(true);
    await expect(guard.canActivate(makePublicCtx("192.0.2.99"))).resolves.toBe(true);
    await expect(guard.canActivate(makePublicCtx("192.0.2.99"))).rejects.toThrow(
      RateLimitExceededException,
    );

    // Flood defaultBuckets beyond MAX_TRACKED_BUCKETS with single-hit spoofed IPs
    for (let i = 0; i < MAX_TRACKED_BUCKETS + 5; i += 1) {
      await guard.canActivate(makePublicCtx(`10.1.${Math.floor(i / 256)}.${i % 256}`));
    }

    // Both the throttled default bucket and throttled identity bucket must still reject
    await expect(guard.canActivate(makePublicCtx("192.0.2.99"))).rejects.toThrow(
      RateLimitExceededException,
    );
    await expect(
      guard.canActivate(makeLoginCtx("10.0.0.4", "victim@duwunstar.local")),
    ).rejects.toThrow(RateLimitExceededException);
  });

  it("uses RedisRateLimitStore with rl: prefix when available and falls back to memory when Redis returns null", async () => {
    const overrides: ThrottleOverrides = {
      default: { limit: 2, ttl: 60_000 },
      identity: { limit: 2, ttl: 60_000 },
    };
    const reflector = {
      getAllAndOverride: () => overrides,
    } as unknown as Reflector;

    const consume = vi
      .fn<RedisRateLimitStore["consume"]>()
      .mockResolvedValueOnce({ count: 3, resetAt: Date.now() + 30_000 })
      .mockResolvedValue(null);

    const mockRedisStore = { consume } as unknown as RedisRateLimitStore;
    const mockConfig = {
      get: () => "redis://127.0.0.1:6379",
    } as unknown as ConfigService;

    const guard = new IdentityThrottlerGuard(reflector, mockConfig, mockRedisStore);
    const headers: Record<string, string> = {};

    const ctx = createHttpContext(
      {
        originalUrl: "/api/v1/branches",
        ip: "10.0.0.10",
        headers: {},
      },
      headers,
    );

    // First hit uses Redis result (count=3 > limit=2 -> throttled)
    await expect(guard.canActivate(ctx)).rejects.toThrow(RateLimitExceededException);
    expect(consume).toHaveBeenCalledWith(
      "rl:default:TestController:handle:10.0.0.10",
      60_000,
      expect.any(Number),
    );

    // Subsequent hits fail open to in-memory buckets when Redis returns null
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    await expect(guard.canActivate(ctx)).rejects.toThrow(RateLimitExceededException);
  });

  it("exempts /api/v1/health and /api/v1/health/ready liveness/readiness probes from throttling", async () => {
    const overrides: ThrottleOverrides = {
      default: { limit: 1, ttl: 60_000 },
      identity: { limit: 1, ttl: 60_000 },
    };
    const reflector = {
      getAllAndOverride: () => overrides,
    } as unknown as Reflector;
    const consume = vi.fn<RedisRateLimitStore["consume"]>();
    const guard = new IdentityThrottlerGuard(reflector, undefined, {
      consume,
    } as unknown as RedisRateLimitStore);

    const headers: Record<string, string> = {};
    for (let i = 0; i < 10; i += 1) {
      await expect(
        guard.canActivate(
          createHttpContext(
            { originalUrl: "/api/v1/health", ip: "10.0.0.5", headers: {} },
            headers,
          ),
        ),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(
          createHttpContext(
            { originalUrl: "/api/v1/health/ready", ip: "10.0.0.5", headers: {} },
            headers,
          ),
        ),
      ).resolves.toBe(true);
    }
    expect(consume).not.toHaveBeenCalled();
  });
});
