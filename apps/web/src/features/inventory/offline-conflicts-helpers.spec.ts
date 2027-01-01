import { describe, expect, it } from "vitest";
import {
  buildStockAdjustmentQuickLink,
  buildStockCountQuickLink,
  createResolveConflictSchema,
  formatConflictProductName,
  getConflictStatusTone,
  isLateOfflineSyncConflict,
  isNegativeDecimalValue,
  OFFLINE_CONFLICT_NOTE_MAX_LENGTH,
  resolveConflictInvoiceHref,
} from "./offline-conflicts-helpers";

describe("offline-conflicts-helpers", () => {
  it("validates auditable resolution notes with Zod 4 trimming and 3..1000 bounds", () => {
    const schema = createResolveConflictSchema({
      noteMinError: "Too short",
      noteMaxError: "Too long",
    });

    const tooShort = schema.safeParse({ resolutionNote: "  ok  " });
    expect(tooShort.success).toBe(false);
    if (!tooShort.success) {
      expect(tooShort.error.issues[0]?.message).toBe("Too short");
    }

    const tooLong = schema.safeParse({
      resolutionNote: "a".repeat(OFFLINE_CONFLICT_NOTE_MAX_LENGTH + 1),
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.message).toBe("Too long");
    }

    const validEn = schema.safeParse({
      resolutionNote: "  Stock count completed and adjusted +2 units  ",
    });
    expect(validEn).toEqual({
      success: true,
      data: { resolutionNote: "Stock count completed and adjusted +2 units" },
    });

    const validMy = schema.safeParse({
      resolutionNote: "  စတော့ပြန်ရေတွက်ပြီး ညှိနှိုင်းပြီးပါပြီ  ",
    });
    expect(validMy.success).toBe(true);
  });

  it("builds invoice, stock count, and stock adjustment quick links cleanly", () => {
    const returnTo = "/admin/inventory?tab=offline-conflicts&branchId=branch-1";

    expect(
      resolveConflictInvoiceHref(
        { invoiceId: "inv-uuid-1", invoiceNumber: "INV-2027-00001" },
        returnTo,
      ),
    ).toBe(`/admin/invoices/inv-uuid-1?returnTo=${encodeURIComponent(returnTo)}`);

    expect(
      resolveConflictInvoiceHref({ invoiceId: null, invoiceNumber: "INV-2027-00001" }, returnTo),
    ).toBe("/admin/invoices?search=INV-2027-00001");

    expect(
      resolveConflictInvoiceHref({ invoiceId: null, invoiceNumber: null }, returnTo),
    ).toBeNull();

    expect(buildStockCountQuickLink("branch-1")).toBe(
      "/admin/inventory?tab=counts&branchId=branch-1",
    );

    expect(
      buildStockAdjustmentQuickLink({ branchId: "branch-1", productId: "prod-1" }, returnTo, true),
    ).toBe(
      `/admin/inventory/adjustments/new?branchId=branch-1&productId=prod-1&returnTo=${encodeURIComponent(returnTo)}`,
    );

    expect(
      buildStockAdjustmentQuickLink({ branchId: "branch-1", productId: "prod-1" }, returnTo, false),
    ).toBe("/admin/inventory?tab=adjustments&branchId=branch-1");
  });

  it("maps status tones, late sync detection, exact decimal negativity, and NFC product names", () => {
    expect(getConflictStatusTone("OPEN")).toBe("warning");
    expect(getConflictStatusTone("RESOLVED")).toBe("success");
    expect(isLateOfflineSyncConflict("LATE_OFFLINE_SYNC")).toBe(true);
    expect(isLateOfflineSyncConflict("OVERSOLD_OFFLINE")).toBe(false);
    expect(isNegativeDecimalValue("-3.0000")).toBe(true);
    expect(isNegativeDecimalValue("-0.0001")).toBe(true);
    expect(isNegativeDecimalValue("0.0000")).toBe(false);
    expect(isNegativeDecimalValue("2.5000")).toBe(false);
    expect(formatConflictProductName("  Copper Wire 2.5mm  ")).toBe("Copper Wire 2.5mm");
  });
});
