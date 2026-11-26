export type PrintDocumentTypeValue = "INVOICE" | "RECEIPT" | "DAILY_CLOSING" | "STATEMENT";

export interface PrintLogRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly documentType: PrintDocumentTypeValue;
  readonly documentId: string;
  readonly printNumber: number;
  readonly isReprint: boolean;
  readonly printedById: string;
  readonly printedByName: string | null;
  readonly approvedById: string | null;
  readonly approvedByName: string | null;
  readonly paperWidthMm: number;
  readonly reason: string | null;
  readonly printedAt: Date;
}

export interface CreatePrintLogInput {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly documentType: PrintDocumentTypeValue;
  readonly documentId: string;
  readonly printNumber: number;
  readonly isReprint: boolean;
  readonly printedById: string;
  readonly approvedById: string | null;
  readonly paperWidthMm: number;
  readonly reason: string | null;
}

export const PRINT_LOG_REPOSITORY_PORT = Symbol("PRINT_LOG_REPOSITORY_PORT");

export interface PrintLogRepositoryPort {
  verifyDocumentInBranch(
    tenantId: string,
    branchId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<boolean>;

  nextPrintNumberLocked(
    tenantId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<number>;

  create(input: CreatePrintLogInput): Promise<PrintLogRecord>;

  listByDocument(
    tenantId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<readonly PrintLogRecord[]>;
}
