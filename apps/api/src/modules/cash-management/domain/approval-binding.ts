import { createHash } from "node:crypto";

export type ApprovalActionType =
  | "SALE_VOID"
  | "SALES_RETURN"
  | "PAYMENT_REVERSAL"
  | "CREDIT_LIMIT_OVERRIDE"
  | "RECEIPT_REPRINT"
  | "CASH_DROP"
  | "OPENING_FLOAT_OVERRIDE"
  | "THREE_WAY_MATCH_OVERRIDE";

export const APPROVAL_ACTION_PERMISSION_MAP: Readonly<Record<ApprovalActionType, string>> = {
  SALE_VOID: "invoices.void",
  SALES_RETURN: "invoices.void",
  PAYMENT_REVERSAL: "payments.reverse",
  CREDIT_LIMIT_OVERRIDE: "customers.credit.override",
  RECEIPT_REPRINT: "receipts.reprint",
  CASH_DROP: "cash.session.review",
  OPENING_FLOAT_OVERRIDE: "cash.session.review",
  THREE_WAY_MATCH_OVERRIDE: "purchases.approve",
};

export const APPROVAL_ACTIONS: readonly ApprovalActionType[] = [
  "SALE_VOID",
  "SALES_RETURN",
  "PAYMENT_REVERSAL",
  "CREDIT_LIMIT_OVERRIDE",
  "RECEIPT_REPRINT",
  "CASH_DROP",
  "OPENING_FLOAT_OVERRIDE",
  "THREE_WAY_MATCH_OVERRIDE",
];

function canonicalizeBinding(
  action: ApprovalActionType,
  branchId: string,
  binding: Readonly<Record<string, string>>,
): string {
  const sortedKeys = Object.keys(binding).sort();
  const normalizedBinding: Record<string, string> = {};
  for (const key of sortedKeys) {
    normalizedBinding[key] = String(binding[key] ?? "").trim();
  }
  return JSON.stringify({
    action,
    branchId,
    binding: normalizedBinding,
  });
}

export function computeApprovalBindingHash(input: {
  readonly action: ApprovalActionType;
  readonly branchId: string;
  readonly binding: Readonly<Record<string, string>>;
}): string {
  const canonical = canonicalizeBinding(input.action, input.branchId, input.binding);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}
