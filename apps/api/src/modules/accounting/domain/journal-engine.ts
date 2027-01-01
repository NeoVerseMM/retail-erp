import {
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { SystemAccountRole } from "./chart-of-accounts.js";

export interface JournalLineDraftInput {
  readonly accountId: string;
  readonly branchId?: string | null;
  readonly debit?: string | null;
  readonly credit?: string | null;
  readonly description?: string | null;
}

export interface NormalizedJournalLine {
  readonly lineNo: number;
  readonly accountId: string;
  readonly branchId: string | null;
  readonly debit: string;
  readonly credit: string;
  readonly description: string | null;
}

export interface ValidatedJournalDraft {
  readonly lines: readonly NormalizedJournalLine[];
  readonly totalDebit: string;
  readonly totalCredit: string;
}

export interface SystemJournalLineSpec {
  readonly role: SystemAccountRole;
  readonly debit: string;
  readonly credit: string;
  readonly description: string;
}

function parseNonNegativeMoney(raw: string | null | undefined, field: string): string {
  if (raw === undefined || raw === null || raw.trim() === "") {
    return "0.00";
  }
  let dec;
  try {
    dec = toDecimal(raw.trim());
  } catch {
    throw new ValidationDomainError(
      `${field} must be a valid decimal amount.`,
      "INVALID_JOURNAL_AMOUNT",
    );
  }
  if (!dec.isFinite() || dec.isNegative()) {
    throw new ValidationDomainError(`${field} cannot be negative.`, "INVALID_JOURNAL_AMOUNT");
  }
  const rounded = toDecimal(roundMoney(dec, 2));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${field} supports at most 2 decimal places.`,
      "INVALID_JOURNAL_AMOUNT",
    );
  }
  return rounded.toFixed(2);
}

export function validateAndBalanceJournalLines(
  rawLines: readonly JournalLineDraftInput[],
  defaultBranchId: string | null = null,
): ValidatedJournalDraft {
  if (rawLines.length < 2) {
    throw new ValidationDomainError(
      "A journal entry must contain at least two balanced lines.",
      "JOURNAL_MIN_LINES_REQUIRED",
    );
  }

  let totalDebit = "0.00";
  let totalCredit = "0.00";
  const normalized: NormalizedJournalLine[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i]!;
    const debit = parseNonNegativeMoney(raw.debit, `lines[${i}].debit`);
    const credit = parseNonNegativeMoney(raw.credit, `lines[${i}].credit`);
    const hasDebit = compareDecimal(debit, "0") > 0;
    const hasCredit = compareDecimal(credit, "0") > 0;

    if (hasDebit === hasCredit) {
      throw new ValidationDomainError(
        `Journal line ${i + 1} must have strictly either a positive debit or a positive credit.`,
        "JOURNAL_LINE_ONE_SIDED_REQUIRED",
      );
    }

    totalDebit = addMoney(totalDebit, debit, 2);
    totalCredit = addMoney(totalCredit, credit, 2);
    normalized.push({
      lineNo: i + 1,
      accountId: raw.accountId,
      branchId: raw.branchId !== undefined ? raw.branchId : defaultBranchId,
      debit,
      credit,
      description: raw.description?.trim() ? raw.description.trim().slice(0, 240) : null,
    });
  }

  if (compareDecimal(totalDebit, "0") <= 0 || compareDecimal(totalDebit, totalCredit) !== 0) {
    throw new ValidationDomainError(
      `Journal entry is unbalanced (total debits ${totalDebit} !== total credits ${totalCredit}).`,
      "UNBALANCED_JOURNAL_ENTRY",
    );
  }

  return {
    lines: normalized,
    totalDebit,
    totalCredit,
  };
}

export function buildReversingJournalLines(
  originalLines: ReadonlyArray<{
    readonly accountId: string;
    readonly branchId: string | null;
    readonly debit: string;
    readonly credit: string;
    readonly description: string | null;
  }>,
  reversalPrefix = "Reversal",
): ValidatedJournalDraft {
  return validateAndBalanceJournalLines(
    originalLines.map((line) => ({
      accountId: line.accountId,
      branchId: line.branchId,
      debit: line.credit,
      credit: line.debit,
      description: line.description ? `${reversalPrefix}: ${line.description}` : reversalPrefix,
    })),
  );
}

export function resolveCashOrBankRole(paymentMethod: string | null | undefined): SystemAccountRole {
  return paymentMethod === "CASH" || !paymentMethod ? "CASH_ON_HAND" : "BANK_AND_WALLET";
}

function toMoney2(raw: string): string {
  const dec = toDecimal(raw);
  return dec.isFinite() ? toDecimal(roundMoney(dec, 2)).toFixed(2) : "0.00";
}

function isPositiveMoney(val: string): boolean {
  return compareDecimal(val, "0") > 0;
}

export function planInvoiceJournalLines(input: {
  readonly invoiceNumber: string;
  readonly grandTotal: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly totalCogs: string;
}): readonly SystemJournalLineSpec[] {
  const grandTotal = toMoney2(input.grandTotal);
  const discountTotal = toMoney2(input.discountTotal);
  const taxTotal = toMoney2(input.taxTotal);
  const totalCogs = toMoney2(input.totalCogs);
  // Derive gross revenue so Dr (AR + Discount) === Cr (Revenue + Tax) unconditionally
  const grossRevenue = addMoney(subtractMoney(grandTotal, taxTotal, 2), discountTotal, 2);

  const lines: SystemJournalLineSpec[] = [];
  if (isPositiveMoney(grandTotal)) {
    lines.push({
      role: "ACCOUNTS_RECEIVABLE",
      debit: grandTotal,
      credit: "0.00",
      description: `Invoice ${input.invoiceNumber} receivable`,
    });
  }
  if (isPositiveMoney(discountTotal)) {
    lines.push({
      role: "SALES_RETURNS_DISCOUNTS",
      debit: discountTotal,
      credit: "0.00",
      description: `Invoice ${input.invoiceNumber} discount`,
    });
  }
  if (isPositiveMoney(grossRevenue)) {
    lines.push({
      role: "SALES_REVENUE",
      debit: "0.00",
      credit: grossRevenue,
      description: `Invoice ${input.invoiceNumber} sales revenue`,
    });
  }
  if (isPositiveMoney(taxTotal)) {
    lines.push({
      role: "SALES_TAX_PAYABLE",
      debit: "0.00",
      credit: taxTotal,
      description: `Invoice ${input.invoiceNumber} sales tax`,
    });
  }
  if (isPositiveMoney(totalCogs)) {
    lines.push({
      role: "COGS",
      debit: totalCogs,
      credit: "0.00",
      description: `Invoice ${input.invoiceNumber} cost of goods sold`,
    });
    lines.push({
      role: "INVENTORY_ASSET",
      debit: "0.00",
      credit: totalCogs,
      description: `Invoice ${input.invoiceNumber} inventory release`,
    });
  }
  return lines;
}

export function planCustomerPaymentJournalLines(input: {
  readonly paymentNumber: string;
  readonly paymentMethod: string;
  readonly amount: string;
  readonly unallocatedAmount: string;
}): readonly SystemJournalLineSpec[] {
  const amount = toMoney2(input.amount);
  const unallocated = toMoney2(input.unallocatedAmount);
  const allocated = subtractMoney(amount, unallocated, 2);

  if (!isPositiveMoney(amount)) {
    return [];
  }

  let debitRole: SystemAccountRole;
  if (input.paymentMethod === "CREDIT_NOTE") {
    debitRole = "CUSTOMER_CREDITS_LIABILITY";
  } else if (input.paymentMethod === "LOYALTY") {
    debitRole = "LOYALTY_LIABILITY";
  } else {
    debitRole = resolveCashOrBankRole(input.paymentMethod);
  }

  const lines: SystemJournalLineSpec[] = [
    {
      role: debitRole,
      debit: amount,
      credit: "0.00",
      description: `Customer payment ${input.paymentNumber} (${input.paymentMethod})`,
    },
  ];
  if (isPositiveMoney(allocated)) {
    lines.push({
      role: "ACCOUNTS_RECEIVABLE",
      debit: "0.00",
      credit: allocated,
      description: `AR settlement ${input.paymentNumber}`,
    });
  }
  if (isPositiveMoney(unallocated)) {
    lines.push({
      role: "CUSTOMER_CREDITS_LIABILITY",
      debit: "0.00",
      credit: unallocated,
      description: `Customer overpayment advance ${input.paymentNumber}`,
    });
  }
  return lines;
}

export function planSalesReturnJournalLines(input: {
  readonly returnNumber: string;
  readonly totalRefundAmount: string;
  readonly taxRefundAmount: string;
  readonly arCreditApplied: string;
  readonly netSettlementAmount: string;
  readonly loyaltyRefundDeduction: string;
  readonly settlementType: "CREDIT_NOTE" | "CASH_REFUND";
  readonly refundPaymentMethod?: string | null;
  readonly restockCost: string;
}): readonly SystemJournalLineSpec[] {
  const totalRefund = toMoney2(input.totalRefundAmount);
  const taxRefund = toMoney2(input.taxRefundAmount);
  const netReturnRevenue = subtractMoney(totalRefund, taxRefund, 2);
  const arCredit = toMoney2(input.arCreditApplied);
  const loyaltyDeduction = toMoney2(input.loyaltyRefundDeduction);
  const netPayout = subtractMoney(toMoney2(input.netSettlementAmount), loyaltyDeduction, 2);
  const restockCost = toMoney2(input.restockCost);

  const lines: SystemJournalLineSpec[] = [];
  if (isPositiveMoney(netReturnRevenue)) {
    lines.push({
      role: "SALES_RETURNS_DISCOUNTS",
      debit: netReturnRevenue,
      credit: "0.00",
      description: `Sales return ${input.returnNumber}`,
    });
  }
  if (isPositiveMoney(taxRefund)) {
    lines.push({
      role: "SALES_TAX_PAYABLE",
      debit: taxRefund,
      credit: "0.00",
      description: `Sales return ${input.returnNumber} tax reversal`,
    });
  }
  if (isPositiveMoney(arCredit)) {
    lines.push({
      role: "ACCOUNTS_RECEIVABLE",
      debit: "0.00",
      credit: arCredit,
      description: `Sales return ${input.returnNumber} AR credit`,
    });
  }
  if (isPositiveMoney(netPayout)) {
    const payoutRole: SystemAccountRole =
      input.settlementType === "CREDIT_NOTE"
        ? "CUSTOMER_CREDITS_LIABILITY"
        : resolveCashOrBankRole(input.refundPaymentMethod);
    lines.push({
      role: payoutRole,
      debit: "0.00",
      credit: netPayout,
      description: `Sales return ${input.returnNumber} ${input.settlementType.toLowerCase()}`,
    });
  }
  if (isPositiveMoney(loyaltyDeduction)) {
    lines.push({
      role: "LOYALTY_LIABILITY",
      debit: "0.00",
      credit: loyaltyDeduction,
      description: `Sales return ${input.returnNumber} loyalty clawback`,
    });
  }
  if (isPositiveMoney(restockCost)) {
    lines.push({
      role: "INVENTORY_ASSET",
      debit: restockCost,
      credit: "0.00",
      description: `Sales return ${input.returnNumber} inventory restock`,
    });
    lines.push({
      role: "COGS",
      debit: "0.00",
      credit: restockCost,
      description: `Sales return ${input.returnNumber} COGS reversal`,
    });
  }
  return lines;
}

export function planGoodsReceiptJournalLines(input: {
  readonly receiptNumber: string;
  readonly receivedValue: string;
}): readonly SystemJournalLineSpec[] {
  const value = toMoney2(input.receivedValue);
  if (!isPositiveMoney(value)) {
    return [];
  }
  return [
    {
      role: "INVENTORY_ASSET",
      debit: value,
      credit: "0.00",
      description: `Goods receipt ${input.receiptNumber} inventory received`,
    },
    {
      role: "ACCOUNTS_PAYABLE",
      debit: "0.00",
      credit: value,
      description: `Goods receipt ${input.receiptNumber} supplier payable`,
    },
  ];
}

export function planPurchaseReturnJournalLines(input: {
  readonly returnNumber: string;
  readonly totalReturnAmount: string;
}): readonly SystemJournalLineSpec[] {
  const value = toMoney2(input.totalReturnAmount);
  if (!isPositiveMoney(value)) {
    return [];
  }
  return [
    {
      role: "ACCOUNTS_PAYABLE",
      debit: value,
      credit: "0.00",
      description: `Purchase return ${input.returnNumber} AP reduction`,
    },
    {
      role: "INVENTORY_ASSET",
      debit: "0.00",
      credit: value,
      description: `Purchase return ${input.returnNumber} stock returned`,
    },
  ];
}

export function planSupplierPaymentJournalLines(input: {
  readonly paymentRef: string;
  readonly paymentMethod: string;
  readonly amount: string;
}): readonly SystemJournalLineSpec[] {
  const value = toMoney2(input.amount);
  if (!isPositiveMoney(value)) {
    return [];
  }
  return [
    {
      role: "ACCOUNTS_PAYABLE",
      debit: value,
      credit: "0.00",
      description: `Supplier payment ${input.paymentRef}`,
    },
    {
      role: resolveCashOrBankRole(input.paymentMethod),
      debit: "0.00",
      credit: value,
      description: `Supplier payment ${input.paymentRef} (${input.paymentMethod})`,
    },
  ];
}

export function planExpenseJournalLines(input: {
  readonly expenseNumber: string;
  readonly categoryName?: string | null;
  readonly paymentMethod?: string | null;
  readonly amount: string;
}): readonly SystemJournalLineSpec[] {
  const value = toMoney2(input.amount);
  if (!isPositiveMoney(value)) {
    return [];
  }
  const label = input.categoryName
    ? `Expense ${input.expenseNumber} (${input.categoryName})`
    : `Expense ${input.expenseNumber}`;
  return [
    {
      role: "OPERATING_EXPENSES",
      debit: value,
      credit: "0.00",
      description: label,
    },
    {
      role: resolveCashOrBankRole(input.paymentMethod),
      debit: "0.00",
      credit: value,
      description: `${label} paid via ${input.paymentMethod ?? "CASH"}`,
    },
  ];
}

export function planStockAdjustmentJournalLines(input: {
  readonly adjustmentNumber: string;
  readonly reasonCode: string;
  readonly quantityDelta: string;
  readonly unitCost: string;
}): readonly SystemJournalLineSpec[] {
  const delta = toDecimal(input.quantityDelta);
  const cost = toDecimal(input.unitCost);
  const value = toMoney2(delta.abs().times(cost).toFixed(4));
  if (!isPositiveMoney(value)) {
    return [];
  }

  const isInbound = delta.gt(0);
  if (isInbound) {
    const offsetRole: SystemAccountRole =
      input.reasonCode === "OPENING" ? "OWNER_EQUITY" : "INVENTORY_SHRINKAGE";
    return [
      {
        role: "INVENTORY_ASSET",
        debit: value,
        credit: "0.00",
        description: `Stock adjustment ${input.adjustmentNumber} (${input.reasonCode})`,
      },
      {
        role: offsetRole,
        debit: "0.00",
        credit: value,
        description:
          input.reasonCode === "OPENING"
            ? `Opening inventory equity ${input.adjustmentNumber}`
            : `Inventory gain ${input.adjustmentNumber}`,
      },
    ];
  }

  return [
    {
      role: "INVENTORY_SHRINKAGE",
      debit: value,
      credit: "0.00",
      description: `Inventory write-off ${input.adjustmentNumber} (${input.reasonCode})`,
    },
    {
      role: "INVENTORY_ASSET",
      debit: "0.00",
      credit: value,
      description: `Stock adjustment ${input.adjustmentNumber} (${input.reasonCode})`,
    },
  ];
}

export function planCashMovementJournalLines(input: {
  readonly sessionNumber: string;
  readonly movementType: "CASH_DROP" | "OTHER_CASH_IN";
  readonly amount: string;
  readonly reason: string;
}): readonly SystemJournalLineSpec[] {
  const value = toMoney2(input.amount);
  if (!isPositiveMoney(value)) {
    return [];
  }

  if (input.movementType === "CASH_DROP") {
    return [
      {
        role: "BANK_AND_WALLET",
        debit: value,
        credit: "0.00",
        description: `Cash drop to safe/bank (${input.sessionNumber}): ${input.reason}`,
      },
      {
        role: "CASH_ON_HAND",
        debit: "0.00",
        credit: value,
        description: `Cash drop from drawer (${input.sessionNumber}): ${input.reason}`,
      },
    ];
  }

  return [
    {
      role: "CASH_ON_HAND",
      debit: value,
      credit: "0.00",
      description: `Other cash-in to drawer (${input.sessionNumber}): ${input.reason}`,
    },
    {
      role: "BANK_AND_WALLET",
      debit: "0.00",
      credit: value,
      description: `Drawer float top-up from safe/bank (${input.sessionNumber}): ${input.reason}`,
    },
  ];
}

export function planCashVarianceJournalLines(input: {
  readonly sessionNumber: string;
  readonly cashVariance: string;
  readonly reason?: string | null;
}): readonly SystemJournalLineSpec[] {
  const variance = toDecimal(input.cashVariance);
  const absValue = toMoney2(variance.abs().toFixed(4));
  if (!isPositiveMoney(absValue)) {
    return [];
  }

  const suffix = input.reason?.trim() ? ` — ${input.reason.trim()}` : "";
  if (variance.lt(0)) {
    // Shortage: actual cash < expected cash
    return [
      {
        role: "CASH_OVER_SHORT",
        debit: absValue,
        credit: "0.00",
        description: `Cash shortage on ${input.sessionNumber}${suffix}`,
      },
      {
        role: "CASH_ON_HAND",
        debit: "0.00",
        credit: absValue,
        description: `Cash drawer shortage adjustment ${input.sessionNumber}`,
      },
    ];
  }

  // Overage: actual cash > expected cash
  return [
    {
      role: "CASH_ON_HAND",
      debit: absValue,
      credit: "0.00",
      description: `Cash drawer overage adjustment ${input.sessionNumber}`,
    },
    {
      role: "CASH_OVER_SHORT",
      debit: "0.00",
      credit: absValue,
      description: `Cash overage on ${input.sessionNumber}${suffix}`,
    },
  ];
}
