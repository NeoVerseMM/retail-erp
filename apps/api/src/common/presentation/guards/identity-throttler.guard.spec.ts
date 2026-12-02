import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { extractIdentityTracker, IdentityThrottlerGuard } from "./identity-throttler.guard.js";
import { RateLimitExceededException, type ThrottleOverrides } from "./throttle.decorator.js";

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

describe("extractIdentityTracker", () => {
  it("tracks /users/me/change-password by JWT sub across token refreshes and falls back safely when malformed", () => {
    const token1 = makeFakeJwt({ sub: "user-001", iat: 1000 });
    const token2 = makeFakeJwt({ sub: "user-001", iat: 2000 });
    const reqJwt1 = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: `Bearer ${token1}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqJwt2 = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: `Bearer ${token2}` },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;
    const reqWithBearer = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: "Bearer token-abc-123" },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;

    const reqWithOtherBearer = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: { authorization: "Bearer token-xyz-789" },
      ip: "127.0.0.1",
      body: {},
    } as unknown as Request;

    const reqWithoutBearer = {
      originalUrl: "/api/v1/users/me/change-password",
      headers: {},
      ip: "203.0.113.42",
    } as unknown as Request;

    expect(extractIdentityTracker(reqJwt1)).toBe("change-password-sub:user-001");
    expect(extractIdentityTracker(reqJwt2)).toBe("change-password-sub:user-001");

    const trackerA = extractIdentityTracker(reqWithBearer);
    const trackerB = extractIdentityTracker(reqWithOtherBearer);
    const trackerIp = extractIdentityTracker(reqWithoutBearer);

    expect(trackerA).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(trackerB).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(trackerA).not.toBe(trackerB);
    expect(trackerIp).toMatch(/^change-password-ip:[0-9a-f]{16}$/);
  });

  it("tracks /users/me/pos-pin by JWT sub across refreshes and falls back safely", () => {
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
    const reqMalformed = {
      originalUrl: "/api/v1/users/me/pos-pin",
      headers: { authorization: "Bearer not-a-jwt" },
      ip: "127.0.0.1",
    } as unknown as Request;
    const reqNoAuth = {
      originalUrl: "/api/v1/users/me/pos-pin",
      headers: {},
      ip: "198.51.100.7",
    } as unknown as Request;

    expect(extractIdentityTracker(req1)).toBe("pos-pin-sub:user-pin-1");
    expect(extractIdentityTracker(req2)).toBe("pos-pin-sub:user-pin-1");
    expect(extractIdentityTracker(reqMalformed)).toMatch(/^pos-pin-actor:[0-9a-f]{16}$/);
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

  it("enforces per-route default and identity throttle limits and throws RateLimitExceededException", () => {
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

    expect(guard.canActivate(makeCtx("10.0.0.1"))).toBe(true);
    expect(guard.canActivate(makeCtx("10.0.0.2"))).toBe(true);
    expect(() => guard.canActivate(makeCtx("10.0.0.3"))).toThrow(RateLimitExceededException);
    expect(headers["Retry-After"]).toBeDefined();
  });
});
