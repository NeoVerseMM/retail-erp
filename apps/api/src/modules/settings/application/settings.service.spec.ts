import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { DEFAULT_PAYMENT_METHODS_CONFIG } from "../domain/payment-methods-config.js";
import type { SettingRepositoryPort } from "../domain/setting.repository.js";
import { SettingsService } from "./settings.service.js";

function createTestSettingsService(repoOverrides: Partial<SettingRepositoryPort>) {
  const unitOfWorkCalls: Array<{ actorType: string; tenantId: string }> = [];
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      unitOfWorkCalls.push({ actorType: ctx.actorType, tenantId: ctx.tenantId });
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const service = new SettingsService(
    unitOfWork,
    repoOverrides as SettingRepositoryPort,
    auditLogsFacade,
  );

  return { service, unitOfWorkCalls, auditLogsFacade };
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
    logoUrl: "",
    paymentMethods: DEFAULT_PAYMENT_METHODS_CONFIG,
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
        logoUrl: existingProfile.logoUrl,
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

  it("saves and clears logoUrl while recording only hasLogo boolean in audit logs", async () => {
    const validPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const withLogoProfile = { ...existingProfile, logoUrl: validPng };
    const getShopProfile = vi
      .fn()
      .mockResolvedValueOnce(existingProfile)
      .mockResolvedValueOnce(withLogoProfile);
    const updateShopProfile = vi
      .fn()
      .mockResolvedValueOnce(withLogoProfile)
      .mockResolvedValueOnce(existingProfile);

    const { service, auditLogsFacade } = createTestSettingsService({
      getShopProfile,
      updateShopProfile,
    });

    await service.updateShopProfile(staffPrincipal, { logoUrl: validPng });
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "SHOP_PROFILE_UPDATED",
        oldValues: expect.objectContaining({ hasLogo: false }),
        newValues: expect.objectContaining({ hasLogo: true }),
      }),
    );
    const firstCallArg = vi.mocked(auditLogsFacade.recordInCurrentTx).mock.calls[0]![0];
    expect(JSON.stringify(firstCallArg)).not.toContain("data:image/png;base64");
    expect(firstCallArg.oldValues).not.toHaveProperty("logoUrl");
    expect(firstCallArg.newValues).not.toHaveProperty("logoUrl");

    await service.updateShopProfile(staffPrincipal, { logoUrl: "" });
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "SHOP_PROFILE_UPDATED",
        oldValues: expect.objectContaining({ hasLogo: true }),
        newValues: expect.objectContaining({ hasLogo: false }),
      }),
    );
  });

  it("compensates platform tenant metadata when Business DB audit write fails during updateShopProfile or updateSettings", async () => {
    const updatedProfile = {
      ...existingProfile,
      name: "Duwun Star Renamed",
      timezone: "Asia/Singapore",
    };
    const compensatePlatformTenant = vi.fn().mockResolvedValue(undefined);

    const { service, auditLogsFacade } = createTestSettingsService({
      getShopProfile: vi.fn().mockResolvedValue(existingProfile),
      updateShopProfile: vi.fn().mockResolvedValue(updatedProfile),
      getSnapshot: vi.fn().mockResolvedValue({
        tenantId: staffPrincipal.tenantId,
        defaultCurrency: "MMK",
        currencyScale: 0,
        quantityScale: 2,
        timezone: "Asia/Yangon",
        settings: [],
      }),
      findByKey: vi.fn().mockResolvedValue(null),
      hasFinancialOrInventoryHistory: vi.fn().mockResolvedValue(false),
      upsertSetting: vi.fn().mockResolvedValue({
        id: "01930000-0000-7000-8000-000000000779",
        key: "finance.currency",
        value: { currency: "USD", scale: 2 },
        updatedById: staffPrincipal.actorId,
        updatedAt: new Date(),
      }),
      compensatePlatformTenant,
    });

    vi.mocked(auditLogsFacade.recordInCurrentTx).mockRejectedValueOnce(
      new Error("Shop profile audit failure"),
    );

    await expect(
      service.updateShopProfile(staffPrincipal, {
        name: "Duwun Star Renamed",
        timezone: "Asia/Singapore",
      }),
    ).rejects.toThrow("Shop profile audit failure");

    expect(compensatePlatformTenant).toHaveBeenCalledWith({
      tenantId: staffPrincipal.tenantId,
      name: existingProfile.name,
      nameSecondary: existingProfile.nameSecondary,
      timezone: existingProfile.timezone,
    });

    vi.mocked(auditLogsFacade.recordInCurrentTx).mockRejectedValueOnce(
      new Error("Currency setting audit failure"),
    );

    await expect(
      service.updateSettings(staffPrincipal, [
        { key: "finance.currency", value: { currency: "USD", scale: 2 } },
      ]),
    ).rejects.toThrow("Currency setting audit failure");

    expect(compensatePlatformTenant).toHaveBeenLastCalledWith({
      tenantId: staffPrincipal.tenantId,
      defaultCurrency: "MMK",
      currencyScale: 0,
    });
  });

  it("validates and normalizes procurement.three_way_match and controls.maker_checker via updateSettings", async () => {
    const findByKey = vi.fn().mockResolvedValue(null);
    const upsertSetting = vi.fn().mockImplementation(async (input) => ({
      id: "01930000-0000-7000-8000-000000000780",
      key: input.key,
      value: input.value,
      updatedById: input.updatedById,
      updatedAt: new Date("2026-12-23T00:00:00Z"),
    }));
    const getSnapshot = vi.fn().mockResolvedValue({
      tenantId: staffPrincipal.tenantId,
      defaultCurrency: "MMK",
      currencyScale: 0,
      quantityScale: 2,
      timezone: "Asia/Yangon",
      settings: [],
    });

    const { service, auditLogsFacade } = createTestSettingsService({
      findByKey,
      upsertSetting,
      getSnapshot,
    });

    await service.updateSettings(staffPrincipal, [
      {
        key: "procurement.three_way_match",
        value: { requireGrnBeforeBill: true, tolerancePercent: "2.5", toleranceAmount: "5000" },
      },
      {
        key: "controls.maker_checker",
        value: {
          enabled: true,
          enforcePurchaseApproval: true,
          purchaseApprovalThreshold: "250000",
          enforceStockAdjustmentApproval: true,
          enforceStockCountApproval: false,
        },
      },
    ]);

    expect(upsertSetting).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        key: "procurement.three_way_match",
        value: {
          requireGrnBeforeBill: true,
          tolerancePercent: "2.50",
          toleranceAmount: "5000.00",
        },
      }),
    );
    expect(upsertSetting).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        key: "controls.maker_checker",
        value: {
          enabled: true,
          enforcePurchaseApproval: true,
          purchaseApprovalThreshold: "250000.00",
          enforceStockAdjustmentApproval: true,
          enforceStockCountApproval: false,
        },
      }),
    );
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledTimes(2);

    await expect(
      service.updateSettings(staffPrincipal, [
        {
          key: "procurement.three_way_match",
          value: { requireGrnBeforeBill: true, tolerancePercent: "150", toleranceAmount: "0" },
        },
      ]),
    ).rejects.toMatchObject({ code: "INVALID_SETTING_VALUE", statusCode: 422 });

    await expect(
      service.updateSettings(staffPrincipal, [
        {
          key: "controls.maker_checker",
          value: { enabled: true, purchaseApprovalThreshold: "-10" },
        },
      ]),
    ).rejects.toMatchObject({ code: "INVALID_SETTING_VALUE", statusCode: 422 });
  });
});
