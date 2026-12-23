import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import type { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import type { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import type { SettingsFacade } from "../../settings/application/settings.facade.js";
import type {
  PurchaseDetailRecord,
  PurchaseRepositoryPort,
} from "../domain/purchase.repository.js";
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

function makePurchaseDetail(overrides: Partial<PurchaseDetailRecord> = {}): PurchaseDetailRecord {
  const now = new Date("2026-12-23T00:00:00.000Z");
  return {
    id: "01930000-0000-7000-8000-000000000501",
    tenantId: makePrincipal().tenantId,
    branchId: "01930000-0000-7000-8000-000000000050",
    branchCode: "MAIN",
    branchName: "Main Branch",
    supplierId: "01930000-0000-7000-8000-000000000701",
    supplierCode: "SUP-1",
    supplierName: "Yangon Electrical",
    purchaseNumber: "PO-2026-00010",
    status: "DRAFT",
    purchasedAt: now,
    dueAt: null,
    receivedAt: null,
    receivedById: null,
    subtotal: "500000.00",
    discountAmount: "0.00",
    taxTotal: "0.00",
    totalAmount: "500000.00",
    paidAmount: "0.00",
    returnedAmount: "0.00",
    creditedAmount: "0.00",
    outstandingAmount: "500000.00",
    notes: null,
    approvedById: null,
    approvedAt: null,
    createdById: makePrincipal().actorId,
    createdAt: now,
    updatedAt: now,
    items: [
      {
        id: "pi-1",
        productId: "prod-1",
        sku: "WIRE-2.5",
        productName: "THW Wire 2.5mm",
        unitId: "u-1",
        unitCode: "ROLL",
        unitAllowsDecimal: false,
        orderedQuantity: "10.0000",
        receivedQuantity: "0.0000",
        returnedQuantity: "0.0000",
        conversionFactor: "1.000000",
        baseQuantity: "10.0000",
        unitCost: "50000.00",
        taxAmount: "0.00",
        lineTotal: "500000.00",
      },
    ],
    goodsReceipts: [],
    supplierInvoices: [],
    payments: [],
    returns: [],
    ...overrides,
  };
}

describe("PurchasesService internal controls (Three-Way Match, Maker-Checker & Reorder Queue)", () => {
  it("disables PO auto-approve and blocks creator self-approval above maker-checker threshold, allowing an independent checker", async () => {
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade } = makeDeps();
    const maker = {
      ...makePrincipal(),
      permissions: ["purchases.write", "purchases.approve"],
    };
    const checker: StaffTenantContext = {
      ...maker,
      actorId: "01930000-0000-7000-8000-000000000099",
    };

    const settingsFacade = {
      getThreeWayMatchConfigInCurrentTx: vi.fn().mockResolvedValue({
        requireGrnBeforeBill: false,
        tolerancePercent: "0.00",
        toleranceAmount: "0.00",
      }),
      getMakerCheckerConfigInCurrentTx: vi.fn().mockResolvedValue({
        enabled: true,
        enforcePurchaseApproval: true,
        purchaseApprovalThreshold: "100000.00",
        enforceStockAdjustmentApproval: true,
        enforceStockCountApproval: true,
      }),
    } as unknown as SettingsFacade;

    const draftDetail = makePurchaseDetail({ createdById: maker.actorId });
    const approvedDetail = makePurchaseDetail({
      createdById: maker.actorId,
      approvedById: checker.actorId,
      approvedAt: new Date("2026-12-23T01:00:00.000Z"),
    });

    const purchaseRepo = {
      resolveDraftReferences: vi.fn().mockResolvedValue({
        branchId: draftDetail.branchId,
        supplierId: draftDetail.supplierId,
        supplierPaymentTermsDays: 0,
        lines: [
          {
            productId: "prod-1",
            unitId: "u-1",
            unitAllowsDecimal: false,
            conversionFactor: "1.000000",
          },
        ],
      }),
      createDraft: vi.fn().mockResolvedValue(draftDetail),
      lockPurchaseForMutation: vi.fn().mockResolvedValue({
        id: draftDetail.id,
        branchId: draftDetail.branchId,
        supplierId: draftDetail.supplierId,
        createdById: maker.actorId,
        status: "DRAFT",
        approvedAt: null,
        subtotal: "500000.00",
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: "500000.00",
        paidAmount: "0.00",
        returnedAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: "500000.00",
        items: [],
      }),
      markApproved: vi.fn().mockResolvedValue(approvedDetail),
    } as unknown as PurchaseRepositoryPort;

    const numberSequencePort: NumberSequencePort = {
      nextSequenceNumber: vi.fn().mockResolvedValue("PO-2026-00010"),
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
      settingsFacade,
    );

    const created = await service.createPurchase(maker, {
      branchId: draftDetail.branchId,
      supplierId: draftDetail.supplierId,
      items: [{ productId: "prod-1", orderedQuantity: "10", unitCost: "50000" }],
    });

    expect(purchaseRepo.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ approvedById: null, approvedAt: null }),
    );
    expect(created.approvalPolicy).toEqual({
      makerCheckerEnabled: true,
      requiresIndependentApproval: true,
      selfApprovalBlocked: true,
      thresholdAmount: "100000.00",
    });

    await expect(service.approvePurchase(maker, draftDetail.id)).rejects.toMatchObject({
      code: "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
      statusCode: 403,
    });

    const approved = await service.approvePurchase(checker, draftDetail.id);
    expect(approved.approvedById).toBe(checker.actorId);
    expect(approved.approvalPolicy.selfApprovalBlocked).toBe(false);
  });

  it("enforces Three-Way Match before billing (blocks no-GRN and over-billed variance, allows verified THREE_WAY_MATCH_OVERRIDE token)", async () => {
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade } = makeDeps();
    const principal = makePrincipal();
    const purchaseId = "01930000-0000-7000-8000-000000000501";
    const branchId = "01930000-0000-7000-8000-000000000050";
    const supplierId = "01930000-0000-7000-8000-000000000701";
    const now = new Date("2026-12-23T00:00:00.000Z");

    const settingsFacade = {
      getThreeWayMatchConfigInCurrentTx: vi.fn().mockResolvedValue({
        requireGrnBeforeBill: true,
        tolerancePercent: "1.00",
        toleranceAmount: "0.00",
      }),
      getMakerCheckerConfigInCurrentTx: vi.fn().mockResolvedValue({
        enabled: false,
        enforcePurchaseApproval: true,
        purchaseApprovalThreshold: "0.00",
        enforceStockAdjustmentApproval: true,
        enforceStockCountApproval: true,
      }),
    } as unknown as SettingsFacade;

    const approvalsFacade = {
      consumeExplicitApprovalInCurrentTx: vi.fn().mockResolvedValue({
        approvedById: "01930000-0000-7000-8000-000000000099",
        consumedApprovalId: "appr-3way-1",
      }),
    } as unknown as ApprovalsFacade;

    let receivedQuantity = "0.0000";
    const purchaseRepo = {
      findBranchIdById: vi.fn().mockResolvedValue(branchId),
      lockPurchaseForMutation: vi.fn().mockImplementation(async () => ({
        id: purchaseId,
        branchId,
        supplierId,
        createdById: principal.actorId,
        status: receivedQuantity === "0.0000" ? "DRAFT" : "PARTIALLY_RECEIVED",
        approvedAt: now,
        subtotal: "100000.00",
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: "100000.00",
        paidAmount: "0.00",
        returnedAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: "100000.00",
        items: [
          {
            id: "pi-1",
            productId: "prod-1",
            unitId: "u-1",
            unitAllowsDecimal: false,
            orderedQuantity: "10.0000",
            receivedQuantity,
            returnedQuantity: "0.0000",
            conversionFactor: "1.000000",
            baseQuantity: "10.0000",
            unitCost: "10000.00",
            taxAmount: "0.00",
          },
        ],
      })),
      sumNonVoidedInvoicesForPurchase: vi.fn().mockResolvedValue("0.00"),
      findSupplierPaymentTermsDays: vi.fn().mockResolvedValue(0),
      createSupplierInvoice: vi.fn().mockResolvedValue({
        id: "sinv-1",
        tenantId: principal.tenantId,
        branchId,
        supplierId,
        purchaseId,
        goodsReceiptId: null,
        invoiceNumber: "SINV-2026-00001",
        supplierReferenceNo: "REF-1",
        status: "OPEN",
        invoiceDate: now,
        creditTermDays: null,
        dueDate: null,
        subtotal: "60000.00",
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: "60000.00",
        paidAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: "60000.00",
        notes: null,
        createdById: principal.actorId,
        createdAt: now,
        updatedAt: now,
      }),
    } as unknown as PurchaseRepositoryPort;

    const service = new PurchasesService(
      unitOfWork,
      purchaseRepo,
      { nextSequenceNumber: vi.fn().mockResolvedValue("SINV-2026-00001") },
      idempotencyPort,
      calendarPort,
      {} as InventoryFacade,
      auditLogsFacade,
      cashFacade,
      settingsFacade,
      approvalsFacade,
    );

    // 1) No GRN yet -> blocked with THREE_WAY_MATCH_GRN_REQUIRED
    await expect(
      service.createSupplierInvoice(principal, purchaseId, "idem-no-grn", {
        subtotal: "50000",
      }),
    ).rejects.toMatchObject({ code: "THREE_WAY_MATCH_GRN_REQUIRED", statusCode: 422 });

    // 2) Receive 5 of 10 units (received value = 50,000); billing 60,000 exceeds 1% tolerance -> blocked
    receivedQuantity = "5.0000";
    await expect(
      service.createSupplierInvoice(principal, purchaseId, "idem-variance", {
        subtotal: "60000",
      }),
    ).rejects.toMatchObject({ code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED", statusCode: 422 });

    // 3) Supply valid THREE_WAY_MATCH_OVERRIDE token -> succeeds and consumes approval
    const res = await service.createSupplierInvoice(principal, purchaseId, "idem-override", {
      subtotal: "60000",
      approvalToken: "override-token-123",
    });
    expect(res.data.totalAmount).toBe("60000.00");
    expect(approvalsFacade.consumeExplicitApprovalInCurrentTx).toHaveBeenCalledWith(
      principal,
      expect.objectContaining({
        action: "THREE_WAY_MATCH_OVERRIDE",
        branchId,
        binding: { purchaseId, goodsReceiptId: "", totalAmount: "60000.00" },
        approvalToken: "override-token-123",
      }),
    );
  });

  it("plans reorder suggestions and creates idempotent DRAFT POs with PURCHASE_CREATED_FROM_REORDER audit log", async () => {
    const { unitOfWork, idempotencyPort, calendarPort, auditLogsFacade, cashFacade } = makeDeps();
    const principal = makePrincipal();
    const draftDetail = makePurchaseDetail();

    const purchaseRepo = {
      listReorderCandidates: vi.fn().mockResolvedValue([
        {
          branchId: draftDetail.branchId,
          branchCode: "MAIN",
          branchName: "Main Branch",
          branchNameSecondary: null,
          productId: "prod-1",
          sku: "WIRE-2.5",
          productName: "THW Wire 2.5mm",
          productNameSecondary: null,
          baseUnitId: "u-mtr",
          baseUnitCode: "MTR",
          baseUnitAllowsDecimal: true,
          purchaseUnitId: "u-roll",
          purchaseUnitCode: "ROLL",
          purchaseUnitAllowsDecimal: false,
          purchaseUnitConversionFactor: "90.000000",
          quantityOnHand: "20.0000",
          reservedQuantity: "0.0000",
          openOnOrderBaseQuantity: "0.0000",
          reorderLevel: "100.0000",
          averageCost: "500.0000",
          preferredSupplier: {
            supplierId: draftDetail.supplierId,
            supplierCode: "SUP-1",
            supplierName: "Yangon Electrical",
            supplierProductCode: "YEW-25",
            lastPurchasePrice: "550.0000",
            leadTimeDays: 2,
            isPreferred: true,
          },
        },
      ]),
      resolveDraftReferences: vi.fn().mockResolvedValue({
        branchId: draftDetail.branchId,
        supplierId: draftDetail.supplierId,
        supplierPaymentTermsDays: 7,
        lines: [
          {
            productId: "prod-1",
            unitId: "u-roll",
            unitAllowsDecimal: false,
            conversionFactor: "90.000000",
          },
        ],
      }),
      createDraft: vi.fn().mockResolvedValue(draftDetail),
    } as unknown as PurchaseRepositoryPort;

    const service = new PurchasesService(
      unitOfWork,
      purchaseRepo,
      { nextSequenceNumber: vi.fn().mockResolvedValue("PO-2026-00010") },
      idempotencyPort,
      calendarPort,
      {} as InventoryFacade,
      auditLogsFacade,
      cashFacade,
    );

    const queue = await service.getReorderSuggestions(principal, {});
    expect(queue.summary.readyToOrderItems).toBe(1);
    expect(queue.groups).toHaveLength(1);
    expect(queue.groups[0]!.items[0]!.suggestedOrderQuantity).toBe("2.0000");

    const created = await service.createDraftPurchasesFromReorder(principal, "idem-reorder", {
      drafts: [
        {
          branchId: draftDetail.branchId,
          supplierId: draftDetail.supplierId,
          items: [
            {
              productId: "prod-1",
              unitId: "u-roll",
              orderedQuantity: "2",
              unitCost: "49500",
            },
          ],
        },
      ],
    });

    expect(created.data.createdCount).toBe(1);
    expect(purchaseRepo.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({ approvedById: null, approvedAt: null }),
    );
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({ action: "PURCHASE_CREATED_FROM_REORDER" }),
    );
  });
});
