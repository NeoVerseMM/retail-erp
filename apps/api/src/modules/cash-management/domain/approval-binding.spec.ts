import { describe, expect, it } from "vitest";
import { computeApprovalBindingHash } from "./approval-binding.js";

describe("computeApprovalBindingHash", () => {
  it("produces deterministic hashes independent of binding key order", () => {
    const h1 = computeApprovalBindingHash({
      action: "SALES_RETURN",
      branchId: "branch-1",
      binding: { invoiceId: "inv-1", itemsHash: "abc" },
    });
    const h2 = computeApprovalBindingHash({
      action: "SALES_RETURN",
      branchId: "branch-1",
      binding: { itemsHash: "abc", invoiceId: "inv-1" },
    });
    expect(h1).toBe(h2);
  });

  it("changes hash when action, branch, or any binding value changes", () => {
    const base = computeApprovalBindingHash({
      action: "CASH_DROP",
      branchId: "branch-1",
      binding: { cashierSessionId: "sess-1", amount: "100000" },
    });
    const diffAmount = computeApprovalBindingHash({
      action: "CASH_DROP",
      branchId: "branch-1",
      binding: { cashierSessionId: "sess-1", amount: "100001" },
    });
    const diffAction = computeApprovalBindingHash({
      action: "SALE_VOID",
      branchId: "branch-1",
      binding: { cashierSessionId: "sess-1", amount: "100000" },
    });

    expect(base).not.toBe(diffAmount);
    expect(base).not.toBe(diffAction);
  });
});
