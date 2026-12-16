import { describe, expect, it, vi } from "vitest";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { PrismaSettingRepository } from "./prisma-setting.repository.js";

describe("PrismaSettingRepository cross-DB compensation (AUD-P2-05)", () => {
  it("rolls back platform.tenants metadata when Business DB setting upsert fails during updateShopProfile", async () => {
    const tenantUpdate = vi.fn().mockResolvedValue({});
    const platformQueryRaw = vi
      .fn()
      .mockResolvedValue([
        { name: "Duwun Star Original", nameSecondary: "ဓူဝံကြယ်", timezone: "Asia/Yangon" },
      ]);
    const settingUpsert = vi.fn().mockRejectedValue(new Error("Business DB write failed"));

    const fakePlatformTx = {
      $queryRaw: platformQueryRaw,
      tenant: { update: tenantUpdate },
    };
    const fakeBusinessTx = {
      setting: { upsert: settingUpsert },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakePlatformTx,
      getActiveTransaction: () => fakeBusinessTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaSettingRepository(unitOfWork);

    await expect(
      repo.updateShopProfile({
        tenantId: "01930000-0000-7000-8000-000000000111",
        updatedById: "01930000-0000-7000-8000-000000000001",
        tenantPatch: {
          name: "Mutated Name",
          timezone: "Asia/Singapore",
        },
        receiptFooterNote: "New footer",
      }),
    ).rejects.toThrow("Business DB write failed");

    expect(tenantUpdate).toHaveBeenCalledTimes(2);
    expect(tenantUpdate).toHaveBeenNthCalledWith(1, {
      where: { id: "01930000-0000-7000-8000-000000000111" },
      data: {
        name: "Mutated Name",
        timezone: "Asia/Singapore",
      },
    });
    expect(tenantUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "01930000-0000-7000-8000-000000000111" },
      data: {
        name: "Duwun Star Original",
        nameSecondary: "ဓူဝံကြယ်",
        timezone: "Asia/Yangon",
      },
    });
  });

  it("rolls back platform.tenants currency when Business DB setting upsert fails during upsertSetting", async () => {
    const tenantUpdate = vi.fn().mockResolvedValue({});
    const platformQueryRaw = vi
      .fn()
      .mockResolvedValue([{ defaultCurrency: "MMK", currencyScale: 0 }]);
    const settingUpsert = vi.fn().mockRejectedValue(new Error("Business DB currency write failed"));

    const fakePlatformTx = {
      $queryRaw: platformQueryRaw,
      tenant: { update: tenantUpdate },
    };
    const fakeBusinessTx = {
      setting: { upsert: settingUpsert },
    };

    const unitOfWork = {
      runInPlatformTransaction: async <T>(work: () => Promise<T>) => work(),
      getActivePlatformTransaction: () => fakePlatformTx,
      getActiveTransaction: () => fakeBusinessTx,
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaSettingRepository(unitOfWork);

    await expect(
      repo.upsertSetting({
        tenantId: "01930000-0000-7000-8000-000000000111",
        key: "finance.currency",
        value: { currency: "USD", scale: 2 },
        updatedById: "01930000-0000-7000-8000-000000000001",
        syncTenantCurrency: { defaultCurrency: "USD", currencyScale: 2 },
      }),
    ).rejects.toThrow("Business DB currency write failed");

    expect(tenantUpdate).toHaveBeenCalledTimes(2);
    expect(tenantUpdate).toHaveBeenNthCalledWith(1, {
      where: { id: "01930000-0000-7000-8000-000000000111" },
      data: { defaultCurrency: "USD", currencyScale: 2 },
    });
    expect(tenantUpdate).toHaveBeenNthCalledWith(2, {
      where: { id: "01930000-0000-7000-8000-000000000111" },
      data: { defaultCurrency: "MMK", currencyScale: 0 },
    });
  });

  it("checks all financial, POS, procurement, and cash-management tables in hasFinancialOrInventoryHistory", async () => {
    const emptyDelegate = () => ({ findFirst: vi.fn().mockResolvedValue(null) });
    const makeTx = (hitTable?: string) => ({
      inventoryMovement:
        hitTable === "inventoryMovement"
          ? { findFirst: vi.fn().mockResolvedValue({ id: "rec-1" }) }
          : emptyDelegate(),
      purchase: emptyDelegate(),
      goodsReceipt: emptyDelegate(),
      supplierInvoice: emptyDelegate(),
      supplierPayment:
        hitTable === "supplierPayment"
          ? { findFirst: vi.fn().mockResolvedValue({ id: "rec-sp" }) }
          : emptyDelegate(),
      purchasePayment: emptyDelegate(),
      purchaseReturn: emptyDelegate(),
      sale:
        hitTable === "sale"
          ? { findFirst: vi.fn().mockResolvedValue({ id: "rec-sale" }) }
          : emptyDelegate(),
      invoice: emptyDelegate(),
      payment: emptyDelegate(),
      salesReturn: emptyDelegate(),
      expense: emptyDelegate(),
      cashierSession:
        hitTable === "cashierSession"
          ? { findFirst: vi.fn().mockResolvedValue({ id: "rec-sess" }) }
          : emptyDelegate(),
      dailyClosing:
        hitTable === "dailyClosing"
          ? { findFirst: vi.fn().mockResolvedValue({ id: "rec-close" }) }
          : emptyDelegate(),
    });

    for (const table of ["sale", "supplierPayment", "cashierSession", "dailyClosing"]) {
      const repo = new PrismaSettingRepository({
        getActiveTransaction: () => makeTx(table),
      } as unknown as PrismaUnitOfWork);
      await expect(
        repo.hasFinancialOrInventoryHistory("01930000-0000-7000-8000-000000000111"),
      ).resolves.toBe(true);
    }

    const cleanRepo = new PrismaSettingRepository({
      getActiveTransaction: () => makeTx(),
    } as unknown as PrismaUnitOfWork);
    await expect(
      cleanRepo.hasFinancialOrInventoryHistory("01930000-0000-7000-8000-000000000111"),
    ).resolves.toBe(false);
  });
});
