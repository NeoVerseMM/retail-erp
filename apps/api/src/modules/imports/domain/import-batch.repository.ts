export type ImportBatchTypeValue =
  "PRODUCTS" | "OPENING_STOCK" | "CUSTOMERS" | "HISTORICAL_INVOICES";

export type ImportBatchStatusValue = "PREVIEWED" | "COMMITTED" | "FAILED";

export interface ImportRowValidationError {
  readonly rowNumber: number;
  readonly field: string;
  readonly message: string;
}

export interface ImportBatchRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly importType: ImportBatchTypeValue;
  readonly attachmentId: string | null;
  readonly filename: string;
  readonly status: ImportBatchStatusValue;
  readonly totalRows: number;
  readonly validRows: number;
  readonly errorSummary: readonly ImportRowValidationError[];
  readonly previewData: unknown;
  readonly importedById: string;
  readonly createdAt: Date;
  readonly committedAt: Date | null;
}

export interface ImportBatchRepositoryPort {
  createPreviewBatch(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly importType: ImportBatchTypeValue;
    readonly attachmentId: string | null;
    readonly filename: string;
    readonly totalRows: number;
    readonly validRows: number;
    readonly errorSummary: readonly ImportRowValidationError[];
    readonly previewData: unknown;
    readonly importedById: string;
  }): Promise<ImportBatchRecord>;

  listBatches(input: {
    readonly tenantId: string;
    readonly page: number;
    readonly limit: number;
    readonly importType?: ImportBatchTypeValue;
  }): Promise<{ readonly items: readonly ImportBatchRecord[]; readonly totalItems: number }>;

  findBatchById(tenantId: string, batchId: string): Promise<ImportBatchRecord | null>;

  lockBatchForUpdate(tenantId: string, batchId: string): Promise<ImportBatchRecord | null>;

  markBatchCommitted(
    tenantId: string,
    batchId: string,
    committedAt: Date,
  ): Promise<ImportBatchRecord>;

  resolveBranchMapByCode(
    tenantId: string,
  ): Promise<
    ReadonlyMap<string, { readonly id: string; readonly code: string; readonly isActive: boolean }>
  >;

  findExistingOriginalInvoiceNumbers?(
    tenantId: string,
    originalInvoiceNumbers: readonly string[],
  ): Promise<ReadonlySet<string>>;
}

export const IMPORT_BATCH_REPOSITORY_PORT = Symbol("IMPORT_BATCH_REPOSITORY_PORT");
