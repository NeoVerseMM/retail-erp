import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import {
  NotFoundDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { CustomerTenantContext, TenantContext } from "../../../common/domain/tenant-context.js";
import {
  EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING,
  type SettingsFacade,
} from "../../settings/application/settings.facade.js";
import type {
  CustomerPortalRepositoryPort,
  PortalReceiptDetailRecord,
} from "../domain/customer-portal.repository.js";
import {
  DeactivatePortalAccessDto,
  PortalListInvoicesQueryDto,
  PortalListReceiptsQueryDto,
} from "../presentation/portal-customers.dto.js";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { PrismaCustomerPortalRepository } from "../infrastructure/prisma-customer-portal.repository.js";
import { PortalCustomersService } from "./portal-customers.service.js";

const customerPrincipal: CustomerTenantContext = {
  actorType: "CUSTOMER",
  audience: "retail-erp:portal",
  tenantId: "01930000-0000-7000-8000-000000000111",
  actorId: "01930000-0000-7000-8000-000000000222",
  customerId: "01930000-0000-7000-8000-000000000333",
  requestId: "req-portal-001",
};

const sampleReceiptDetail: PortalReceiptDetailRecord = {
  id: "01930000-0000-7000-8000-000000000444",
  paymentId: "01930000-0000-7000-8000-000000000555",
  receiptNumber: "RCP-2026-00001",
  paymentNumber: "PAY-2026-00001",
  paymentMethod: "KBZ_PAY",
  paymentStatus: "POSTED",
  amount: "50000.00",
  issuedAt: new Date("2026-12-20T08:30:00.000Z"),
  notes: "Received in full",
  referenceNo: "KBZ-TX-998877",
  unallocatedAmount: "0.00",
  tenantName: "Duwun Star Electrical",
  tenantNameSecondary: "ဓူဝံကြယ် လျှပ်စစ်ပစ္စည်းဆိုင်",
  allocations: [
    {
      invoiceId: "01930000-0000-7000-8000-000000000666",
      invoiceNumber: "INV-2026-00001",
      originalInvoiceNumber: null,
      allocatedAmount: "50000.00",
      invoiceGrandTotal: "50000.00",
    },
  ],
};

function createTestHarness(options?: {
  repoOverrides?: Partial<CustomerPortalRepositoryPort>;
  settingsFacade?: SettingsFacade;
}) {
  const txContexts: TenantContext[] = [];
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      txContexts.push(ctx);
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };

  const service = new PortalCustomersService(
    unitOfWork,
    (options?.repoOverrides ?? {}) as CustomerPortalRepositoryPort,
    options?.settingsFacade,
  );

  return { service, txContexts };
}

describe("PortalCustomersService", () => {
  describe("getReceipt", () => {
    it("returns tenant names, shop branding, wallet details, and custom payment method label in a single SYSTEM transaction", async () => {
      const findOwnReceiptById = vi.fn().mockResolvedValue(sampleReceiptDetail);
      const getPaymentMethodsInCurrentTx = vi.fn().mockResolvedValue([
        { method: "KBZ_PAY", enabled: true, label: "KBZPay Official" },
        { method: "WAVE_PAY", enabled: true, label: "" },
      ]);
      const getReceiptShopBrandingInCurrentTx = vi.fn().mockResolvedValue({
        shopTagline: "Electrical & Electronics • Yangon",
        shopPhone: "09250001000",
        shopAddress: "No. 42, Electrical Market Road, Yangon",
        receiptHeaderNote: "Genuine Electrical Supplies",
        footerNote: "Thank you for shopping with Duwun Star!",
        kbzPayPhone: "09250001001",
        kbzPayName: "Duwun Star KBZPay",
        wavePayPhone: "09250001002",
        wavePayName: "Duwun Star WavePay",
      });

      const { service, txContexts } = createTestHarness({
        repoOverrides: { findOwnReceiptById },
        settingsFacade: {
          getPaymentMethodsInCurrentTx,
          getReceiptShopBrandingInCurrentTx,
        } as unknown as SettingsFacade,
      });

      const result = await service.getReceipt(customerPrincipal, sampleReceiptDetail.id);

      expect(findOwnReceiptById).toHaveBeenCalledWith(
        customerPrincipal.customerId,
        sampleReceiptDetail.id,
      );
      expect(txContexts).toHaveLength(2);
      expect(txContexts[0]?.actorType).toBe("CUSTOMER");
      expect(txContexts[1]).toEqual({
        actorType: "SYSTEM",
        tenantId: customerPrincipal.tenantId,
        actorId: customerPrincipal.actorId,
        requestId: customerPrincipal.requestId,
      });

      expect(result).toEqual({
        id: sampleReceiptDetail.id,
        paymentId: sampleReceiptDetail.paymentId,
        receiptNumber: "RCP-2026-00001",
        paymentNumber: "PAY-2026-00001",
        paymentMethod: "KBZ_PAY",
        paymentMethodLabel: "KBZPay Official",
        paymentStatus: "POSTED",
        amount: "50000.00",
        issuedAt: "2026-12-20T08:30:00.000Z",
        notes: "Received in full",
        referenceNo: "KBZ-TX-998877",
        unallocatedAmount: "0.00",
        tenantName: "Duwun Star Electrical",
        tenantNameSecondary: "ဓူဝံကြယ် လျှပ်စစ်ပစ္စည်းဆိုင်",
        shopTagline: "Electrical & Electronics • Yangon",
        shopPhone: "09250001000",
        shopAddress: "No. 42, Electrical Market Road, Yangon",
        receiptHeaderNote: "Genuine Electrical Supplies",
        footerNote: "Thank you for shopping with Duwun Star!",
        kbzPayPhone: "09250001001",
        kbzPayName: "Duwun Star KBZPay",
        wavePayPhone: "09250001002",
        wavePayName: "Duwun Star WavePay",
        allocations: sampleReceiptDetail.allocations,
      });
    });

    it("gracefully returns nulls when branding settings are empty", async () => {
      const findOwnReceiptById = vi.fn().mockResolvedValue({
        ...sampleReceiptDetail,
        tenantName: "Duwun Star",
        tenantNameSecondary: null,
      });
      const settingsFacade = {
        getPaymentMethodsInCurrentTx: vi.fn().mockResolvedValue([]),
        getReceiptShopBrandingInCurrentTx: vi
          .fn()
          .mockResolvedValue(EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING),
      } as unknown as SettingsFacade;

      const { service } = createTestHarness({
        repoOverrides: { findOwnReceiptById },
        settingsFacade,
      });

      const result = await service.getReceipt(customerPrincipal, sampleReceiptDetail.id);

      expect(result.paymentMethodLabel).toBeNull();
      expect(result.tenantName).toBe("Duwun Star");
      expect(result.tenantNameSecondary).toBeNull();
      expect(result.shopTagline).toBeNull();
      expect(result.shopPhone).toBeNull();
      expect(result.shopAddress).toBeNull();
      expect(result.receiptHeaderNote).toBeNull();
      expect(result.footerNote).toBeNull();
      expect(result.kbzPayPhone).toBeNull();
      expect(result.kbzPayName).toBeNull();
      expect(result.wavePayPhone).toBeNull();
      expect(result.wavePayName).toBeNull();
    });

    it("gracefully returns nulls when SettingsFacade is absent without opening a SYSTEM transaction", async () => {
      const findOwnReceiptById = vi.fn().mockResolvedValue({
        ...sampleReceiptDetail,
        tenantName: null,
        tenantNameSecondary: null,
      });

      const { service, txContexts } = createTestHarness({
        repoOverrides: { findOwnReceiptById },
        settingsFacade: undefined,
      });

      const result = await service.getReceipt(customerPrincipal, sampleReceiptDetail.id);

      expect(txContexts).toHaveLength(1);
      expect(txContexts[0]?.actorType).toBe("CUSTOMER");
      expect(result.paymentMethodLabel).toBeNull();
      expect(result.tenantName).toBeNull();
      expect(result.tenantNameSecondary).toBeNull();
      expect(result.shopTagline).toBeNull();
      expect(result.shopPhone).toBeNull();
      expect(result.shopAddress).toBeNull();
      expect(result.receiptHeaderNote).toBeNull();
      expect(result.footerNote).toBeNull();
      expect(result.kbzPayPhone).toBeNull();
      expect(result.kbzPayName).toBeNull();
      expect(result.wavePayPhone).toBeNull();
      expect(result.wavePayName).toBeNull();
    });

    it("throws NotFoundDomainError without loading tenant settings when receipt does not belong to customer", async () => {
      const findOwnReceiptById = vi.fn().mockResolvedValue(null);
      const getReceiptShopBrandingInCurrentTx = vi.fn();

      const { service, txContexts } = createTestHarness({
        repoOverrides: { findOwnReceiptById },
        settingsFacade: {
          getPaymentMethodsInCurrentTx: vi.fn(),
          getReceiptShopBrandingInCurrentTx,
        } as unknown as SettingsFacade,
      });

      await expect(
        service.getReceipt(customerPrincipal, "01930000-0000-7000-8000-000000000999"),
      ).rejects.toBeInstanceOf(NotFoundDomainError);
      expect(txContexts).toHaveLength(1);
      expect(getReceiptShopBrandingInCurrentTx).not.toHaveBeenCalled();
    });
  });

  describe("listInvoices & listReceipts search forwarding", () => {
    it("passes trimmed search to listOwnInvoices and collapses blank search to undefined", async () => {
      const listOwnInvoices = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
      const { service } = createTestHarness({
        repoOverrides: { listOwnInvoices },
      });

      await service.listInvoices(customerPrincipal, {
        page: 1,
        limit: 20,
        sortOrder: "desc",
        unpaidOnly: false,
        search: "  INV-2026-0001  ",
      });

      expect(listOwnInvoices).toHaveBeenNthCalledWith(1, {
        customerId: customerPrincipal.customerId,
        page: 1,
        limit: 20,
        sortOrder: "desc",
        status: undefined,
        unpaidOnly: false,
        search: "INV-2026-0001",
      });

      await service.listInvoices(customerPrincipal, {
        page: 1,
        limit: 20,
        sortOrder: "desc",
        unpaidOnly: true,
        search: "    ",
      });

      expect(listOwnInvoices).toHaveBeenNthCalledWith(2, {
        customerId: customerPrincipal.customerId,
        page: 1,
        limit: 20,
        sortOrder: "desc",
        status: undefined,
        unpaidOnly: true,
        search: undefined,
      });
    });

    it("passes trimmed search to listOwnReceipts and collapses blank search to undefined", async () => {
      const listOwnReceipts = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
      const { service } = createTestHarness({
        repoOverrides: { listOwnReceipts },
      });

      await service.listReceipts(customerPrincipal, {
        page: 2,
        limit: 10,
        sortOrder: "asc",
        search: "  RCP-2026-0005  ",
      });

      expect(listOwnReceipts).toHaveBeenNthCalledWith(1, {
        customerId: customerPrincipal.customerId,
        page: 2,
        limit: 10,
        sortOrder: "asc",
        search: "RCP-2026-0005",
      });

      await service.listReceipts(customerPrincipal, {
        page: 1,
        limit: 20,
        sortOrder: "desc",
        search: "   ",
      });

      expect(listOwnReceipts).toHaveBeenNthCalledWith(2, {
        customerId: customerPrincipal.customerId,
        page: 1,
        limit: 20,
        sortOrder: "desc",
        search: undefined,
      });
    });
  });

  describe("Portal query DTO validation", () => {
    it("trims search and enforces MaxLength(120) on invoice and receipt query DTOs", async () => {
      const invoiceDto = plainToInstance(PortalListInvoicesQueryDto, {
        search: "  INV-2026  ",
      });
      expect(invoiceDto.search).toBe("INV-2026");
      await expect(validate(invoiceDto)).resolves.toHaveLength(0);

      const receiptDto = plainToInstance(PortalListReceiptsQueryDto, {
        search: "  RCP-2026  ",
      });
      expect(receiptDto.search).toBe("RCP-2026");
      await expect(validate(receiptDto)).resolves.toHaveLength(0);

      const tooLongReceiptDto = plainToInstance(PortalListReceiptsQueryDto, {
        search: "x".repeat(121),
      });
      const errors = await validate(tooLongReceiptDto);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.property).toBe("search");
    });
  });

  describe("PrismaCustomerPortalRepository", () => {
    it("filters listOwnInvoices by Myanmar search variants across invoiceNumber, originalInvoiceNumber, and notes", async () => {
      const count = vi.fn().mockResolvedValue(0);
      const findMany = vi.fn().mockResolvedValue([]);
      const unitOfWork = {
        getActiveTransaction: () => ({ invoice: { count, findMany } }),
      } as unknown as PrismaUnitOfWork;

      const repo = new PrismaCustomerPortalRepository(unitOfWork);
      await repo.listOwnInvoices({
        customerId: customerPrincipal.customerId,
        page: 1,
        limit: 20,
        sortOrder: "desc",
        unpaidOnly: false,
        search: "  ဝယ်  ",
      });

      const countArg = count.mock.calls[0]?.[0] as {
        where: {
          customerId: string;
          status: { in: string[] };
          OR?: Array<Record<string, unknown>>;
        };
      };
      expect(countArg.where.customerId).toBe(customerPrincipal.customerId);
      expect(countArg.where.status).toEqual({ in: ["FINALIZED", "MIGRATED", "VOIDED"] });
      expect(countArg.where.OR).toEqual(
        expect.arrayContaining([
          { invoiceNumber: { contains: "ဝယ်", mode: "insensitive" } },
          { originalInvoiceNumber: { contains: "ဝယ်", mode: "insensitive" } },
          { notes: { contains: "ဝယ်", mode: "insensitive" } },
          { invoiceNumber: { contains: "၀ယ်", mode: "insensitive" } },
          { originalInvoiceNumber: { contains: "၀ယ်", mode: "insensitive" } },
          { notes: { contains: "၀ယ်", mode: "insensitive" } },
        ]),
      );
    });

    it("filters listOwnReceipts by Myanmar search variants using a single consolidated payment OR clause", async () => {
      const count = vi.fn().mockResolvedValue(0);
      const findMany = vi.fn().mockResolvedValue([]);
      const unitOfWork = {
        getActiveTransaction: () => ({ receipt: { count, findMany } }),
      } as unknown as PrismaUnitOfWork;

      const repo = new PrismaCustomerPortalRepository(unitOfWork);
      await repo.listOwnReceipts({
        customerId: customerPrincipal.customerId,
        page: 1,
        limit: 20,
        sortOrder: "desc",
        search: "RCP-၀၁",
      });

      const countArg = count.mock.calls[0]?.[0] as {
        where: {
          customerId: string;
          OR?: Array<Record<string, unknown>>;
        };
      };
      expect(countArg.where.customerId).toBe(customerPrincipal.customerId);
      const orClauses = countArg.where.OR ?? [];
      expect(orClauses).toEqual(
        expect.arrayContaining([
          { receiptNumber: { contains: "RCP-၀၁", mode: "insensitive" } },
          { notes: { contains: "RCP-၀၁", mode: "insensitive" } },
          { receiptNumber: { contains: "RCP-ဝ၁", mode: "insensitive" } },
          { notes: { contains: "RCP-ဝ၁", mode: "insensitive" } },
        ]),
      );

      const paymentClauses = orClauses.filter((clause) => "payment" in clause);
      expect(paymentClauses).toHaveLength(1);
      expect(paymentClauses[0]).toEqual({
        payment: {
          OR: expect.arrayContaining([
            { paymentNumber: { contains: "RCP-၀၁", mode: "insensitive" } },
            { referenceNo: { contains: "RCP-၀၁", mode: "insensitive" } },
            { paymentNumber: { contains: "RCP-ဝ၁", mode: "insensitive" } },
            { referenceNo: { contains: "RCP-ဝ၁", mode: "insensitive" } },
          ]),
        },
      });
    });

    it("loads tenantName and tenantNameSecondary from Platform DB in findOwnReceiptById", async () => {
      const findFirst = vi.fn().mockResolvedValue({
        id: sampleReceiptDetail.id,
        tenantId: customerPrincipal.tenantId,
        paymentId: sampleReceiptDetail.paymentId,
        receiptNumber: sampleReceiptDetail.receiptNumber,
        amount: { toFixed: () => "50000.00" },
        issuedAt: sampleReceiptDetail.issuedAt,
        notes: sampleReceiptDetail.notes,
        payment: {
          paymentNumber: sampleReceiptDetail.paymentNumber,
          paymentMethod: sampleReceiptDetail.paymentMethod,
          status: sampleReceiptDetail.paymentStatus,
          referenceNo: sampleReceiptDetail.referenceNo,
          unallocatedAmount: { toFixed: () => "0.00" },
          allocations: [],
        },
      });
      const findUniqueTenant = vi.fn().mockResolvedValue({
        name: "  Duwun Star Electrical  ",
        nameSecondary: "  ဓူဝံကြယ်  ",
      });
      const unitOfWork = {
        getActiveTransaction: () => ({ receipt: { findFirst } }),
        getPlatformClient: () => ({ tenant: { findUnique: findUniqueTenant } }),
      } as unknown as PrismaUnitOfWork;

      const repo = new PrismaCustomerPortalRepository(unitOfWork);
      const record = await repo.findOwnReceiptById(
        customerPrincipal.customerId,
        sampleReceiptDetail.id,
      );

      expect(findUniqueTenant).toHaveBeenCalledWith({
        where: { id: customerPrincipal.tenantId },
        select: { name: true, nameSecondary: true },
      });
      expect(record?.tenantName).toBe("Duwun Star Electrical");
      expect(record?.tenantNameSecondary).toBe("ဓူဝံကြယ်");
    });

    it("returns null without querying Platform DB when receipt is not found", async () => {
      const findFirst = vi.fn().mockResolvedValue(null);
      const findUniqueTenant = vi.fn();
      const unitOfWork = {
        getActiveTransaction: () => ({ receipt: { findFirst } }),
        getPlatformClient: () => ({ tenant: { findUnique: findUniqueTenant } }),
      } as unknown as PrismaUnitOfWork;

      const repo = new PrismaCustomerPortalRepository(unitOfWork);
      const record = await repo.findOwnReceiptById(
        customerPrincipal.customerId,
        "01930000-0000-7000-8000-000000000999",
      );

      expect(record).toBeNull();
      expect(findUniqueTenant).not.toHaveBeenCalled();
    });
  });

  describe("deactivateOwnAccess", () => {
    it("verifies passcode outside DB tx, deactivates access under SYSTEM tx, revokes tokens, and records audit log", async () => {
      const hasher = new PasswordHasherService();
      const passcodeHash = await hasher.hashSecret("847291");
      const findOwnAccessCredentials = vi.fn().mockResolvedValue({
        customerUserId: customerPrincipal.actorId,
        customerId: customerPrincipal.customerId,
        phone: "09400000001",
        passcodeHash,
        isActive: true,
      });
      const deactivateOwnPortalAccess = vi.fn().mockResolvedValue(true);
      const recordInCurrentTx = vi.fn().mockResolvedValue(undefined);
      const txContexts: TenantContext[] = [];
      const unitOfWork: UnitOfWorkPort = {
        async runInTenantTransaction(ctx, work) {
          txContexts.push(ctx);
          return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
        },
      };

      const service = new PortalCustomersService(
        unitOfWork,
        {
          findOwnAccessCredentials,
          deactivateOwnPortalAccess,
        } as unknown as CustomerPortalRepositoryPort,
        undefined,
        hasher,
        { recordInCurrentTx } as unknown as AuditLogsFacade,
      );

      const result = await service.deactivateOwnAccess(customerPrincipal, {
        passcode: "847291",
        reason: "Switching phones",
      });

      expect(result.deactivated).toBe(true);
      expect(result.deactivatedAt).toBeTruthy();
      expect(txContexts).toHaveLength(2);
      expect(txContexts[0]?.actorType).toBe("CUSTOMER");
      expect(txContexts[1]?.actorType).toBe("SYSTEM");
      expect(deactivateOwnPortalAccess).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: customerPrincipal.tenantId,
          customerId: customerPrincipal.customerId,
          customerUserId: customerPrincipal.actorId,
        }),
      );
      expect(recordInCurrentTx).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "CUSTOMER_PORTAL_SELF_DEACTIVATED",
          entityType: "customer_user",
          entityId: customerPrincipal.actorId,
        }),
      );
    });

    it("rejects wrong passcode without invoking SYSTEM deactivation tx", async () => {
      const hasher = new PasswordHasherService();
      const passcodeHash = await hasher.hashSecret("847291");
      const deactivateOwnPortalAccess = vi.fn();
      const txContexts: TenantContext[] = [];
      const unitOfWork: UnitOfWorkPort = {
        async runInTenantTransaction(ctx, work) {
          txContexts.push(ctx);
          return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
        },
      };
      const service = new PortalCustomersService(
        unitOfWork,
        {
          findOwnAccessCredentials: vi.fn().mockResolvedValue({
            customerUserId: customerPrincipal.actorId,
            customerId: customerPrincipal.customerId,
            phone: "09400000001",
            passcodeHash,
            isActive: true,
          }),
          deactivateOwnPortalAccess,
        } as unknown as CustomerPortalRepositoryPort,
        undefined,
        hasher,
      );

      await expect(
        service.deactivateOwnAccess(customerPrincipal, { passcode: "999999" }),
      ).rejects.toBeInstanceOf(UnauthorizedDomainError);
      expect(txContexts).toHaveLength(1);
      expect(deactivateOwnPortalAccess).not.toHaveBeenCalled();
    });

    it("normalizes Myanmar digits in DeactivatePortalAccessDto", async () => {
      const dto = plainToInstance(DeactivatePortalAccessDto, { passcode: "၈၄၇၂၉၁" });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
      expect(dto.passcode).toBe("847291");
    });
  });
});
