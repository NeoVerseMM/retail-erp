export type NumberSequenceEntityType =
  "INVOICE" | "RECEIPT" | "PAYMENT" | "SALE" | "PURCHASE" | "RETURN" | "ADJUSTMENT" | "EXPENSE";

export interface NumberSequencePort {
  nextSequenceNumber(
    tenantId: string,
    entityType: NumberSequenceEntityType,
    branchId?: string | null,
  ): Promise<string>;
}

export const NUMBER_SEQUENCE_PORT = Symbol("NUMBER_SEQUENCE_PORT");
