import { describe, expect, it } from "vitest";
import {
  computeDerivedDueDate,
  extractCreditLimitExceededDetails,
  previewOldestFirstAllocations,
} from "./credit-helpers";

describe("credit-helpers", () => {
  describe("computeDerivedDueDate", () => {
    it("uses explicit creditTermDays when provided", () => {
      expect(computeDerivedDueDate("2026-11-01", 45, 30)).toBe("2026-12-16");
    });

    it("falls back to supplierDefaultDays when creditTermDays is null or undefined", () => {
      expect(computeDerivedDueDate("2026-11-01", null, 30)).toBe("2026-12-01");
      expect(computeDerivedDueDate("2026-11-01T10:30:00.000Z", undefined, 14)).toBe("2026-11-15");
    });

    it("supports 0 credit days", () => {
      expect(computeDerivedDueDate("2026-11-26", 0, 30)).toBe("2026-11-26");
    });

    it("returns null for negative terms or invalid dates", () => {
      expect(computeDerivedDueDate("2026-11-26", -5, 30)).toBeNull();
      expect(computeDerivedDueDate("not-a-date", 30, 30)).toBeNull();
      expect(computeDerivedDueDate("", 30, 30)).toBeNull();
    });
  });

  describe("previewOldestFirstAllocations", () => {
    const invoices = [
      {
        id: "inv-no-due",
        invoiceNumber: "INV-003",
        dueDate: null,
        issuedAt: "2026-10-01T00:00:00.000Z",
        outstandingAmount: "5000.00",
      },
      {
        id: "inv-later",
        invoiceNumber: "INV-002",
        dueDate: "2026-11-20T00:00:00.000Z",
        issuedAt: "2026-10-20T00:00:00.000Z",
        outstandingAmount: "8000.00",
      },
      {
        id: "inv-oldest",
        invoiceNumber: "INV-001",
        dueDate: "2026-11-05T00:00:00.000Z",
        issuedAt: "2026-10-05T00:00:00.000Z",
        outstandingAmount: "3000.00",
      },
    ] as const;

    it("allocates partially against the oldest due invoice first", () => {
      expect(previewOldestFirstAllocations("2000", invoices)).toEqual({
        allocations: [{ id: "inv-oldest", invoiceNumber: "INV-001", amount: "2000.00" }],
        unallocatedAmount: "0.00",
      });
    });

    it("allocates across multiple due invoices and places null dueDate last", () => {
      expect(previewOldestFirstAllocations("12500", invoices)).toEqual({
        allocations: [
          { id: "inv-oldest", invoiceNumber: "INV-001", amount: "3000.00" },
          { id: "inv-later", invoiceNumber: "INV-002", amount: "8000.00" },
          { id: "inv-no-due", invoiceNumber: "INV-003", amount: "1500.00" },
        ],
        unallocatedAmount: "0.00",
      });
    });

    it("returns excess payment as exact unallocatedAmount", () => {
      expect(previewOldestFirstAllocations("20000", invoices)).toEqual({
        allocations: [
          { id: "inv-oldest", invoiceNumber: "INV-001", amount: "3000.00" },
          { id: "inv-later", invoiceNumber: "INV-002", amount: "8000.00" },
          { id: "inv-no-due", invoiceNumber: "INV-003", amount: "5000.00" },
        ],
        unallocatedAmount: "4000.00",
      });
    });

    it("supports zero-decimal MMK display scale cleanly", () => {
      expect(previewOldestFirstAllocations("3500", invoices, 0)).toEqual({
        allocations: [
          { id: "inv-oldest", invoiceNumber: "INV-001", amount: "3000" },
          { id: "inv-later", invoiceNumber: "INV-002", amount: "500" },
        ],
        unallocatedAmount: "0",
      });
    });
  });

  describe("extractCreditLimitExceededDetails", () => {
    it("extracts projectedTotalAr and creditLimit from API error envelope", () => {
      const error = {
        statusCode: 422,
        code: "CREDIT_LIMIT_EXCEEDED",
        message: "Projected AR balance (15000.00) exceeds customer credit limit (10000.00).",
        details: [
          { field: "projectedTotalAr", message: "15000.00", code: "CREDIT_LIMIT_EXCEEDED" },
          { field: "creditLimit", message: "10000.00", code: "CREDIT_LIMIT_EXCEEDED" },
        ],
      };

      expect(extractCreditLimitExceededDetails(error)).toEqual({
        projectedTotalAr: "15000.00",
        creditLimit: "10000.00",
        message: "Projected AR balance (15000.00) exceeds customer credit limit (10000.00).",
      });
    });

    it("returns null for unrelated errors or incomplete details", () => {
      expect(
        extractCreditLimitExceededDetails({
          code: "VALIDATION_ERROR",
          message: "Other error",
          details: [],
        }),
      ).toBeNull();
      expect(
        extractCreditLimitExceededDetails({
          code: "CREDIT_LIMIT_EXCEEDED",
          message: "Missing fields",
          details: [{ field: "projectedTotalAr", message: "15000.00" }],
        }),
      ).toBeNull();
      expect(extractCreditLimitExceededDetails(null)).toBeNull();
    });
  });
});
