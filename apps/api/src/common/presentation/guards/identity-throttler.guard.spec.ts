import type { Request } from "express";
import { describe, expect, it } from "vitest";
import { extractIdentityTracker } from "./identity-throttler.guard.js";

describe("extractIdentityTracker", () => {
  it("tracks /users/me/change-password per Bearer token hash and falls back to IP hash", () => {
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

    const trackerA = extractIdentityTracker(reqWithBearer);
    const trackerB = extractIdentityTracker(reqWithOtherBearer);
    const trackerIp = extractIdentityTracker(reqWithoutBearer);

    expect(trackerA).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(trackerB).toMatch(/^change-password-actor:[0-9a-f]{16}$/);
    expect(trackerA).not.toBe(trackerB);
    expect(trackerIp).toMatch(/^change-password-ip:[0-9a-f]{16}$/);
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
