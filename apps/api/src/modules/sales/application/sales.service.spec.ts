import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { TenantCalendarPort } from "../../../common/application/tenant-calendar.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { THROTTLE_METADATA_KEY } from "../../../common/presentation/guards/throttle.decorator.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import type { BatchSaleOutOversoldItem } from "../../inventory/application/inventory.facade.js";
import type { DiscountOverrideFacade } from "../../invoices/application/discount-override.facade.js";
import type { InvoicesFacade } from "../../invoices/application/invoices.facade.js";
import type { InvoiceDetailRecord } from "../../invoices/domain/invoice.repository.js";
import type {
  CompletedSaleByIdempotencyKeyRecord,
  OfflineSyncConflictRecord,
  SaleRecord,
  SaleRepositoryPort,
} from "../domain/sale.repository.js";
import type { ComputedCartResult } from "../domain/sales-calculator.js";
import { SalesController } from "../presentation/sales.controller.js";
import { OfflineSyncSalesBatchDto } from "../presentation/sales.dto.js";
import { type OfflineSyncSaleItemInput, SalesService } from "./sales.service.js";

const TENANT_ID = "01930000-0000-7000-8000-000000000999";
const BRANCH_ID = "01930000-0000-7000-8000-000000000050";
const OTHER_BRANCH_ID = "01930000-0000-7000-8000-000000000051";
const CUSTOMER_ID = "01930000-0000-7000-8000-000000000060";
const PRODUCT_ID = "01930000-0000-7000-8000-000000000301";
const UNIT_ID = "01930000-0000-7000-8000-000000000010";
const ACTOR_ID = "01930000-0000-7000-8000-000000000001";
const SESSION_ID = "01930000-0000-7000-8000-000000000801";

function makeStaffPrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorId: ACTOR_ID,
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: TENANT_ID,
    membershipId: "01930000-0000-7000-8000-000000000011",
    permissions: ["sales.create", "payments.write", "inventory.read", "inventory.adjust"],
    allowedBranchIds: [BRANCH_ID],
    requestId: "req-offline-sync",
    ...overrides,
  };
}

function makeComputedCart(overrides: Partial<ComputedCartResult> = {}): ComputedCartResult {
  return {
    lines: [
      {
        productId: PRODUCT_ID,
        unitId: UNIT_ID,
        descriptionSnapshot: "Copper Wire 2.5mm",
        quantity: "2.0000",
        conversionFactor: "1.000000",
        baseQuantity: "2.0000",
        catalogUnitPrice: "5000.00",
        actualUnitPrice: "5000.00",
        lineSubtotal: "10000.00",
        discountType: null,
        discountValue: null,
        itemDiscountAmount: "0.00",
        allocatedInvoiceDiscountAmount: "0.00",
        discountAmount: "0.00",
        taxRate: "0.00",
        taxAmount: "0.00",
        lineTotal: "10000.00",
      },
    ],
    catalogSubtotal: "10000.00",
    subtotal: "10000.00",
    linePriceReductionTotal: "0.00",
    lineDiscountTotal: "0.00",
    invoiceDiscountType: null,
    invoiceDiscountValue: null,
    invoiceDiscountAmount: "0.00",
    discountTotal: "0.00",
    taxTotal: "0.00",
    grandTotal: "10000.00",
    effectiveDiscountAmount: "0.00",
    effectiveDiscountPercent: "0.00",
    callerMaxDiscountPercent: "5.00",
    requiresDiscountOverride: false,
    cartPayloadHash: "hash-cart-1",
    ...overrides,
  };
}

function makeOfflineItem(
  overrides: Partial<OfflineSyncSaleItemInput> = {},
): OfflineSyncSaleItemInput {
  return {
    idempotencyKey: "pos-off-00000001",
    offlineReceiptNumber: "OFF-MAIN-0001",
    offlineSoldAt: new Date(Date.now() - 60_000).toISOString(),
    branchId: BRANCH_ID,
    customerId: CUSTOMER_ID,
    notes: "Counter offline sale",
    items: [{ productId: PRODUCT_ID, unitId: UNIT_ID, quantity: "2.0000" }],
    invoiceDiscount: null,
    payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
    ...overrides,
  };
}

function makeSaleRecord(
  id: string,
  saleNumber: string,
  overrides: Partial<SaleRecord> = {},
): SaleRecord {
  const now = new Date();
  return {
    id,
    tenantId: TENANT_ID,
    branchId: BRANCH_ID,
    branchCode: "MAIN",
    branchName: "Main Shop",
    customerId: CUSTOMER_ID,
    customerCode: "WALK-IN",
    customerName: "Walk-In",
    saleNumber,
    channel: "POS",
    status: "COMPLETED",
    soldAt: now,
    cashierId: ACTOR_ID,
    discountType: null,
    discountValue: null,
    discountReason: null,
    notes: null,
    invoiceId: null,
    invoiceNumber: null,
    offlineReceiptNumber: null,
    offlineSoldAt: null,
    isLateOfflineSync: false,
    reconciliationStatus: "NONE",
    createdAt: now,
    updatedAt: now,
    items: [],
    ...overrides,
  };
}

function makeInvoiceDetail(id: string, invoiceNumber: string, saleId: string): InvoiceDetailRecord {
  const now = new Date();
  return {
    id,
    tenantId: TENANT_ID,
    branchId: BRANCH_ID,
    branchCode: "MAIN",
    branchName: "Main Shop",
    customerId: CUSTOMER_ID,
    customerCode: "WALK-IN",
    customerName: "Walk-In",
    saleId,
    invoiceNumber,
    originalInvoiceNumber: null,
    sourceType: "LIVE_SALE",
    status: "FINALIZED",
    issuedAt: now,
    dueAt: null,
    finalizedAt: now,
    subtotal: "10000.00",
    discountTotal: "0.00",
    taxTotal: "0.00",
    grandTotal: "10000.00",
    paidTotal: "10000.00",
    creditedTotal: "0.00",
    returnedTotal: "0.00",
    outstandingAmount: "0.00",
    notes: null,
    createdById: ACTOR_ID,
    overrideApprovedById: null,
    cashierName: "Cashier",
    voidedById: null,
    voidedByName: null,
    voidReason: null,
    voidedAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    items: [],
    discounts: [],
    paymentAllocations: [],
    returns: [],
  } as unknown as InvoiceDetailRecord;
}

function buildHarness(options?: {
  readonly oversoldByReceipt?: ReadonlyMap<string, readonly BatchSaleOutOversoldItem[]>;
  readonly computedCart?: ComputedCartResult;
  readonly timezone?: string;
  readonly sessionOpenedAt?: Date | null;
}) {
  let saleSeq = 0;
  let invSeq = 0;
  const txCalls: number[] = [];
  const processedReceipts: string[] = [];
  const idempotencyStore = new Map<string, unknown>();

  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      txCalls.push(txCalls.length + 1);
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };

  const idempotencyPort: IdempotencyPort = {
    async executeIdempotent(params) {
      const storeKey = `${params.endpoint}:${params.idempotencyKey}`;
      if (idempotencyStore.has(storeKey)) {
        return {
          replayed: true,
          statusCode: params.successStatusCode,
          data: idempotencyStore.get(storeKey) as Awaited<ReturnType<typeof params.work>>,
        };
      }
      const data = await params.work();
      idempotencyStore.set(storeKey, data);
      return { replayed: false, statusCode: params.successStatusCode, data };
    },
  };

  const numberSequencePort: NumberSequencePort = {
    nextSequenceNumber: vi.fn().mockImplementation(async () => {
      saleSeq += 1;
      return `SAL-2027-${String(saleSeq).padStart(5, "0")}`;
    }),
  };

  const createSale = vi.fn().mockImplementation(async (input) => {
    if (input.offlineReceiptNumber) {
      processedReceipts.push(input.offlineReceiptNumber);
    }
    return makeSaleRecord(input.id, input.saleNumber, {
      soldAt: input.soldAt,
      offlineReceiptNumber: input.offlineReceiptNumber ?? null,
      offlineSoldAt: input.offlineSoldAt ?? null,
      isLateOfflineSync: input.isLateOfflineSync ?? false,
      reconciliationStatus: input.reconciliationStatus ?? "NONE",
    });
  });
  const updateSaleReconciliationStatus = vi.fn().mockResolvedValue(undefined);
  const createOfflineSyncConflicts = vi.fn().mockResolvedValue(undefined);
  const listOfflineSyncConflicts = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
  const lockOfflineSyncConflictForUpdate = vi.fn().mockResolvedValue(null);
  const resolveOfflineSyncConflict = vi.fn();
  const countOpenOfflineSyncConflictsForSale = vi.fn().mockResolvedValue(0);
  const findCompletedByIdempotencyKey = vi.fn().mockResolvedValue(null);

  const saleRepo = {
    createSale,
    updateSaleReconciliationStatus,
    createOfflineSyncConflicts,
    listOfflineSyncConflicts,
    lockOfflineSyncConflictForUpdate,
    resolveOfflineSyncConflict,
    countOpenOfflineSyncConflictsForSale,
    findCompletedByIdempotencyKey,
    findBranchIdById: vi.fn().mockResolvedValue(BRANCH_ID),
  } as unknown as SaleRepositoryPort;

  const calculateCartPreviewInCurrentTx = vi.fn().mockResolvedValue({
    context: { allowNegativeStock: false },
    computed: options?.computedCart ?? makeComputedCart(),
  });

  const createAndFinalizeFromCheckoutInCurrentTx = vi.fn().mockImplementation(async (input) => {
    invSeq += 1;
    const invNumber = `INV-2027-${String(invSeq).padStart(5, "0")}`;
    const lastReceipt = processedReceipts[processedReceipts.length - 1] ?? "";
    const oversoldItems = options?.oversoldByReceipt?.get(lastReceipt) ?? [];
    return {
      invoice: makeInvoiceDetail(`inv-${invSeq}`, invNumber, input.saleId ?? "sale"),
      payments: [],
      overrideApprovedById: null,
      oversoldItems,
    };
  });

  const invoicesFacade = {
    calculateCartPreviewInCurrentTx,
    createAndFinalizeFromCheckoutInCurrentTx,
  } as unknown as InvoicesFacade;

  const auditRecordInCurrentTx = vi.fn().mockResolvedValue(undefined);
  const auditLogsFacade = {
    recordInCurrentTx: auditRecordInCurrentTx,
  } as unknown as AuditLogsFacade;

  const assertBusinessDateOpenInCurrentTx = vi.fn().mockResolvedValue("2027-01-01");
  const resolveCashContextInCurrentTx = vi.fn().mockResolvedValue({
    cashierSessionId: SESSION_ID,
    openedAt:
      options?.sessionOpenedAt !== undefined
        ? options.sessionOpenedAt
        : new Date(Date.now() - 3_600_000),
  });
  const cashFacade = {
    assertBusinessDateOpenInCurrentTx,
    resolveCashContextInCurrentTx,
  } as unknown as CashManagementFacade;

  const calendarPort: TenantCalendarPort = {
    getTenantCalendar: vi.fn().mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: options?.timezone ?? "Asia/Yangon",
      defaultCurrency: "MMK",
      currencyScale: 0,
    }),
    invalidateTenant: vi.fn(),
  };

  const service = new SalesService(
    unitOfWork,
    saleRepo,
    numberSequencePort,
    idempotencyPort,
    invoicesFacade,
    {} as DiscountOverrideFacade,
    auditLogsFacade,
    cashFacade,
    calendarPort,
  );

  return {
    service,
    txCalls,
    processedReceipts,
    createSale,
    updateSaleReconciliationStatus,
    createOfflineSyncConflicts,
    listOfflineSyncConflicts,
    lockOfflineSyncConflictForUpdate,
    resolveOfflineSyncConflict,
    countOpenOfflineSyncConflictsForSale,
    findCompletedByIdempotencyKey,
    calculateCartPreviewInCurrentTx,
    createAndFinalizeFromCheckoutInCurrentTx,
    auditRecordInCurrentTx,
    assertBusinessDateOpenInCurrentTx,
    resolveCashContextInCurrentTx,
  };
}

describe("SalesService.syncOfflineSalesBatch (ADR-0028)", () => {
  it("sorts incoming sales chronologically by offlineSoldAt ASC (tie-breaking by array index) and replays idempotently as ALREADY_SYNCED", async () => {
    const h = buildHarness();
    const principal = makeStaffPrincipal();
    const baseMs = Date.now() - 600_000;
    const tEarly = new Date(baseMs).toISOString();
    const tMid = new Date(baseMs + 60_000).toISOString();
    const tLate = new Date(baseMs + 120_000).toISOString();

    const batch = [
      makeOfflineItem({
        idempotencyKey: "pos-off-late-0001",
        offlineReceiptNumber: "OFF-LATE",
        offlineSoldAt: tLate,
      }),
      makeOfflineItem({
        idempotencyKey: "pos-off-early-001",
        offlineReceiptNumber: "OFF-EARLY-1",
        offlineSoldAt: tEarly,
      }),
      makeOfflineItem({
        idempotencyKey: "pos-off-mid-00001",
        offlineReceiptNumber: "OFF-MID",
        offlineSoldAt: tMid,
      }),
      makeOfflineItem({
        idempotencyKey: "pos-off-early-002",
        offlineReceiptNumber: "OFF-EARLY-2",
        offlineSoldAt: tEarly,
      }),
    ];

    const first = await h.service.syncOfflineSalesBatch(principal, { sales: batch });
    expect(h.processedReceipts).toEqual(["OFF-EARLY-1", "OFF-EARLY-2", "OFF-MID", "OFF-LATE"]);
    expect(first.totalReceived).toBe(4);
    expect(first.syncedCount).toBe(4);
    expect(first.oversoldCount).toBe(0);
    expect(first.alreadySyncedCount).toBe(0);
    expect(first.rejectedCount).toBe(0);
    expect(h.txCalls).toHaveLength(4);

    // Retry the exact same batch -> all 4 replay as ALREADY_SYNCED without re-creating sales
    const replay = await h.service.syncOfflineSalesBatch(principal, { sales: batch });
    expect(replay.totalReceived).toBe(4);
    expect(replay.syncedCount).toBe(0);
    expect(replay.alreadySyncedCount).toBe(4);
    expect(replay.results.every((r) => r.status === "ALREADY_SYNCED")).toBe(true);
    expect(replay.results[0]?.saleId).toBe(first.results[0]?.saleId);
    expect(replay.results[0]?.invoiceNumber).toBe(first.results[0]?.invoiceNumber);
    expect(h.createSale).toHaveBeenCalledTimes(4);
  });

  it("finalizes oversold offline sales with SYNCED_OVERSOLD, reconciliationStatus=OVERSOLD_OFFLINE, offline_sync_conflicts, and audit log", async () => {
    const oversoldList: BatchSaleOutOversoldItem[] = [
      {
        productId: PRODUCT_ID,
        requestedBaseQty: "5.0000",
        availableBeforeBaseQty: "2.0000",
        balanceAfterBaseQty: "-3.0000",
        shortfallBaseQty: "3.0000",
      },
    ];
    const h = buildHarness({
      oversoldByReceipt: new Map([["OFF-OVERSOLD-1", oversoldList]]),
    });

    const response = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [makeOfflineItem({ offlineReceiptNumber: "OFF-OVERSOLD-1" })],
    });

    expect(response.syncedCount).toBe(0);
    expect(response.oversoldCount).toBe(1);
    expect(response.results[0]).toMatchObject({
      status: "SYNCED_OVERSOLD",
      offlineReceiptNumber: "OFF-OVERSOLD-1",
      reconciliationStatus: "OVERSOLD_OFFLINE",
      oversoldItems: oversoldList,
    });

    expect(h.createAndFinalizeFromCheckoutInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        allowNegativeStock: true,
        cashierSessionId: SESSION_ID,
      }),
    );
    expect(h.updateSaleReconciliationStatus).toHaveBeenCalledWith(
      response.results[0]?.saleId,
      "OVERSOLD_OFFLINE",
    );
    expect(h.createOfflineSyncConflicts).toHaveBeenCalledWith([
      expect.objectContaining({
        tenantId: TENANT_ID,
        branchId: BRANCH_ID,
        saleId: response.results[0]?.saleId,
        invoiceId: response.results[0]?.invoiceId,
        productId: PRODUCT_ID,
        offlineReceiptNumber: "OFF-OVERSOLD-1",
        conflictType: "OVERSOLD_OFFLINE",
        requestedBaseQty: "5.0000",
        availableBeforeBaseQty: "2.0000",
        balanceAfterBaseQty: "-3.0000",
        shortfallBaseQty: "3.0000",
      }),
    ]);
    expect(h.auditRecordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "OFFLINE_SALE_SYNCED",
        newValues: expect.objectContaining({
          offlineReceiptNumber: "OFF-OVERSOLD-1",
          reconciliationStatus: "OVERSOLD_OFFLINE",
          oversoldCount: 1,
        }),
      }),
    );
  });

  it("isolates per-item rejections (credit sale, over-cap discount, invalid timestamp, forbidden payment method, branch scope) without blocking valid sibling sales", async () => {
    const h = buildHarness();
    h.calculateCartPreviewInCurrentTx.mockImplementation(async (_principal, req) => {
      if (req.invoiceDiscount?.discountValue === "25.00") {
        return {
          context: { allowNegativeStock: false },
          computed: makeComputedCart({
            requiresDiscountOverride: true,
            effectiveDiscountPercent: "25.00",
            callerMaxDiscountPercent: "5.00",
          }),
        };
      }
      return {
        context: { allowNegativeStock: false },
        computed: makeComputedCart(),
      };
    });

    const nowMs = Date.now();
    const res = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        // 1. Partial payment (credit sale) -> REJECTED
        makeOfflineItem({
          idempotencyKey: "pos-off-rej-credit",
          offlineReceiptNumber: "OFF-CREDIT",
          offlineSoldAt: new Date(nowMs - 500_000).toISOString(),
          payments: [{ paymentMethod: "CASH", amount: "4000.00" }],
        }),
        // 2. Over-cap discount -> REJECTED
        makeOfflineItem({
          idempotencyKey: "pos-off-rej-disc",
          offlineReceiptNumber: "OFF-DISC",
          offlineSoldAt: new Date(nowMs - 400_000).toISOString(),
          invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "25.00" },
        }),
        // 3. Future timestamp (> 5 min) -> REJECTED
        makeOfflineItem({
          idempotencyKey: "pos-off-rej-time",
          offlineReceiptNumber: "OFF-FUTURE",
          offlineSoldAt: new Date(nowMs + 10 * 60_000).toISOString(),
        }),
        // 4. Online-only CREDIT_NOTE tender -> REJECTED
        makeOfflineItem({
          idempotencyKey: "pos-off-rej-cnote",
          offlineReceiptNumber: "OFF-CNOTE",
          offlineSoldAt: new Date(nowMs - 300_000).toISOString(),
          payments: [{ paymentMethod: "CREDIT_NOTE", amount: "10000.00" }],
        }),
        // 5. Cross-branch unauthorized -> REJECTED
        makeOfflineItem({
          idempotencyKey: "pos-off-rej-branch",
          offlineReceiptNumber: "OFF-OTHER-BR",
          offlineSoldAt: new Date(nowMs - 200_000).toISOString(),
          branchId: OTHER_BRANCH_ID,
        }),
        // 6. Valid sibling sale -> SYNCED cleanly!
        makeOfflineItem({
          idempotencyKey: "pos-off-valid-001",
          offlineReceiptNumber: "OFF-VALID",
          offlineSoldAt: new Date(nowMs - 100_000).toISOString(),
        }),
      ],
    });

    expect(res.totalReceived).toBe(6);
    expect(res.syncedCount).toBe(1);
    expect(res.rejectedCount).toBe(5);

    const byReceipt = new Map(res.results.map((r) => [r.offlineReceiptNumber, r]));
    expect(byReceipt.get("OFF-CREDIT")).toMatchObject({
      status: "REJECTED",
      errorCode: "OFFLINE_CREDIT_SALE_NOT_ALLOWED",
    });
    expect(byReceipt.get("OFF-DISC")).toMatchObject({
      status: "REJECTED",
      errorCode: "OFFLINE_DISCOUNT_OVERRIDE_REQUIRED",
    });
    expect(byReceipt.get("OFF-FUTURE")).toMatchObject({
      status: "REJECTED",
      errorCode: "INVALID_OFFLINE_TIMESTAMP",
    });
    expect(byReceipt.get("OFF-CNOTE")).toMatchObject({
      status: "REJECTED",
      errorCode: "OFFLINE_PAYMENT_METHOD_NOT_ALLOWED",
    });
    expect(byReceipt.get("OFF-OTHER-BR")).toMatchObject({
      status: "REJECTED",
      errorCode: "BRANCH_ACCESS_DENIED",
    });
    expect(byReceipt.get("OFF-VALID")).toMatchObject({
      status: "SYNCED",
      reconciliationStatus: "NONE",
    });
  });

  it("flags isLateOfflineSync=true with LATE_OFFLINE_SYNC audit tag when offlineSoldAt is from a prior business date while settling against today's open session", async () => {
    const h = buildHarness({ timezone: "Asia/Yangon" });
    const yesterday = new Date(Date.now() - 48 * 60 * 60 * 1000);

    const res = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-off-late-day-1",
          offlineReceiptNumber: "OFF-YESTERDAY",
          offlineSoldAt: yesterday.toISOString(),
        }),
      ],
    });

    expect(res.syncedCount).toBe(1);
    expect(res.results[0]).toMatchObject({
      status: "SYNCED",
      isLateOfflineSync: true,
    });

    // Period lock & cash drawer checked against syncNow (today), NEVER yesterday's closed date!
    const checkedOpenDate = h.assertBusinessDateOpenInCurrentTx.mock.calls[0]?.[2] as Date;
    expect(checkedOpenDate.getTime()).toBeGreaterThan(yesterday.getTime() + 24 * 60 * 60 * 1000);

    // Sale.soldAt & Invoice.issuedAt preserve counter chronology (offlineSoldAt)
    expect(h.createSale).toHaveBeenCalledWith(
      expect.objectContaining({
        soldAt: yesterday,
        offlineSoldAt: yesterday,
        isLateOfflineSync: true,
      }),
    );
    expect(h.createAndFinalizeFromCheckoutInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        issuedAt: yesterday,
        allowNegativeStock: true,
      }),
    );

    expect(h.auditRecordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "OFFLINE_SALE_SYNCED",
        newValues: expect.objectContaining({
          isLateOfflineSync: true,
          auditTag: "LATE_OFFLINE_SYNC",
          tags: expect.arrayContaining(["LATE_OFFLINE_SYNC"]),
        }),
      }),
    );
  });

  it("flags isLateOfflineSync=true with LATE_OFFLINE_SYNC audit tag for a same-day offline sale made before the active open shift openedAt", async () => {
    const nowMs = Date.now();
    const sessionOpenedAt = new Date(nowMs - 5 * 60_000); // Afternoon shift opened 5 min ago
    const morningShiftSaleAt = new Date(nowMs - 20 * 60_000); // Captured 20 min ago (same business date, prior closed shift)
    const inShiftSaleAt = new Date(nowMs - 1 * 60_000); // Captured 1 min ago (inside active shift)

    const h = buildHarness({ timezone: "Asia/Yangon", sessionOpenedAt });
    const res = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-off-same-day-prior-shift",
          offlineReceiptNumber: "OFF-PRIOR-SHIFT",
          offlineSoldAt: morningShiftSaleAt.toISOString(),
        }),
        makeOfflineItem({
          idempotencyKey: "pos-off-same-day-in-shift",
          offlineReceiptNumber: "OFF-IN-SHIFT",
          offlineSoldAt: inShiftSaleAt.toISOString(),
        }),
      ],
    });

    expect(res.syncedCount).toBe(2);
    expect(res.results[0]).toMatchObject({
      status: "SYNCED",
      offlineReceiptNumber: "OFF-PRIOR-SHIFT",
      isLateOfflineSync: true,
    });
    expect(res.results[1]).toMatchObject({
      status: "SYNCED",
      offlineReceiptNumber: "OFF-IN-SHIFT",
      isLateOfflineSync: false,
    });

    expect(h.auditRecordInCurrentTx).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        action: "OFFLINE_SALE_SYNCED",
        newValues: expect.objectContaining({
          offlineReceiptNumber: "OFF-PRIOR-SHIFT",
          isLateOfflineSync: true,
          auditTag: "LATE_OFFLINE_SYNC",
          tags: expect.arrayContaining(["LATE_OFFLINE_SYNC"]),
          sessionOpenedAt: sessionOpenedAt.toISOString(),
        }),
      }),
    );
    expect(h.auditRecordInCurrentTx).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        action: "OFFLINE_SALE_SYNCED",
        newValues: expect.objectContaining({
          offlineReceiptNumber: "OFF-IN-SHIFT",
          isLateOfflineSync: false,
          sessionOpenedAt: sessionOpenedAt.toISOString(),
        }),
      }),
    );
  });

  it("recovers cross-endpoint live-checkout mid-response timeout replays as ALREADY_SYNCED without duplicate writes and rejects mismatched payloads with IDEMPOTENCY_CONFLICT", async () => {
    const h = buildHarness();
    const committedSale: CompletedSaleByIdempotencyKeyRecord = {
      id: "01930000-0000-7000-8000-000000000771",
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      saleNumber: "SAL-2027-00042",
      cashierId: ACTOR_ID,
      status: "COMPLETED",
      discountType: null,
      discountValue: null,
      invoiceId: "01930000-0000-7000-8000-000000000772",
      invoiceNumber: "INV-2027-00042",
      isLateOfflineSync: false,
      reconciliationStatus: "NONE",
      items: [
        {
          productId: PRODUCT_ID,
          unitId: UNIT_ID,
          quantity: "2.0000",
          actualUnitPrice: "5000.00",
          discountType: null,
          discountValue: null,
        },
      ],
      oversoldItems: [],
    };
    h.findCompletedByIdempotencyKey.mockImplementation(async (_tenantId, key) =>
      key === "pos-live-timeout-key-1" || key === "pos-live-timeout-key-mismatch"
        ? committedSale
        : null,
    );

    const matchingItem = makeOfflineItem({
      idempotencyKey: "pos-live-timeout-key-1",
      offlineReceiptNumber: "OFF-LIVE-FALLBACK",
      items: [
        {
          productId: PRODUCT_ID,
          unitId: UNIT_ID,
          quantity: "2",
          actualUnitPrice: "5000.00",
        },
      ],
      payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
    });

    // 1. Matching replay from live checkout -> ALREADY_SYNCED, zero duplicate writes
    const firstFallback = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [matchingItem],
    });
    expect(firstFallback.totalReceived).toBe(1);
    expect(firstFallback.syncedCount).toBe(0);
    expect(firstFallback.alreadySyncedCount).toBe(1);
    expect(firstFallback.rejectedCount).toBe(0);
    expect(firstFallback.results[0]).toMatchObject({
      status: "ALREADY_SYNCED",
      saleId: committedSale.id,
      saleNumber: committedSale.saleNumber,
      invoiceId: committedSale.invoiceId,
      invoiceNumber: committedSale.invoiceNumber,
      reconciliationStatus: "NONE",
      isLateOfflineSync: false,
    });
    expect(h.createSale).not.toHaveBeenCalled();
    expect(h.createAndFinalizeFromCheckoutInCurrentTx).not.toHaveBeenCalled();

    // 1b. Subsequent retry also hits idempotency cache as ALREADY_SYNCED
    const secondFallback = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [matchingItem],
    });
    expect(secondFallback.alreadySyncedCount).toBe(1);
    expect(secondFallback.results[0]?.status).toBe("ALREADY_SYNCED");

    // 2a. Mismatched item quantity reusing live-checkout key -> REJECTED (IDEMPOTENCY_CONFLICT)
    const qtyMismatch = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-live-timeout-key-mismatch",
          offlineReceiptNumber: "OFF-LIVE-TAMPERED-QTY",
          items: [
            {
              productId: PRODUCT_ID,
              unitId: UNIT_ID,
              quantity: "3.0000",
              actualUnitPrice: "5000.00",
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: "15000.00" }],
        }),
      ],
    });
    expect(qtyMismatch.rejectedCount).toBe(1);
    expect(qtyMismatch.results[0]).toMatchObject({
      status: "REJECTED",
      errorCode: "IDEMPOTENCY_CONFLICT",
    });

    // 2b. Different cashier reusing live-checkout key -> REJECTED (IDEMPOTENCY_CONFLICT)
    const otherCashier = makeStaffPrincipal({
      actorId: "01930000-0000-7000-8000-000000000099",
    });
    const cashierMismatch = await h.service.syncOfflineSalesBatch(otherCashier, {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-live-timeout-key-mismatch",
          offlineReceiptNumber: "OFF-LIVE-OTHER-CASHIER",
          items: [
            {
              productId: PRODUCT_ID,
              unitId: UNIT_ID,
              quantity: "2.0000",
              actualUnitPrice: "5000.00",
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
        }),
      ],
    });
    expect(cashierMismatch.rejectedCount).toBe(1);
    expect(cashierMismatch.results[0]).toMatchObject({
      status: "REJECTED",
      errorCode: "IDEMPOTENCY_CONFLICT",
    });
  });

  it("declares route-level @Throttle limits on POST /api/v1/sales/offline-sync", () => {
    const metadata = Reflect.getMetadata(
      THROTTLE_METADATA_KEY,
      SalesController.prototype.syncOfflineSalesBatch,
    );
    expect(metadata).toEqual({
      default: { limit: 20, ttl: 60_000 },
      identity: { limit: 10, ttl: 60_000 },
      tenant: { limit: 40, ttl: 60_000 },
    });
  });

  it("masks unexpected internal errors as OFFLINE_SYNC_INTERNAL_ERROR without leaking raw SQL/stack details", async () => {
    const h = buildHarness();
    h.createSale.mockRejectedValueOnce(new Error("raw postgres relation error: secret_table"));

    const res = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [makeOfflineItem({ offlineReceiptNumber: "OFF-ERR-MASK" })],
    });

    expect(res.rejectedCount).toBe(1);
    expect(res.results[0]).toMatchObject({
      status: "REJECTED",
      offlineReceiptNumber: "OFF-ERR-MASK",
      errorCode: "OFFLINE_SYNC_INTERNAL_ERROR",
    });
    expect(res.results[0]?.errorMessage).not.toContain("postgres");
    expect(res.results[0]?.errorMessage).not.toContain("secret_table");
  });

  it("keeps live POS checkout strictly blocking negative stock (allowNegativeStock: false)", async () => {
    const h = buildHarness();
    await h.service.checkout(makeStaffPrincipal(), "idem-live-pos-0001", {
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      channel: "POS",
      items: [{ productId: PRODUCT_ID, unitId: UNIT_ID, quantity: "2.0000" }],
      payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
    });

    expect(h.createAndFinalizeFromCheckoutInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        allowNegativeStock: false,
      }),
    );
  });
});

describe("SalesService offline conflict resolution (ADR-0028)", () => {
  function makeConflict(
    overrides: Partial<OfflineSyncConflictRecord> = {},
  ): OfflineSyncConflictRecord {
    const now = new Date("2027-01-01T10:00:00.000Z");
    return {
      id: "01930000-0000-7000-8000-000000000901",
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      branchCode: "MAIN",
      branchName: "Main Shop",
      saleId: "01930000-0000-7000-8000-000000000701",
      saleNumber: "SAL-2027-00001",
      invoiceId: "01930000-0000-7000-8000-000000000702",
      invoiceNumber: "INV-2027-00001",
      productId: PRODUCT_ID,
      sku: "WIRE-2.5MM",
      productName: "Copper Wire 2.5mm",
      baseUnitCode: "MTR",
      offlineReceiptNumber: "OFF-MAIN-0001",
      conflictType: "OVERSOLD_OFFLINE",
      status: "OPEN",
      requestedBaseQty: "5.0000",
      availableBeforeBaseQty: "2.0000",
      balanceAfterBaseQty: "-3.0000",
      shortfallBaseQty: "3.0000",
      resolvedAt: null,
      resolvedById: null,
      resolutionNote: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  it("flips Sale.reconciliationStatus to RESOLVED only when the last open conflict on that sale is resolved", async () => {
    const h = buildHarness();
    const openConflict = makeConflict();
    const resolvedConflict = makeConflict({
      status: "RESOLVED",
      resolvedById: ACTOR_ID,
      resolvedAt: new Date("2027-01-01T11:00:00.000Z"),
      resolutionNote: "Recounted shelf and posted adjustment",
    });

    h.lockOfflineSyncConflictForUpdate.mockResolvedValue(openConflict);
    h.resolveOfflineSyncConflict.mockResolvedValue(resolvedConflict);

    // First conflict resolved while 1 sibling conflict remains open -> Sale stays OVERSOLD_OFFLINE
    h.countOpenOfflineSyncConflictsForSale.mockResolvedValueOnce(1);
    const firstRes = await h.service.resolveOfflineSyncConflict(
      makeStaffPrincipal(),
      openConflict.id,
      { resolutionNote: "Recounted shelf and posted adjustment" },
    );
    expect(firstRes.status).toBe("RESOLVED");
    expect(h.updateSaleReconciliationStatus).not.toHaveBeenCalled();

    // Final conflict resolved (remainingOpenCount === 0) -> Sale flips to RESOLVED
    h.countOpenOfflineSyncConflictsForSale.mockResolvedValueOnce(0);
    await h.service.resolveOfflineSyncConflict(makeStaffPrincipal(), openConflict.id, {
      resolutionNote: "Recounted shelf and posted adjustment",
    });
    expect(h.updateSaleReconciliationStatus).toHaveBeenCalledWith(openConflict.saleId, "RESOLVED");
    expect(h.auditRecordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "OFFLINE_SYNC_CONFLICT_RESOLVED",
        newValues: expect.objectContaining({
          saleReconciliationResolved: true,
        }),
      }),
    );
  });

  it("rejects resolving an already-resolved conflict with 409 and rejects cross-branch resolution with 403", async () => {
    const h = buildHarness();
    const principal = makeStaffPrincipal({ allowedBranchIds: [BRANCH_ID] });

    h.lockOfflineSyncConflictForUpdate.mockResolvedValueOnce(
      makeConflict({ status: "RESOLVED", resolvedById: ACTOR_ID, resolvedAt: new Date() }),
    );
    await expect(
      h.service.resolveOfflineSyncConflict(principal, "01930000-0000-7000-8000-000000000901", {
        resolutionNote: "Duplicate resolve",
      }),
    ).rejects.toMatchObject({
      code: "OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED",
      statusCode: 409,
    });

    h.lockOfflineSyncConflictForUpdate.mockResolvedValueOnce(
      makeConflict({ branchId: OTHER_BRANCH_ID }),
    );
    await expect(
      h.service.resolveOfflineSyncConflict(principal, "01930000-0000-7000-8000-000000000901", {
        resolutionNote: "Cross branch attempt",
      }),
    ).rejects.toMatchObject({
      code: "BRANCH_ACCESS_DENIED",
      statusCode: 403,
    });
  });
});

describe("OfflineSyncSalesBatchDto strict validation", () => {
  it("accepts a valid 1-item batch and rejects empty batches, >50 batches, empty payments, and unknown fields", async () => {
    const validItem = makeOfflineItem();
    const validDto = plainToInstance(OfflineSyncSalesBatchDto, { sales: [validItem] });
    expect(await validate(validDto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(
      0,
    );

    const emptyBatch = plainToInstance(OfflineSyncSalesBatchDto, { sales: [] });
    expect(await validate(emptyBatch)).not.toHaveLength(0);

    const oversizedBatch = plainToInstance(OfflineSyncSalesBatchDto, {
      sales: Array.from({ length: 51 }, (_, i) => ({
        ...validItem,
        idempotencyKey: `pos-off-batch-${String(i).padStart(4, "0")}`,
      })),
    });
    expect(await validate(oversizedBatch)).not.toHaveLength(0);

    const unpaidBatch = plainToInstance(OfflineSyncSalesBatchDto, {
      sales: [{ ...validItem, payments: [] }],
    });
    expect(await validate(unpaidBatch)).not.toHaveLength(0);

    const withDraftSaleId = plainToInstance(OfflineSyncSalesBatchDto, {
      sales: [{ ...validItem, saleId: "01930000-0000-7000-8000-000000000701" }],
    });
    expect(
      await validate(withDraftSaleId, { whitelist: true, forbidNonWhitelisted: true }),
    ).not.toHaveLength(0);

    const withLineDiscount = plainToInstance(OfflineSyncSalesBatchDto, {
      sales: [
        {
          ...validItem,
          items: [
            {
              productId: PRODUCT_ID,
              unitId: UNIT_ID,
              quantity: "2.0000",
              discountType: "FIXED",
              discountValue: "500.00",
            },
          ],
        },
      ],
    });
    expect(
      await validate(withLineDiscount, { whitelist: true, forbidNonWhitelisted: true }),
    ).toHaveLength(0);
  });

  it("replays offline sync with matching line discount as ALREADY_SYNCED and rejects tampered line discount as IDEMPOTENCY_CONFLICT", async () => {
    const h = buildHarness();
    const committedSale: CompletedSaleByIdempotencyKeyRecord = {
      id: "01930000-0000-7000-8000-000000000781",
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      customerId: CUSTOMER_ID,
      saleNumber: "SAL-2027-00043",
      cashierId: ACTOR_ID,
      status: "COMPLETED",
      discountType: null,
      discountValue: null,
      invoiceId: "01930000-0000-7000-8000-000000000782",
      invoiceNumber: "INV-2027-00043",
      isLateOfflineSync: false,
      reconciliationStatus: "NONE",
      items: [
        {
          productId: PRODUCT_ID,
          unitId: UNIT_ID,
          quantity: "2.0000",
          actualUnitPrice: "5000.00",
          discountType: "PERCENTAGE",
          discountValue: "10.00",
        },
      ],
      oversoldItems: [],
    };
    h.findCompletedByIdempotencyKey.mockResolvedValue(committedSale);

    const okRes = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-line-disc-match-1",
          items: [
            {
              productId: PRODUCT_ID,
              unitId: UNIT_ID,
              quantity: "2",
              actualUnitPrice: "5000.00",
              discountType: "PERCENTAGE",
              discountValue: "10",
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: "9000.00" }],
        }),
      ],
    });
    expect(okRes.alreadySyncedCount).toBe(1);
    expect(okRes.rejectedCount).toBe(0);

    const conflictRes = await h.service.syncOfflineSalesBatch(makeStaffPrincipal(), {
      sales: [
        makeOfflineItem({
          idempotencyKey: "pos-line-disc-tamper-1",
          items: [
            {
              productId: PRODUCT_ID,
              unitId: UNIT_ID,
              quantity: "2",
              actualUnitPrice: "5000.00",
              discountType: "PERCENTAGE",
              discountValue: "15",
            },
          ],
          payments: [{ paymentMethod: "CASH", amount: "8500.00" }],
        }),
      ],
    });
    expect(conflictRes.rejectedCount).toBe(1);
    expect(conflictRes.results[0]?.errorCode).toBe("IDEMPOTENCY_CONFLICT");
  });
});
