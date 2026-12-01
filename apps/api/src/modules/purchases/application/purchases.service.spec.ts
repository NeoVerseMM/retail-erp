import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import type { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import type { PurchaseRepositoryPort } from "../domain/purchase.repository.js";
import { PurchasesService } from "./purchases.service.js";

function makePrincipal(): StaffTenantContext {
  return {
    actorId: "01930000-0000-7000-8000-000000000001",
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000999",
    membershipId: "01930000-0000-7000-8000-000000000002",
    permissions: ["purchases.write", "purchases.payment.create", "purchases.return.create"],
    allowedBranchIds: undefined,
    requestId: "req-purchases-test",
  };
}

function makeDeps() {
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const idempotencyPort: IdempotencyPort = {
    async executeIdempotent(params) {
      const data = await params.work();
      return { statusCode: params.successStatusCode, data, replayed: false };
    },
  };
  const calendarPort: TenantCalendarPort = {
    getTenantCalendar: vi.fn().mockResolvedValue({
      timezone: "Asia/Yangon",
      currencyCode: "MMK",
      currencyScale: 0,
    }),
    invalidateTenant: vi.fn(),
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;
  const cashFacade = {
    assertBusinessDateOpenInCurrentTx: vi.fn().mockResolvedValue(undefined),
    resolveCashContextInCurrentTx: vi.fn().mockResolvedValue({ cashierSessionId: null }),
  } as unknown as CashManagementFacade;

  return { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade };
}

describe("PurchasesService deadlock-free lock ordering", () => {
  it("recordSupplierPayment locks purchases before supplier_invoices for both explicit and autoAllocate paths", async () => {
    const callOrder: string[] = [];
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade } = makeDeps();
    const now = new Date("2026-12-01T00:00:00.000Z");

    const purchaseId = "01930000-0000-7000-8000-000000000501";
    const invoiceId = "01930000-0000-7000-8000-000000000601";
    const branchId = "01930000-0000-7000-8000-000000000050";
    const supplierId = "01930000-0000-7000-8000-000000000701";

    const lockedInvoice = {
      id: invoiceId,
      tenantId: makePrincipal().tenantId,
      branchId,
      supplierId,
      purchaseId,
      purchaseNumber: "PO-2026-00001",
      invoiceNumber: "SINV-2026-00001",
      supplierReferenceNo: null,
      status: "OPEN" as const,
      invoiceDate: now,
      dueDate: null,
      totalAmount: "1000.00",
      paidAmount: "0.00",
      creditedAmount: "0.00",
      outstandingAmount: "1000.00",
    };

    const lockedPurchase = {
      id: purchaseId,
      status: "RECEIVED" as const,
      totalAmount: "1000.00",
      paidAmount: "0.00",
      creditedAmount: "0.00",
      outstandingAmount: "1000.00",
    };

    const purchaseRepo = {
      assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
      findSupplierInvoiceBranchesByIds: vi
        .fn()
        .mockResolvedValue([{ id: invoiceId, branchId, purchaseId }]),
      lockSupplierForPayment: vi.fn().mockImplementation(async () => {
        callOrder.push("lock:supplier");
        return { id: supplierId, isActive: true, archivedAt: null };
      }),
      findOpenSupplierInvoiceRefsForAutoAllocation: vi.fn().mockImplementation(async () => {
        callOrder.push("read:openInvoiceRefs");
        return [{ id: invoiceId, purchaseId }];
      }),
      lockPurchasesByIds: vi.fn().mockImplementation(async (_t: string, ids: string[]) => {
        callOrder.push(`lock:purchases:${ids.join(",")}`);
        return new Map([[purchaseId, lockedPurchase]]);
      }),
      lockSupplierInvoicesByIds: vi.fn().mockImplementation(async (_t: string, ids: string[]) => {
        callOrder.push(`lock:invoices:${ids.join(",")}`);
        return new Map([[invoiceId, lockedInvoice]]);
      }),
      createSupplierPaymentWithAllocations: vi.fn().mockResolvedValue({
        id: "sp-1",
        tenantId: makePrincipal().tenantId,
        branchId,
        branchCode: "MAIN",
        branchName: "Main",
        supplierId,
        supplierCode: "SUP-1",
        supplierName: "Supplier 1",
        paymentNumber: "SPAY-2026-00001",
        paymentMethod: "BANK_TRANSFER",
        cashierSessionId: null,
        totalAmount: "500.00",
        paidAt: now,
        referenceNo: null,
        notes: null,
        createdById: makePrincipal().actorId,
        createdAt: now,
        allocations: [],
      }),
    } as unknown as PurchaseRepositoryPort;

    const numberSequencePort: NumberSequencePort = {
      nextSequenceNumber: vi.fn().mockImplementation(async () => {
        callOrder.push("seq:SUPPLIER_PAYMENT");
        return "SPAY-2026-00001";
      }),
    };

    const service = new PurchasesService(
      unitOfWork,
      purchaseRepo,
      numberSequencePort,
      idempotencyPort,
      calendarPort,
      {} as InventoryFacade,
      auditLogsFacade,
      cashFacade,
    );

    await service.recordSupplierPayment(makePrincipal(), "idem-explicit", {
      branchId,
      supplierId,
      paymentMethod: "BANK_TRANSFER",
      totalAmount: "500",
      allocations: [{ supplierInvoiceId: invoiceId, amount: "500" }],
    });

    expect(callOrder).toEqual([
      "lock:supplier",
      `lock:purchases:${purchaseId}`,
      `lock:invoices:${invoiceId}`,
      "seq:SUPPLIER_PAYMENT",
    ]);

    callOrder.length = 0;

    await service.recordSupplierPayment(makePrincipal(), "idem-auto", {
      branchId,
      supplierId,
      paymentMethod: "BANK_TRANSFER",
      totalAmount: "500",
      autoAllocate: true,
    });

    expect(callOrder).toEqual([
      "lock:supplier",
      "read:openInvoiceRefs",
      `lock:purchases:${purchaseId}`,
      `lock:invoices:${invoiceId}`,
      "seq:SUPPLIER_PAYMENT",
    ]);
  });

  it("createPurchaseReturn locks purchase before invoice and applies stock movements sorted by productId ASC before nextSequenceNumber", async () => {
    const callOrder: string[] = [];
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade } = makeDeps();
    const now = new Date("2026-12-01T00:00:00.000Z");

    const purchaseId = "01930000-0000-7000-8000-000000000501";
    const invoiceId = "01930000-0000-7000-8000-000000000601";
    const branchId = "01930000-0000-7000-8000-000000000050";
    const supplierId = "01930000-0000-7000-8000-000000000701";
    const prodA = "00000000-0000-7000-8000-00000000000a";
    const prodB = "00000000-0000-7000-8000-00000000000b";

    const purchaseRepo = {
      findBranchIdById: vi.fn().mockResolvedValue(branchId),
      lockPurchaseForMutation: vi.fn().mockImplementation(async () => {
        callOrder.push("lock:purchase");
        return {
          id: purchaseId,
          branchId,
          supplierId,
          status: "RECEIVED" as const,
          approvedAt: now,
          subtotal: "2000.00",
          discountAmount: "0.00",
          totalAmount: "2000.00",
          paidAmount: "0.00",
          returnedAmount: "0.00",
          creditedAmount: "0.00",
          outstandingAmount: "2000.00",
          items: [
            {
              id: "pi-b",
              productId: prodB,
              unitId: "u-1",
              unitAllowsDecimal: false,
              orderedQuantity: "5.0000",
              receivedQuantity: "5.0000",
              returnedQuantity: "0.0000",
              conversionFactor: "1.000000",
              baseQuantity: "5.0000",
              unitCost: "200.00",
              taxAmount: "0.00",
            },
            {
              id: "pi-a",
              productId: prodA,
              unitId: "u-1",
              unitAllowsDecimal: false,
              orderedQuantity: "5.0000",
              receivedQuantity: "5.0000",
              returnedQuantity: "0.0000",
              conversionFactor: "1.000000",
              baseQuantity: "5.0000",
              unitCost: "200.00",
              taxAmount: "0.00",
            },
          ],
        };
      }),
      lockSupplierInvoiceForMutation: vi.fn().mockImplementation(async () => {
        callOrder.push("lock:invoice");
        return {
          id: invoiceId,
          branchId,
          purchaseId,
          supplierId,
          status: "OPEN" as const,
          totalAmount: "2000.00",
          paidAmount: "0.00",
          creditedAmount: "0.00",
          outstandingAmount: "2000.00",
        };
      }),
      createPurchaseReturnAndUpdateBalances: vi.fn().mockResolvedValue({
        id: "pr-1",
        tenantId: makePrincipal().tenantId,
        branchId,
        purchaseId,
        supplierId,
        supplierInvoiceId: invoiceId,
        returnNumber: "PR-2026-00001",
        reason: "Damaged",
        returnedAt: now,
        totalReturnAmount: "400.00",
        apCreditApplied: "400.00",
        refundDueAmount: "0.00",
        createdById: makePrincipal().actorId,
        createdAt: now,
        items: [],
      }),
    } as unknown as PurchaseRepositoryPort;

    const inventoryFacade = {
      applyStockMovementInCurrentTx: vi
        .fn()
        .mockImplementation(async (input: { productId: string }) => {
          callOrder.push(`move:${input.productId}`);
        }),
    } as unknown as InventoryFacade;

    const numberSequencePort: NumberSequencePort = {
      nextSequenceNumber: vi.fn().mockImplementation(async (_t: string, docType: string) => {
        callOrder.push(`seq:${docType}`);
        return "PR-2026-00001";
      }),
    };

    const service = new PurchasesService(
      unitOfWork,
      purchaseRepo,
      numberSequencePort,
      idempotencyPort,
      calendarPort,
      inventoryFacade,
      auditLogsFacade,
      cashFacade,
    );

    await service.createPurchaseReturn(makePrincipal(), purchaseId, "idem-ret", {
      supplierInvoiceId: invoiceId,
      reason: "Damaged",
      items: [
        { purchaseItemId: "pi-b", quantityToReturn: "1" },
        { purchaseItemId: "pi-a", quantityToReturn: "1" },
      ],
    });

    expect(callOrder).toEqual([
      "lock:purchase",
      "lock:invoice",
      `move:${prodA}`,
      `move:${prodB}`,
      "seq:PURCHASE_RETURN",
    ]);
  });
});
