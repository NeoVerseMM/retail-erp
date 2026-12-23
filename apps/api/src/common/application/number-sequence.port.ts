export type NumberSequenceEntityType =
  | "INVOICE"
  | "RECEIPT"
  | "PAYMENT"
  | "SALE"
  | "PURCHASE"
  | "GOODS_RECEIPT"
  | "SUPPLIER_INVOICE"
  | "PURCHASE_RETURN"
  | "RETURN"
  | "ADJUSTMENT"
  | "EXPENSE"
  | "CASHIER_SESSION"
  | "DAILY_CLOSING"
  | "STOCK_COUNT"
  | "SUPPLIER_PAYMENT"
  | "CUSTOMER"
  | "JOURNAL_ENTRY";

export interface NumberSequencePort {
  nextSequenceNumber(
    tenantId: string,
    entityType: NumberSequenceEntityType,
    branchId?: string | null,
  ): Promise<string>;
}

export const NUMBER_SEQUENCE_PORT = Symbol("NUMBER_SEQUENCE_PORT");
