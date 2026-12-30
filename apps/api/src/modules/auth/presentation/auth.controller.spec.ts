import type { ConfigService } from "@nestjs/config";
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import type { AuthService, AuthSessionResult } from "../application/auth.service.js";
import { AuthController } from "./auth.controller.js";

function createConfigService(): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === "NODE_ENV") return "test";
      return undefined;
    }),
  } as unknown as ConfigService;
}

function createResponseMock() {
  return {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  } as unknown as Response & { cookie: ReturnType<typeof vi.fn>; clearCookie: ReturnType<typeof vi.fn> };
}

function makeStaffSession(overrides?: Partial<AuthSessionResult>): AuthSessionResult {
  return {
    accessToken: "jwt-access-token",
    refreshToken: "rt-secret-refresh-token-1234567890",
    csrfToken: "csrf-token-value",
    refreshCookieMaxAgeMs: 604_800_000,
    expiresInSeconds: 900,
    audience: "retail-erp:staff",
    actorType: "STAFF",
    user: {
      id: "01930000-0000-7000-8000-000000000001",
      email: "cashier@duwunstar.local",
      fullName: "Main Cashier",
      platformRole: "NONE",
    },
    tenant: {
      id: "01930000-0000-7000-8000-000000000010",
      slug: "duwun-star",
      domainCode: "DUWUNSTAR",
      name: "Duwun Star Electronic Shop",
      nameSecondary: null,
      status: "ACTIVE",
      workspaceMode: "LIVE",
      organizationGroupSlug: null,
      defaultCurrency: "MMK",
      currencyScale: 0,
      timezone: "Asia/Yangon",
    },
    customer: null,
    branchId: "01930000-0000-7000-8000-000000000020",
    allowedBranchIds: ["01930000-0000-7000-8000-000000000020"],
    maxDiscountPercent: "10.00",
    sessionKind: "PASSWORD",
    memberships: [],
    permissions: ["sales.create", "products.read"],
    ...overrides,
  };
}

describe("AuthController — Mobile Native Staff Auth (ADR-0026)", () => {
  it("returns JSON refreshToken without cookies for native mobile STAFF login", async () => {
    const authService = {
      staffLogin: vi.fn().mockResolvedValue(makeStaffSession()),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        email: "cashier@duwunstar.local",
        password: "StrongPassword123!",
        surface: "staff",
      },
      res,
    );

    expect(result.refreshToken).toBe("rt-secret-refresh-token-1234567890");
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it("omits JSON refreshToken and sets HttpOnly cookies when Origin header is present (browser defense)", async () => {
    const authService = {
      staffLogin: vi.fn().mockResolvedValue(makeStaffSession()),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: {
        "x-client-platform": "mobile",
        origin: "https://erp.duwunstar.com",
      },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        email: "cashier@duwunstar.local",
        password: "StrongPassword123!",
        surface: "staff",
      },
      res,
    );

    expect(result.refreshToken).toBeUndefined();
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it("never returns JSON refreshToken for PLATFORM Super-Admin even with x-client-platform: mobile", async () => {
    const authService = {
      staffLogin: vi.fn().mockResolvedValue(
        makeStaffSession({
          actorType: "PLATFORM",
          audience: "retail-erp:platform",
          tenant: null,
        }),
      ),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffLogin(
      req,
      {
        email: "superadmin@duwunstar.local",
        password: "StrongPassword123!",
        surface: "platform",
        mfaCode: "123456",
      },
      res,
    );

    expect(result.refreshToken).toBeUndefined();
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it("rotates and returns JSON refreshToken for native mobile STAFF refresh without cookies", async () => {
    const authService = {
      refreshSession: vi.fn().mockResolvedValue(
        makeStaffSession({
          accessToken: "jwt-access-rotated",
          refreshToken: "rt-rotated-refresh-token-1234567890",
        }),
      ),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.refresh(req, res, {
      refreshToken: "rt-secret-refresh-token-1234567890",
    });

    expect(result.accessToken).toBe("jwt-access-rotated");
    expect(result.refreshToken).toBe("rt-rotated-refresh-token-1234567890");
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it("returns JSON refreshToken without cookies for native mobile STAFF PIN login", async () => {
    const authService = {
      staffPinLogin: vi.fn().mockResolvedValue(
        makeStaffSession({
          sessionKind: "POS_PIN",
          terminalId: "01930000-0000-7000-8000-000000000030",
          cashDrawerId: "01930000-0000-7000-8000-000000000040",
        }),
      ),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffPinLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        terminalId: "01930000-0000-7000-8000-000000000030",
        deviceToken: "pos-device-secret-token-1234567890",
        membershipId: "01930000-0000-7000-8000-000000000050",
        pin: "482910",
      },
      res,
    );

    expect(authService.staffPinLogin).toHaveBeenCalledWith({
      domainCode: "DUWUNSTAR",
      terminalId: "01930000-0000-7000-8000-000000000030",
      deviceToken: "pos-device-secret-token-1234567890",
      membershipId: "01930000-0000-7000-8000-000000000050",
      pin: "482910",
    });
    expect(result.refreshToken).toBe("rt-secret-refresh-token-1234567890");
    expect(result.sessionKind).toBe("POS_PIN");
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it("omits JSON refreshToken and sets HttpOnly cookies for STAFF PIN login when Origin header is present", async () => {
    const authService = {
      staffPinLogin: vi.fn().mockResolvedValue(
        makeStaffSession({
          sessionKind: "POS_PIN",
          terminalId: "01930000-0000-7000-8000-000000000030",
          cashDrawerId: "01930000-0000-7000-8000-000000000040",
        }),
      ),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: {
        "x-client-platform": "mobile",
        origin: "https://erp.duwunstar.com",
      },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffPinLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        terminalId: "01930000-0000-7000-8000-000000000030",
        deviceToken: "pos-device-secret-token-1234567890",
        membershipId: "01930000-0000-7000-8000-000000000050",
        pin: "482910",
      },
      res,
    );

    expect(result.refreshToken).toBeUndefined();
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it("does not set pos device cookie for native mobile STAFF PIN roster requests", async () => {
    const roster = [
      {
        membershipId: "01930000-0000-7000-8000-000000000050",
        userId: "01930000-0000-7000-8000-000000000001",
        displayName: "Main Cashier",
      },
    ];
    const authService = {
      getPinRoster: vi.fn().mockResolvedValue(roster),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.getPinRoster(
      req,
      {
        domainCode: "DUWUNSTAR",
        terminalId: "01930000-0000-7000-8000-000000000030",
        deviceToken: "pos-device-secret-token-1234567890",
      },
      res,
    );

    expect(authService.getPinRoster).toHaveBeenCalledWith({
      domainCode: "DUWUNSTAR",
      terminalId: "01930000-0000-7000-8000-000000000030",
      deviceToken: "pos-device-secret-token-1234567890",
    });
    expect(result).toEqual(roster);
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it("sets HttpOnly pos device cookie for browser STAFF PIN roster requests when deviceToken is sent in body", async () => {
    const roster = [
      {
        membershipId: "01930000-0000-7000-8000-000000000050",
        userId: "01930000-0000-7000-8000-000000000001",
        displayName: "Main Cashier",
      },
    ];
    const authService = {
      getPinRoster: vi.fn().mockResolvedValue(roster),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: {
        "x-client-platform": "mobile",
        origin: "https://erp.duwunstar.com",
      },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.getPinRoster(
      req,
      {
        domainCode: "DUWUNSTAR",
        terminalId: "01930000-0000-7000-8000-000000000030",
        deviceToken: "pos-device-secret-token-1234567890",
      },
      res,
    );

    expect(result).toEqual(roster);
    expect(res.cookie).toHaveBeenCalledTimes(1);
    expect(res.cookie).toHaveBeenCalledWith(
      "pos_dt",
      "pos-device-secret-token-1234567890",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "strict",
        path: "/",
      }),
    );
  });

  it("omits JSON refreshToken for cookie-sourced STAFF PIN login even with x-client-platform: mobile", async () => {
    const authService = {
      staffPinLogin: vi.fn().mockResolvedValue(
        makeStaffSession({
          sessionKind: "POS_PIN",
          terminalId: "01930000-0000-7000-8000-000000000030",
          cashDrawerId: "01930000-0000-7000-8000-000000000040",
        }),
      ),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: { "x-client-platform": "mobile" },
      cookies: { pos_dt: "cookie-bound-device-token-1234567890" },
    } as unknown as RequestWithContext;

    const result = await controller.staffPinLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        terminalId: "01930000-0000-7000-8000-000000000030",
        membershipId: "01930000-0000-7000-8000-000000000050",
        pin: "482910",
      },
      res,
    );

    expect(result.refreshToken).toBeUndefined();
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });

  it("omits JSON refreshToken when browser Sec-Fetch-Site or Referer headers are present", async () => {
    const authService = {
      staffLogin: vi.fn().mockResolvedValue(makeStaffSession()),
    } as unknown as AuthService;
    const controller = new AuthController(authService, createConfigService());
    const res = createResponseMock();
    const req = {
      headers: {
        "x-client-platform": "mobile",
        "sec-fetch-site": "same-origin",
      },
      cookies: {},
    } as unknown as RequestWithContext;

    const result = await controller.staffLogin(
      req,
      {
        domainCode: "DUWUNSTAR",
        email: "cashier@duwunstar.com",
        password: "Password#2026!",
        surface: "staff",
      },
      res,
    );

    expect(result.refreshToken).toBeUndefined();
    expect(res.cookie).toHaveBeenCalledTimes(2);
  });
});
