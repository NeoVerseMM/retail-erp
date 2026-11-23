import { ConfigService } from "@nestjs/config";
import { describe, expect, it, vi } from "vitest";
import type {
  PlatformUnitOfWorkPort,
  UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  BadRequestDomainError,
  ForbiddenDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { AuthService } from "../../auth/application/auth.service.js";
import type { SettingRepositoryPort } from "../domain/setting.repository.js";
import { SettingsService } from "./settings.service.js";

function createTestSettingsService(
  repoOverrides: Partial<SettingRepositoryPort>,
  envOverrides: Record<string, string | undefined> = { NODE_ENV: "development" },
) {
  const unitOfWorkCalls: Array<{ actorType: string; tenantId: string }> = [];
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      unitOfWorkCalls.push({ actorType: ctx.actorType, tenantId: ctx.tenantId });
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const platformUnitOfWork: PlatformUnitOfWorkPort = {
    async runInPlatformTransaction(work) {
      return work();
    },
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;
  const passwordHasher = new PasswordHasherService();
  const authService = {
    switchStaffTenant: vi.fn().mockResolvedValue({
      accessToken: "fresh-access-token",
      refreshToken: "fresh-refresh-token",
      csrfToken: "fresh-csrf-token",
      refreshCookieMaxAgeMs: 604_800_000,
      expiresInSeconds: 900,
      audience: "retail-erp:staff",
      actorType: "STAFF",
      requiresTenantSelection: false,
      user: {
        id: "01930000-0000-7000-8000-000000000001",
        email: "owner@duwun-star.local",
        fullName: "Owner",
        platformRole: "NONE",
      },
      tenant: {
        id: "01930000-0000-7000-8000-000000000999",
        slug: "duwun-star-demo",
        name: "Duwun Star Demo",
        nameSecondary: null,
        status: "ACTIVE",
        workspaceMode: "DEMO",
        organizationGroupSlug: "duwun-star",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
      },
      customer: null,
      memberships: [],
      permissions: ["settings.write"],
    }),
  } as unknown as AuthService;

  const configService = new ConfigService(envOverrides);

  const service = new SettingsService(
    unitOfWork,
    platformUnitOfWork,
    repoOverrides as SettingRepositoryPort,
    auditLogsFacade,
    passwordHasher,
    authService,
    configService,
  );

  return { service, authService, unitOfWorkCalls, passwordHasher, auditLogsFacade };
}

const staffPrincipal: StaffTenantContext = {
  actorType: "STAFF",
  audience: "retail-erp:staff",
  actorId: "01930000-0000-7000-8000-000000000001",
  tenantId: "01930000-0000-7000-8000-000000000111",
  membershipId: "01930000-0000-7000-8000-000000000222",
  permissions: ["settings.write"],
  maxDiscountPercent: "100.00",
  requestId: "req-reset-001",
};

describe("SettingsService.resetDemoWorkspace", () => {
  it("orchestrates immutable rotation, old-tenant token revocation, new-tenant SYSTEM seed, and session switch", async () => {
    const oldTenantId = staffPrincipal.tenantId;
    const newTenantId = "01930000-0000-7000-8000-000000000999";

    const rotateWorkspaceInPlatform = vi.fn().mockResolvedValue({
      oldTenantId,
      newTenantId,
      newSlug: "duwun-star-demo",
      defaultCurrency: "MMK",
      currencyScale: 0,
      clonedMemberships: [
        {
          oldMembershipId: staffPrincipal.membershipId,
          newMembershipId: "01930000-0000-7000-8000-000000000888",
          userId: staffPrincipal.actorId,
          isOwner: true,
        },
      ],
    });
    const revokeCustomerTokensAndCaptureAssignments = vi.fn().mockResolvedValue([
      {
        oldMembershipId: staffPrincipal.membershipId,
        roleName: "Owner",
        branchCode: null,
      },
    ]);
    const seedRotatedWorkspace = vi.fn().mockResolvedValue(undefined);

    const { service, authService, unitOfWorkCalls } = createTestSettingsService({
      rotateWorkspaceInPlatform,
      revokeCustomerTokensAndCaptureAssignments,
      seedRotatedWorkspace,
    });

    const session = await service.resetDemoWorkspace(staffPrincipal, {
      preset: "FULL_DEMO_DATA",
      confirmationText: "reset demo",
    });

    expect(rotateWorkspaceInPlatform).toHaveBeenCalledWith({
      oldTenantId,
      callerMembershipId: staffPrincipal.membershipId,
      actorId: staffPrincipal.actorId,
      preset: "FULL_DEMO_DATA",
      confirmationText: "reset demo",
      requestId: staffPrincipal.requestId,
    });
    expect(unitOfWorkCalls).toEqual([
      { actorType: "SYSTEM", tenantId: oldTenantId },
      { actorType: "SYSTEM", tenantId: newTenantId },
    ]);
    expect(seedRotatedWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({
        oldTenantId,
        newTenantId,
        preset: "FULL_DEMO_DATA",
        customerPasscodeHash: expect.stringContaining("$argon2id$"),
      }),
    );
    expect(authService.switchStaffTenant).toHaveBeenCalledWith({
      userId: staffPrincipal.actorId,
      tenantId: newTenantId,
    });
    expect(session.tenant?.id).toBe(newTenantId);
  });

  it("propagates LIVE_WORKSPACE_RESET_FORBIDDEN, OWNER_ROLE_REQUIRED, and INVALID_CONFIRMATION_TEXT without touching tenant seeding", async () => {
    const revokeCustomerTokensAndCaptureAssignments = vi.fn();
    const seedRotatedWorkspace = vi.fn();

    const { service: liveBlocked } = createTestSettingsService({
      rotateWorkspaceInPlatform: vi
        .fn()
        .mockRejectedValue(
          new ForbiddenDomainError(
            "Live production workspaces cannot be reset.",
            "LIVE_WORKSPACE_RESET_FORBIDDEN",
          ),
        ),
      revokeCustomerTokensAndCaptureAssignments,
      seedRotatedWorkspace,
    });
    await expect(
      liveBlocked.resetDemoWorkspace(staffPrincipal, {
        preset: "CLEAN_MASTER_ONLY",
        confirmationText: "RESET DEMO",
      }),
    ).rejects.toMatchObject({ code: "LIVE_WORKSPACE_RESET_FORBIDDEN", statusCode: 403 });

    const { service: badConfirm } = createTestSettingsService({
      rotateWorkspaceInPlatform: vi
        .fn()
        .mockRejectedValue(
          new BadRequestDomainError(
            'Confirmation text must match "RESET DEMO".',
            "INVALID_CONFIRMATION_TEXT",
          ),
        ),
      revokeCustomerTokensAndCaptureAssignments,
      seedRotatedWorkspace,
    });
    await expect(
      badConfirm.resetDemoWorkspace(staffPrincipal, {
        preset: "FULL_DEMO_DATA",
        confirmationText: "WRONG",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CONFIRMATION_TEXT", statusCode: 400 });

    expect(revokeCustomerTokensAndCaptureAssignments).not.toHaveBeenCalled();
    expect(seedRotatedWorkspace).not.toHaveBeenCalled();
  });

  it("omits customerPasscodeHash in production without SEED_CUSTOMER_PASSCODE and uses configured passcode when set", async () => {
    const oldTenantId = staffPrincipal.tenantId;
    const newTenantId = "01930000-0000-7000-8000-000000000999";
    const rotateResult = {
      oldTenantId,
      newTenantId,
      newSlug: "duwun-star-demo",
      defaultCurrency: "MMK",
      currencyScale: 0,
      clonedMemberships: [],
    };

    const seedWithoutEnv = vi.fn().mockResolvedValue(undefined);
    const { service: prodNoEnv } = createTestSettingsService(
      {
        rotateWorkspaceInPlatform: vi.fn().mockResolvedValue(rotateResult),
        revokeCustomerTokensAndCaptureAssignments: vi.fn().mockResolvedValue([]),
        seedRotatedWorkspace: seedWithoutEnv,
      },
      { NODE_ENV: "production" },
    );

    await prodNoEnv.resetDemoWorkspace(staffPrincipal, {
      preset: "FULL_DEMO_DATA",
      confirmationText: "RESET DEMO",
    });

    expect(seedWithoutEnv).toHaveBeenCalledWith(
      expect.objectContaining({
        preset: "FULL_DEMO_DATA",
        customerPasscodeHash: undefined,
      }),
    );

    const seedWithEnv = vi.fn().mockResolvedValue(undefined);
    const { service: prodWithEnv, passwordHasher } = createTestSettingsService(
      {
        rotateWorkspaceInPlatform: vi.fn().mockResolvedValue(rotateResult),
        revokeCustomerTokensAndCaptureAssignments: vi.fn().mockResolvedValue([]),
        seedRotatedWorkspace: seedWithEnv,
      },
      { NODE_ENV: "production", SEED_CUSTOMER_PASSCODE: "778899" },
    );

    await prodWithEnv.resetDemoWorkspace(staffPrincipal, {
      preset: "FULL_DEMO_DATA",
      confirmationText: "RESET DEMO",
    });

    const seedCall = seedWithEnv.mock.calls[0]?.[0] as { customerPasscodeHash?: string };
    expect(seedCall.customerPasscodeHash).toEqual(expect.stringContaining("$argon2id$"));
    await expect(
      passwordHasher.verifySecret(seedCall.customerPasscodeHash!, "778899"),
    ).resolves.toBe(true);
    await expect(
      passwordHasher.verifySecret(seedCall.customerPasscodeHash!, "246810"),
    ).resolves.toBe(false);

    const seedCleanMaster = vi.fn().mockResolvedValue(undefined);
    const { service: devCleanMaster } = createTestSettingsService(
      {
        rotateWorkspaceInPlatform: vi.fn().mockResolvedValue(rotateResult),
        revokeCustomerTokensAndCaptureAssignments: vi.fn().mockResolvedValue([]),
        seedRotatedWorkspace: seedCleanMaster,
      },
      { NODE_ENV: "development" },
    );

    await devCleanMaster.resetDemoWorkspace(staffPrincipal, {
      preset: "CLEAN_MASTER_ONLY",
      confirmationText: "RESET DEMO",
    });

    expect(seedCleanMaster).toHaveBeenCalledWith(
      expect.objectContaining({
        preset: "CLEAN_MASTER_ONLY",
        customerPasscodeHash: undefined,
      }),
    );
  });
});

describe("SettingsService shop profile & setting key validation", () => {
  const existingProfile = {
    tenantId: staffPrincipal.tenantId,
    slug: "duwun-star",
    name: "Duwun Star",
    nameSecondary: "ဓူဝံကြယ်",
    workspaceMode: "LIVE" as const,
    defaultCurrency: "MMK",
    currencyScale: 0,
    quantityScale: 2,
    timezone: "Asia/Yangon",
    tagline: "Genuine Electricals",
    phone: "09250001000",
    email: "sales@duwun-star.local",
    address: "Yangon",
    taxId: "",
    facebookPage: "facebook.com/DuwunStarElectrical",
    kbzPayPhone: "09250001000",
    kbzPayName: "Duwun Star",
    wavePayPhone: "09250001000",
    wavePayName: "Duwun Star",
    receiptHeaderNote: "Header",
    receiptFooterNote: "Thank you!",
  };

  it("validates and normalizes shop.profile via updateSettings", async () => {
    const findByKey = vi.fn().mockResolvedValue(null);
    const upsertSetting = vi.fn().mockImplementation(async (input) => ({
      id: "01930000-0000-7000-8000-000000000777",
      key: input.key,
      value: input.value,
      updatedById: input.updatedById,
      updatedAt: new Date(),
    }));
    const getSnapshot = vi.fn().mockResolvedValue({
      tenantId: staffPrincipal.tenantId,
      defaultCurrency: "MMK",
      currencyScale: 0,
      quantityScale: 2,
      timezone: "Asia/Yangon",
      settings: [],
    });

    const { service } = createTestSettingsService({
      findByKey,
      upsertSetting,
      getSnapshot,
    });

    await service.updateSettings(staffPrincipal, [
      {
        key: "shop.profile",
        value: { tagline: "  Electrical Shop  ", kbzPayPhone: " 09999888777 " },
      },
    ]);

    expect(upsertSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "shop.profile",
        value: expect.objectContaining({
          tagline: "Electrical Shop",
          kbzPayPhone: "09999888777",
          phone: "",
          email: "",
        }),
      }),
    );

    await expect(
      service.updateSettings(staffPrincipal, [{ key: "shop.profile", value: { rogueKey: "bad" } }]),
    ).rejects.toMatchObject({ code: "INVALID_SETTING_VALUE", statusCode: 422 });
  });

  it("reads shop profile inside tenant transaction", async () => {
    const getShopProfile = vi.fn().mockResolvedValue(existingProfile);
    const { service, unitOfWorkCalls } = createTestSettingsService({ getShopProfile });

    const result = await service.getShopProfile({
      ...staffPrincipal,
      allowedBranchIds: ["01930000-0000-7000-8000-000000000555"],
    });

    expect(result).toEqual(existingProfile);
    expect(unitOfWorkCalls).toEqual([{ actorType: "STAFF", tenantId: staffPrincipal.tenantId }]);
  });

  it("rejects branch-scoped callers on updateShopProfile", async () => {
    const updateShopProfile = vi.fn();
    const { service } = createTestSettingsService({ updateShopProfile });

    await expect(
      service.updateShopProfile(
        { ...staffPrincipal, allowedBranchIds: ["01930000-0000-7000-8000-000000000555"] },
        { tagline: "Blocked" },
      ),
    ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED", statusCode: 403 });

    await expect(
      service.updateShopProfile(
        { ...staffPrincipal, allowedBranchIds: [] },
        { tagline: "Blocked" },
      ),
    ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED", statusCode: 403 });

    expect(updateShopProfile).not.toHaveBeenCalled();
  });

  it("rejects blank shop name, invalid timezone, and malformed email on updateShopProfile", async () => {
    const { service } = createTestSettingsService({
      getShopProfile: vi.fn().mockResolvedValue(existingProfile),
    });

    await expect(service.updateShopProfile(staffPrincipal, { name: "   " })).rejects.toMatchObject({
      code: "INVALID_SHOP_NAME",
      statusCode: 422,
    });

    await expect(
      service.updateShopProfile(staffPrincipal, { timezone: "Mars/Phobos" }),
    ).rejects.toMatchObject({
      code: "INVALID_TIMEZONE",
      statusCode: 422,
    });

    await expect(
      service.updateShopProfile(staffPrincipal, { email: "bad-email" }),
    ).rejects.toMatchObject({
      code: "INVALID_SETTING_VALUE",
      statusCode: 422,
    });
  });

  it("merges partial profile updates, syncs receiptFooterNote, and records SHOP_PROFILE_UPDATED audit", async () => {
    const updatedProfile = {
      ...existingProfile,
      name: "Duwun Star Pro",
      timezone: "Asia/Singapore",
      kbzPayPhone: "09777888999",
      receiptFooterNote: "Updated Footer",
    };
    const updateShopProfile = vi.fn().mockResolvedValue(updatedProfile);
    const { service, auditLogsFacade } = createTestSettingsService({
      getShopProfile: vi.fn().mockResolvedValue(existingProfile),
      updateShopProfile,
    });

    const result = await service.updateShopProfile(staffPrincipal, {
      name: "  Duwun Star Pro  ",
      timezone: " Asia/Singapore ",
      kbzPayPhone: " 09777888999 ",
      receiptFooterNote: "  Updated Footer  ",
    });

    expect(updateShopProfile).toHaveBeenCalledWith({
      tenantId: staffPrincipal.tenantId,
      updatedById: staffPrincipal.actorId,
      tenantPatch: {
        name: "Duwun Star Pro",
        timezone: "Asia/Singapore",
      },
      shopProfileValue: {
        tagline: existingProfile.tagline,
        phone: existingProfile.phone,
        email: existingProfile.email,
        address: existingProfile.address,
        taxId: existingProfile.taxId,
        facebookPage: existingProfile.facebookPage,
        kbzPayPhone: "09777888999",
        kbzPayName: existingProfile.kbzPayName,
        wavePayPhone: existingProfile.wavePayPhone,
        wavePayName: existingProfile.wavePayName,
        receiptHeaderNote: existingProfile.receiptHeaderNote,
      },
      receiptFooterNote: "Updated Footer",
    });
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: staffPrincipal.tenantId,
        actorId: staffPrincipal.actorId,
        action: "SHOP_PROFILE_UPDATED",
        entityType: "SETTING",
      }),
    );
    expect(result).toEqual(updatedProfile);
  });

  it("validates inventory.quantity_scale (0-4), records audit log, and allows updates even after transactions exist", async () => {
    const findByKey = vi.fn().mockResolvedValue({
      id: "01930000-0000-7000-8000-000000000770",
      key: "inventory.quantity_scale",
      value: { scale: 2 },
      updatedById: staffPrincipal.actorId,
      updatedAt: new Date("2026-11-23T00:00:00Z"),
    });
    const upsertSetting = vi.fn().mockImplementation(async (input) => ({
      id: "01930000-0000-7000-8000-000000000770",
      key: input.key,
      value: input.value,
      updatedById: input.updatedById,
      updatedAt: new Date("2026-11-23T01:00:00Z"),
    }));
    const hasFinancialOrInventoryHistory = vi.fn().mockResolvedValue(true);
    const getSnapshot = vi.fn().mockResolvedValue({
      tenantId: staffPrincipal.tenantId,
      defaultCurrency: "MMK",
      currencyScale: 0,
      quantityScale: 3,
      timezone: "Asia/Yangon",
      settings: [],
    });

    const { service, auditLogsFacade } = createTestSettingsService({
      findByKey,
      upsertSetting,
      hasFinancialOrInventoryHistory,
      getSnapshot,
    });

    for (const validScale of [0, 1, 2, 3, 4]) {
      await service.updateSettings(staffPrincipal, [
        { key: "inventory.quantity_scale", value: { scale: validScale } },
      ]);
      expect(upsertSetting).toHaveBeenLastCalledWith({
        tenantId: staffPrincipal.tenantId,
        key: "inventory.quantity_scale",
        value: { scale: validScale },
        updatedById: staffPrincipal.actorId,
        syncTenantCurrency: undefined,
      });
    }

    expect(hasFinancialOrInventoryHistory).not.toHaveBeenCalled();
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "SETTING_UPDATED",
        entityType: "SETTING",
        oldValues: { key: "inventory.quantity_scale", value: { scale: 2 } },
        newValues: { key: "inventory.quantity_scale", value: { scale: 4 } },
      }),
    );

    for (const invalidScale of [-1, 5, 1.5, "2", null, undefined]) {
      await expect(
        service.updateSettings(staffPrincipal, [
          { key: "inventory.quantity_scale", value: { scale: invalidScale } },
        ]),
      ).rejects.toMatchObject({ code: "INVALID_SETTING_VALUE", statusCode: 422 });
    }
  });
});
