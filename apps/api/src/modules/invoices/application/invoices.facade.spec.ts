import { describe, expect, it, vi } from "vitest";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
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
