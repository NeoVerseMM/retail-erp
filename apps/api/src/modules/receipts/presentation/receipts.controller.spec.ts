import { describe, expect, it, vi } from "vitest";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { ReceiptsService } from "../application/receipts.service.js";
import { ReceiptsController } from "./receipts.controller.js";

describe("ReceiptsController.getReceipt", () => {
  it("maps bilingual tenant name, shop branding, e-wallet fields, and header/footer notes", async () => {
    const issuedAt = new Date("2026-11-22T09:00:00.000Z");
    const createdAt = new Date("2026-11-22T09:00:01.000Z");
    const getReceipt = vi.fn().mockResolvedValue({
      id: "r1",
      tenantId: "t1",
      tenantName: "Duwun Star",
      tenantNameSecondary: "ဓူဝံကြယ်",
      defaultCurrency: "MMK",
      currencyScale: 0,
      paymentId: "p1",
      paymentNumber: "PAY-2026-00001",
      paymentMethod: "BANK_TRANSFER",
      paymentStatus: "POSTED",
      branchId: "b1",
      branchCode: "MAIN",
      branchName: "Main Showroom",
      branchAddress: "No. 42, Yangon",
      branchPhone: "09250001000",
      customerId: "c1",
      customerCode: "CUST-DW-001",
      customerName: "U Kyaw Min",
      customerPhone: "09400000001",
      receiptNumber: "RCP-2026-00001",
      issuedAt,
      amount: "50000.0000",
      referenceNo: "KBZ-123",
      notes: "Paid via KBZPay",
      footerNote: "Thank you!",
      shopTagline: "Electrical Depot",
      shopPhone: "09250001000",
      shopAddress: "Yangon",
      shopTaxId: "TIN-001",
      shopFacebookPage: "facebook.com/DuwunStarElectrical",
      kbzPayPhone: "09250001000",
      kbzPayName: "Duwun Star Electrical",
      wavePayPhone: "09250001000",
      wavePayName: "Duwun Star Electrical",
      receiptHeaderNote: "Genuine Supplies",
      shopLogoUrl: "data:image/png;base64,iVBORw0KGgo=",
      issuedById: "u1",
      createdAt,
      allocatedInvoices: [
        {
          invoiceId: "inv1",
          invoiceNumber: "INV-2026-00001",
          allocatedAmount: "50000.0000",
          reversedAt: null,
        },
      ],
    });

    const controller = new ReceiptsController({ getReceipt } as unknown as ReceiptsService);
    const principal: StaffTenantContext = {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: "t1",
      actorId: "u1",
      membershipId: "m1",
      permissions: ["receipts.read"],
      requestId: "req-1",
    };

    const dto = await controller.getReceipt(principal, "r1");
    expect(dto.tenantNameSecondary).toBe("ဓူဝံကြယ်");
    expect(dto.shopTagline).toBe("Electrical Depot");
    expect(dto.kbzPayPhone).toBe("09250001000");
    expect(dto.kbzPayName).toBe("Duwun Star Electrical");
    expect(dto.wavePayPhone).toBe("09250001000");
    expect(dto.wavePayName).toBe("Duwun Star Electrical");
    expect(dto.receiptHeaderNote).toBe("Genuine Supplies");
    expect(dto.shopLogoUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(dto.footerNote).toBe("Thank you!");
  });
});
