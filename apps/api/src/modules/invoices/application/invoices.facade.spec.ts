import { describe, expect, it, vi } from "vitest";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import type { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import type { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import type { PaymentsFacade } from "../../payments/application/payments.facade.js";
import type { InvoiceRepositoryPort } from "../domain/invoice.repository.js";
import type { DiscountOverrideFacade } from "./discount-override.facade.js";
import { InvoicesFacade } from "./invoices.facade.js";

function makeStaffPrincipal(): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "tenant-1",
    actorId: "user-1",
    membershipId: "mem-1",
    isOwner: true,
    sessionKind: "PASSWORD",
    branchId: "branch-1",
    permissions: ["invoices.write"],
    requestId: "req-1",
  };
}

function buildFacade(options: {
  readonly currencyScale: number;
  readonly tenantDefaultTaxRate?: string;
  readonly lineCount: number;
}) {
  let capturedInput: Record<string, unknown> | null = null;
  const invoiceRepo = {
    resolveHistoricalInvoiceContext: vi.fn().mockResolvedValue({
      currencyScale: options.currencyScale,
      customerIsWalkIn: false,
      tenantDefaultTaxRate: options.tenantDefaultTaxRate ?? "5.00",
      resolvedLines: Array.from({ length: options.lineCount }, (_, idx) => ({
        productId: `prod-${idx + 1}`,
        productName: `Product ${idx + 1}`,
        unitId: "unit-pcs",
        unitAllowsDecimal: false,
        conversionFactor: "1.0000",
      })),
    }),
    createHistoricalInvoice: vi.fn().mockImplementation(async (payload) => {
      capturedInput = payload;
      return {
        ...payload,
        branchCode: "MAIN",
        branchName: "Main",
        customerCode: "C-1",
        customerName: "Customer 1",
        status: "MIGRATED",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        createdAt: new Date("2026-11-20T00:00:00Z"),
        updatedAt: new Date("2026-11-20T00:00:00Z"),
      };
    }),
  } as unknown as InvoiceRepositoryPort;

  const numberSequencePort = {
    nextSequenceNumber: vi.fn().mockResolvedValue("INV-2026-00001"),
  } as unknown as NumberSequencePort;

  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const facade = new InvoicesFacade(
    invoiceRepo,
    numberSequencePort,
    {} as InventoryFacade,
    {} as PaymentsFacade,
    {} as DiscountOverrideFacade,
    auditLogsFacade,
    {} as AttachmentsFacade,
    {} as ApprovalsFacade,
  );

  return { facade, getCapturedInput: () => capturedInput };
}

describe("InvoicesFacade.createHistoricalInvoiceInCurrentTx", () => {
  it("uses proportional largest-remainder discount allocation so multi-line fixed discounts never yield negative lineTotal and formats 2dp outstandingAmount", async () => {
    const { facade, getCapturedInput } = buildFacade({
      currencyScale: 2,
      tenantDefaultTaxRate: "5.00",
      lineCount: 4,
    });

    const result = await facade.createHistoricalInvoiceInCurrentTx(makeStaffPrincipal(), {
      branchId: "branch-1",
      customerId: "cust-1",
      originalInvoiceNumber: "PAPER-001",
      issuedAt: "2026-10-15T00:00:00Z",
      paidTotal: "0.01",
      invoiceDiscount: { discountType: "FIXED", discountValue: "0.05" },
      items: [
        { unitId: "unit-pcs", quantity: "1", unitPrice: "0.02" },
        { unitId: "unit-pcs", quantity: "1", unitPrice: "0.02" },
        { unitId: "unit-pcs", quantity: "1", unitPrice: "0.02" },
        { unitId: "unit-pcs", quantity: "1", unitPrice: "0.01" },
      ],
    });

    const captured = getCapturedInput() as {
      items: Array<{ discountAmount: string; lineTotal: string; taxRate: string }>;
      discountTotal: string;
      grandTotal: string;
      outstandingAmount: string;
    };
    expect(captured.discountTotal).toBe("0.05");
    expect(captured.items.every((item) => Number(item.lineTotal) >= 0)).toBe(true);
    expect(captured.items.every((item) => item.taxRate === "5.00")).toBe(true);
    expect(result.outstandingAmount).toMatch(/^\d+\.\d{2}$/);
    expect(result.outstandingAmount).toBe("0.01");
  });

  it("enforces MMK currencyScale=0 rounding for percentage discounts and rejects >2dp percentage discounts", async () => {
    const { facade, getCapturedInput } = buildFacade({
      currencyScale: 0,
      tenantDefaultTaxRate: "0.00",
      lineCount: 2,
    });

    await facade.createHistoricalInvoiceInCurrentTx(makeStaffPrincipal(), {
      branchId: "branch-1",
      customerId: "cust-1",
      originalInvoiceNumber: "PAPER-MMK-1",
      issuedAt: "2026-10-15T00:00:00Z",
      invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "10" },
      items: [
        { unitId: "unit-pcs", quantity: "1", unitPrice: "155" },
        { unitId: "unit-pcs", quantity: "1", unitPrice: "100" },
      ],
    });

    const captured = getCapturedInput() as {
      discountTotal: string;
      grandTotal: string;
      items: Array<{ discountAmount: string; lineTotal: string }>;
    };
    // Subtotal 255 * 10% = 25.5 -> rounded at currencyScale=0 to 26.00
    expect(captured.discountTotal).toBe("26.00");
    expect(captured.grandTotal).toBe("229.00");
    expect(captured.items[0]?.discountAmount).toMatch(/^\d+\.00$/);
    expect(captured.items[1]?.discountAmount).toMatch(/^\d+\.00$/);
    expect(
      Number(captured.items[0]!.discountAmount) + Number(captured.items[1]!.discountAmount),
    ).toBe(26);

    await expect(
      facade.createHistoricalInvoiceInCurrentTx(makeStaffPrincipal(), {
        branchId: "branch-1",
        customerId: "cust-1",
        originalInvoiceNumber: "PAPER-MMK-2",
        issuedAt: "2026-10-15T00:00:00Z",
        invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "12.345" },
        items: [{ unitId: "unit-pcs", quantity: "1", unitPrice: "1000" }],
      }),
    ).rejects.toThrow(ValidationDomainError);
  });
});

describe("InvoicesFacade.createAndFinalizeFromCheckoutInCurrentTx (ADR-0028)", () => {
  it("preserves offline issuedAt while keeping finalizedAt, paidAt, and GL entryDate at sync time and returns oversoldItems", async () => {
    const oversoldItems = [
      {
        productId: "prod-1",
        requestedBaseQty: "5.0000",
        availableBeforeBaseQty: "2.0000",
        balanceAfterBaseQty: "-3.0000",
        shortfallBaseQty: "3.0000",
      },
    ];
    const createAndFinalizeInvoice = vi.fn().mockResolvedValue(null);
    const recordSplitPayments = vi.fn().mockResolvedValue([]);
    const postInvoiceFinalized = vi.fn().mockResolvedValue(undefined);
    const applyBatchSaleOut = vi.fn().mockResolvedValue({
      totalCost: "2000.00",
      oversoldItems,
    });

    const invoiceRepo = {
      lockCustomerCreditSnapshot: vi.fn().mockResolvedValue({
        isWalkIn: true,
        creditLimit: null,
        creditDays: 0,
        openArBalance: "0.00",
      }),
      createAndFinalizeInvoice,
      findDetailById: vi.fn().mockImplementation(async (id: string) => ({
        id,
        tenantId: "tenant-1",
        branchId: "branch-1",
        branchCode: "MAIN",
        branchName: "Main",
        customerId: "cust-1",
        customerCode: "WALK-IN",
        customerName: "Walk-In",
        saleId: "sale-1",
        invoiceNumber: "INV-2027-00001",
        originalInvoiceNumber: null,
        sourceType: "LIVE_SALE",
        status: "FINALIZED",
        issuedAt: new Date("2026-12-31T08:00:00.000Z"),
        dueAt: null,
        finalizedAt: new Date(),
        subtotal: "5000.00",
        discountTotal: "0.00",
        taxTotal: "0.00",
        grandTotal: "5000.00",
        paidTotal: "5000.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: "0.00",
        notes: null,
        createdById: "user-1",
        overrideApprovedById: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      })),
    } as unknown as InvoiceRepositoryPort;

    const facade = new InvoicesFacade(
      invoiceRepo,
      { nextSequenceNumber: vi.fn().mockResolvedValue("INV-2027-00001") } as NumberSequencePort,
      { applyBatchSaleOutMovementsInCurrentTx: applyBatchSaleOut } as unknown as InventoryFacade,
      {
        recordSplitPaymentsForInvoiceInCurrentTx: recordSplitPayments,
      } as unknown as PaymentsFacade,
      {
        lockAndVerifyOverrideForCheckoutInCurrentTx: vi.fn().mockResolvedValue(null),
      } as unknown as DiscountOverrideFacade,
      { recordInCurrentTx: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsFacade,
      {} as AttachmentsFacade,
      {} as ApprovalsFacade,
      { postInvoiceFinalizedInCurrentTx: postInvoiceFinalized } as unknown as AccountingFacade,
    );

    const offlineSoldAt = new Date("2026-12-31T08:00:00.000Z");
    const principal: StaffTenantContext = {
      ...makeStaffPrincipal(),
      permissions: ["invoices.write", "payments.write"],
    };

    const result = await facade.createAndFinalizeFromCheckoutInCurrentTx({
      principal,
      branchId: "branch-1",
      customerId: "cust-1",
      saleId: "sale-1",
      overrideSaleId: null,
      dueAt: null,
      notes: "Offline sync",
      items: [{ productId: "prod-1", quantity: "5.0000" }],
      cashierSessionId: "sess-today",
      allowNegativeStock: true,
      issuedAt: offlineSoldAt,
      precomputedCart: {
        computed: {
          lines: [
            {
              productId: "prod-1",
              unitId: "unit-pcs",
              descriptionSnapshot: "Wire 2.5mm",
              quantity: "5.0000",
              conversionFactor: "1.000000",
              baseQuantity: "5.0000",
              catalogUnitPrice: "1000.00",
              actualUnitPrice: "1000.00",
              lineSubtotal: "5000.00",
              discountType: null,
              discountValue: null,
              itemDiscountAmount: "0.00",
              allocatedInvoiceDiscountAmount: "0.00",
              discountAmount: "0.00",
              taxRate: "0.00",
              taxAmount: "0.00",
              lineTotal: "5000.00",
            },
          ],
          catalogSubtotal: "5000.00",
          subtotal: "5000.00",
          linePriceReductionTotal: "0.00",
          lineDiscountTotal: "0.00",
          invoiceDiscountType: null,
          invoiceDiscountValue: null,
          invoiceDiscountAmount: "0.00",
          discountTotal: "0.00",
          taxTotal: "0.00",
          grandTotal: "5000.00",
          effectiveDiscountAmount: "0.00",
          effectiveDiscountPercent: "0.00",
          callerMaxDiscountPercent: "5.00",
          requiresDiscountOverride: false,
          cartPayloadHash: "hash-1",
        },
      },
      payments: [{ paymentMethod: "CASH", amount: "5000.00" }],
    });

    const invArg = createAndFinalizeInvoice.mock.calls[0]?.[0] as {
      issuedAt: Date;
      finalizedAt: Date;
    };
    expect(invArg.issuedAt).toEqual(offlineSoldAt);
    expect(invArg.finalizedAt.getTime()).toBeGreaterThan(offlineSoldAt.getTime());

    const payArg = recordSplitPayments.mock.calls[0]?.[0] as { paidAt: Date };
    expect(payArg.paidAt.getTime()).toBe(invArg.finalizedAt.getTime());

    const glArg = postInvoiceFinalized.mock.calls[0]?.[0] as { entryDate: Date };
    expect(glArg.entryDate.getTime()).toBe(invArg.finalizedAt.getTime());

    expect(result.oversoldItems).toEqual(oversoldItems);
  });

  it("persists line item discount fields and records only bill-level invoiceDiscountAmount in invoice_discounts (no double-counting)", async () => {
    const createAndFinalizeInvoice = vi.fn().mockResolvedValue(null);
    const invoiceRepo = {
      lockCustomerCreditSnapshot: vi.fn().mockResolvedValue({
        isWalkIn: true,
        creditLimit: null,
        creditDays: 0,
        openArBalance: "0.00",
      }),
      createAndFinalizeInvoice,
      findDetailById: vi.fn().mockImplementation(async (id: string) => ({
        id,
        tenantId: "tenant-1",
        branchId: "branch-1",
        branchCode: "MAIN",
        branchName: "Main",
        customerId: "cust-1",
        customerCode: "WALK-IN",
        customerName: "Walk-In",
        saleId: "sale-1",
        invoiceNumber: "INV-2027-00002",
        originalInvoiceNumber: null,
        sourceType: "LIVE_SALE",
        status: "FINALIZED",
        issuedAt: new Date(),
        dueAt: null,
        finalizedAt: new Date(),
        subtotal: "10000.00",
        discountTotal: "1900.00",
        taxTotal: "0.00",
        grandTotal: "8100.00",
        paidTotal: "8100.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: "0.00",
        notes: null,
        createdById: "user-1",
        overrideApprovedById: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      })),
    } as unknown as InvoiceRepositoryPort;

    const facade = new InvoicesFacade(
      invoiceRepo,
      { nextSequenceNumber: vi.fn().mockResolvedValue("INV-2027-00002") } as NumberSequencePort,
      {
        applyBatchSaleOutMovementsInCurrentTx: vi.fn().mockResolvedValue({
          totalCost: "5000.00",
          oversoldItems: [],
        }),
      } as unknown as InventoryFacade,
      {
        recordSplitPaymentsForInvoiceInCurrentTx: vi.fn().mockResolvedValue([]),
      } as unknown as PaymentsFacade,
      {
        lockAndVerifyOverrideForCheckoutInCurrentTx: vi.fn().mockResolvedValue(null),
      } as unknown as DiscountOverrideFacade,
      { recordInCurrentTx: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsFacade,
      {} as AttachmentsFacade,
      {} as ApprovalsFacade,
    );

    await facade.createAndFinalizeFromCheckoutInCurrentTx({
      principal: {
        ...makeStaffPrincipal(),
        permissions: ["invoices.write", "payments.write"],
      },
      branchId: "branch-1",
      customerId: "cust-1",
      saleId: "sale-1",
      overrideSaleId: null,
      dueAt: null,
      notes: null,
      items: [
        {
          productId: "prod-1",
          quantity: "1.0000",
          discountType: "FIXED",
          discountValue: "1000.00",
        },
      ],
      invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "10.00" },
      precomputedCart: {
        computed: {
          lines: [
            {
              productId: "prod-1",
              unitId: "unit-pcs",
              descriptionSnapshot: "Panel",
              quantity: "1.0000",
              conversionFactor: "1.000000",
              baseQuantity: "1.0000",
              catalogUnitPrice: "10000.00",
              actualUnitPrice: "10000.00",
              lineSubtotal: "10000.00",
              discountType: "FIXED",
              discountValue: "1000.00",
              itemDiscountAmount: "1000.00",
              allocatedInvoiceDiscountAmount: "900.00",
              discountAmount: "1900.00",
              taxRate: "0.00",
              taxAmount: "0.00",
              lineTotal: "8100.00",
            },
          ],
          catalogSubtotal: "10000.00",
          subtotal: "10000.00",
          linePriceReductionTotal: "0.00",
          lineDiscountTotal: "1000.00",
          invoiceDiscountType: "PERCENTAGE",
          invoiceDiscountValue: "10.00",
          invoiceDiscountAmount: "900.00",
          discountTotal: "1900.00",
          taxTotal: "0.00",
          grandTotal: "8100.00",
          effectiveDiscountAmount: "1900.00",
          effectiveDiscountPercent: "19.00",
          callerMaxDiscountPercent: "25.00",
          requiresDiscountOverride: false,
          cartPayloadHash: "hash-item-bill",
        },
      },
      payments: [{ paymentMethod: "CASH", amount: "8100.00" }],
    });

    const persisted = createAndFinalizeInvoice.mock.calls[0]?.[0] as {
      discountTotal: string;
      invoiceDiscount: { computedAmount: string };
      items: Array<{
        discountType: string | null;
        discountValue: string | null;
        itemDiscountAmount: string;
        discountAmount: string;
      }>;
    };
    expect(persisted.discountTotal).toBe("1900.00");
    expect(persisted.invoiceDiscount.computedAmount).toBe("900.00");
    expect(persisted.items[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "1000.00",
      itemDiscountAmount: "1000.00",
      discountAmount: "1900.00",
    });
  });
});
