import type { ConfigService } from "@nestjs/config";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";
import type {
  PlatformAdminPrincipal,
  StaffTenantContext,
} from "../../../common/domain/tenant-context.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import type { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import type { UsersService } from "../application/users.service.js";
import type { UserProfileRecord } from "../domain/users.repository.js";
import { UserProfileController } from "./user-profile.controller.js";
import { ChangePasswordDto } from "./users.dto.js";

function createConfigService(overrides: Record<string, string | undefined> = {}): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key in overrides) {
        return overrides[key];
      }
      if (key === "NODE_ENV") {
        return "test";
      }
      return undefined;
    }),
  } as unknown as ConfigService;
}

function createResponseMock() {
  return {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  } as unknown as Response & {
    cookie: ReturnType<typeof vi.fn>;
    clearCookie: ReturnType<typeof vi.fn>;
  };
}

function makeStaffPrincipal(overrides?: Partial<StaffTenantContext>): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000010",
    actorId: "01930000-0000-7000-8000-000000000001",
    membershipId: "01930000-0000-7000-8000-000000000050",
    sessionKind: "PASSWORD",
    permissions: ["sales.create", "products.read"],
    requestId: "req-user-profile-test",
    ...overrides,
  };
}

function makePlatformPrincipal(
  overrides?: Partial<PlatformAdminPrincipal>,
): PlatformAdminPrincipal {
  return {
    actorType: "PLATFORM",
    audience: "retail-erp:platform",
    actorId: "01930000-0000-7000-8000-000000000099",
    requestId: "req-platform-profile-test",
    ...overrides,
  };
}

function makeProfileRecord(overrides?: Partial<UserProfileRecord>): UserProfileRecord {
  return {
    id: "01930000-0000-7000-8000-000000000001",
    email: "cashier@duwunstar.local",
    fullName: "Main Cashier",
    phone: "09250001001",
    platformRole: "NONE",
    isActive: true,
    createdAt: new Date("2026-01-10T08:00:00.000Z"),
    updatedAt: new Date("2026-02-15T12:30:00.000Z"),
    ...overrides,
  };
}

describe("UserProfileController", () => {
  describe("changePassword", () => {
    it("passes trimmed body.currentRefreshToken for native mobile STAFF when no cookie is present", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 2 }),
      } as unknown as UsersService;
      const posAccessFacade = {} as unknown as PosAccessFacade;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        posAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const req = {
        headers: { "x-client-platform": "mobile" },
        cookies: {},
      } as unknown as RequestWithContext;

      const result = await controller.changePassword(req, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "  rt-mobile-active-token-1234567890  ",
      });

      expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-mobile-active-token-1234567890",
      });
      expect(result).toEqual({ success: true, revokedOtherSessionsCount: 2 });
    });

    it("passes undefined currentRefreshToken for native mobile STAFF when body token is absent or blank", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 3 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const req = {
        headers: { "x-client-platform": "mobile" },
        cookies: {},
      } as unknown as RequestWithContext;

      await controller.changePassword(req, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "                  ",
      });

      expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: undefined,
      });
    });

    it("prefers the HttpOnly refresh cookie over body.currentRefreshToken even on mobile-header requests", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 1 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const req = {
        headers: { "x-client-platform": "mobile" },
        cookies: { staff_rt: "rt-cookie-active-token-1234567890" },
      } as unknown as RequestWithContext;

      await controller.changePassword(req, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-body-spoofed-token-1234567890",
      });

      expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-cookie-active-token-1234567890",
      });
    });

    it("ignores body.currentRefreshToken and only uses the HttpOnly refresh cookie when Origin header is present", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 1 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();

      // Browser with Origin header and NO cookie must ignore body.currentRefreshToken
      const reqWithoutCookie = {
        headers: {
          "x-client-platform": "mobile",
          origin: "https://erp.duwunstar.com",
        },
        cookies: {},
      } as unknown as RequestWithContext;

      await controller.changePassword(reqWithoutCookie, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-browser-injected-token-1234567890",
      });

      expect(usersService.changeMyPassword).toHaveBeenNthCalledWith(1, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: undefined,
      });

      // Browser with Origin header AND HttpOnly cookie uses only the cookie
      const reqWithCookie = {
        headers: {
          "x-client-platform": "mobile",
          origin: "https://erp.duwunstar.com",
        },
        cookies: { staff_rt: "rt-browser-cookie-token-1234567890" },
      } as unknown as RequestWithContext;

      await controller.changePassword(reqWithCookie, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-browser-injected-token-1234567890",
      });

      expect(usersService.changeMyPassword).toHaveBeenNthCalledWith(2, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-browser-cookie-token-1234567890",
      });
    });

    it.each([
      { headerName: "sec-fetch-site", headerValue: "same-origin" },
      { headerName: "sec-fetch-mode", headerValue: "cors" },
      { headerName: "referer", headerValue: "https://erp.duwunstar.com/settings/profile" },
    ])(
      "ignores body.currentRefreshToken when browser header $headerName is present",
      async ({ headerName, headerValue }) => {
        const usersService = {
          changeMyPassword: vi
            .fn()
            .mockResolvedValue({ success: true, revokedOtherSessionsCount: 1 }),
        } as unknown as UsersService;
        const controller = new UserProfileController(
          usersService,
          createConfigService(),
          {} as unknown as PosAccessFacade,
        );
        const principal = makeStaffPrincipal();
        const req = {
          headers: {
            "x-client-platform": "mobile",
            [headerName]: headerValue,
          },
          cookies: {},
        } as unknown as RequestWithContext;

        await controller.changePassword(req, principal, {
          currentPassword: "OldPassword#2026!",
          newPassword: "NewPassword#2026!",
          currentRefreshToken: "rt-browser-injected-token-1234567890",
        });

        expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
          currentPassword: "OldPassword#2026!",
          newPassword: "NewPassword#2026!",
          currentRefreshToken: undefined,
        });
      },
    );

    it("ignores body.currentRefreshToken when x-client-platform header is missing or non-mobile", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 1 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const req = {
        headers: {},
        cookies: {},
      } as unknown as RequestWithContext;

      await controller.changePassword(req, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-unclaimed-client-token-1234567890",
      });

      expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: undefined,
      });
    });

    it("ignores body.currentRefreshToken for PLATFORM Super-Admin even with x-client-platform: mobile", async () => {
      const usersService = {
        changeMyPassword: vi
          .fn()
          .mockResolvedValue({ success: true, revokedOtherSessionsCount: 1 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makePlatformPrincipal();
      const req = {
        headers: { "x-client-platform": "mobile" },
        cookies: {},
      } as unknown as RequestWithContext;

      await controller.changePassword(req, principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-platform-disallowed-token-1234567890",
      });

      expect(usersService.changeMyPassword).toHaveBeenCalledWith(principal, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: undefined,
      });
    });
  });

  describe("ChangePasswordDto validation", () => {
    it("accepts valid payloads with and without currentRefreshToken", async () => {
      const withoutToken = plainToInstance(ChangePasswordDto, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
      });
      expect(await validate(withoutToken)).toHaveLength(0);

      const withToken = plainToInstance(ChangePasswordDto, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "rt-valid-mobile-token-1234567890",
      });
      expect(await validate(withToken)).toHaveLength(0);
    });

    it("rejects currentRefreshToken shorter than 16 chars or longer than 512 chars", async () => {
      const tooShort = plainToInstance(ChangePasswordDto, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "short-token",
      });
      const shortErrors = await validate(tooShort);
      expect(shortErrors.some((e) => e.property === "currentRefreshToken")).toBe(true);

      const tooLong = plainToInstance(ChangePasswordDto, {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
        currentRefreshToken: "x".repeat(513),
      });
      const longErrors = await validate(tooLong);
      expect(longErrors.some((e) => e.property === "currentRefreshToken")).toBe(true);
    });
  });

  describe("profile, POS PIN, and session revocation delegations", () => {
    it("delegates getProfile to UsersService.getMyProfile and serializes timestamps", async () => {
      const profile = makeProfileRecord();
      const usersService = {
        getMyProfile: vi.fn().mockResolvedValue(profile),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();

      const result = await controller.getProfile(principal);

      expect(usersService.getMyProfile).toHaveBeenCalledWith(principal.actorId);
      expect(result).toEqual({
        id: profile.id,
        email: profile.email,
        fullName: profile.fullName,
        phone: profile.phone,
        platformRole: profile.platformRole,
        isActive: profile.isActive,
        createdAt: "2026-01-10T08:00:00.000Z",
        updatedAt: "2026-02-15T12:30:00.000Z",
      });
    });

    it("delegates updateProfile to UsersService.updateMyProfile and returns mapped profile", async () => {
      const updated = makeProfileRecord({
        fullName: "Senior Cashier",
        phone: "09451112233",
        updatedAt: new Date("2026-03-01T09:15:00.000Z"),
      });
      const usersService = {
        updateMyProfile: vi.fn().mockResolvedValue(updated),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const body = { fullName: "Senior Cashier", phone: "09451112233" };

      const result = await controller.updateProfile(principal, body);

      expect(usersService.updateMyProfile).toHaveBeenCalledWith(principal, body);
      expect(result.fullName).toBe("Senior Cashier");
      expect(result.phone).toBe("09451112233");
      expect(result.updatedAt).toBe("2026-03-01T09:15:00.000Z");
    });

    it("delegates setMyPosPin to PosAccessFacade.setMyPosPin", async () => {
      const pinStatus = {
        membershipId: "01930000-0000-7000-8000-000000000050",
        pinSetAt: "2026-03-01T10:00:00.000Z",
      };
      const posAccessFacade = {
        setMyPosPin: vi.fn().mockResolvedValue(pinStatus),
      } as unknown as PosAccessFacade;
      const controller = new UserProfileController(
        {} as unknown as UsersService,
        createConfigService(),
        posAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const body = { currentPassword: "CurrentPassword#2026!", pin: "482910" };

      const result = await controller.setMyPosPin(principal, body);

      expect(posAccessFacade.setMyPosPin).toHaveBeenCalledWith(principal, body);
      expect(result).toEqual(pinStatus);
    });

    it("delegates revokeAllSessions to UsersService.revokeAllSessions and clears auth cookies", async () => {
      const usersService = {
        revokeAllSessions: vi.fn().mockResolvedValue({ success: true, revokedSessionsCount: 4 }),
      } as unknown as UsersService;
      const controller = new UserProfileController(
        usersService,
        createConfigService(),
        {} as unknown as PosAccessFacade,
      );
      const principal = makeStaffPrincipal();
      const res = createResponseMock();

      const result = await controller.revokeAllSessions(principal, res);

      expect(usersService.revokeAllSessions).toHaveBeenCalledWith(principal);
      expect(res.clearCookie).toHaveBeenCalledTimes(2);
      expect(res.clearCookie).toHaveBeenNthCalledWith(1, "staff_rt", {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        path: "/",
      });
      expect(res.clearCookie).toHaveBeenNthCalledWith(2, "csrf_token", {
        httpOnly: false,
        secure: false,
        sameSite: "lax",
        path: "/",
      });
      expect(result).toEqual({ success: true, revokedSessionsCount: 4 });
    });
  });
});
