import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import {
  type ImportBatch as PrismaImportBatch,
  Prisma,
} from "../../../generated/prisma-business/client.js";
import type {
  ImportBatchRecord,
  ImportBatchRepositoryPort,
  ImportBatchStatusValue,
  ImportBatchTypeValue,
  ImportRowValidationError,
} from "../domain/import-batch.repository.js";

function mapBatch(row: PrismaImportBatch): ImportBatchRecord {
  const errors = Array.isArray(row.errorSummary)
    ? (row.errorSummary as unknown as ImportRowValidationError[])
    : [];
  return {
    id: row.id,
    tenantId: row.tenantId,
    importType: row.importType as ImportBatchTypeValue,
    attachmentId: row.attachmentId,
    filename: row.filename,
    status: row.status as ImportBatchStatusValue,
    totalRows: row.totalRows,
    validRows: row.validRows,
    errorSummary: errors,
    previewData: row.previewData,
    importedById: row.importedById,
    createdAt: row.createdAt,
    committedAt: row.committedAt,
  };
}

@Injectable()
export class PrismaImportBatchRepository implements ImportBatchRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async createPreviewBatch(input: {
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
  }): Promise<ImportBatchRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.importBatch.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        importType: input.importType,
        attachmentId: input.attachmentId,
        filename: input.filename,
        status: "PREVIEWED",
        totalRows: input.totalRows,
        validRows: input.validRows,
        errorSummary: input.errorSummary as unknown as Prisma.InputJsonValue,
        previewData: input.previewData as Prisma.InputJsonValue,
        importedById: input.importedById,
      },
    });
    return mapBatch(created);
  }

  async listBatches(input: {
    readonly tenantId: string;
    readonly page: number;
    readonly limit: number;
    readonly importType?: ImportBatchTypeValue;
  }): Promise<{ readonly items: readonly ImportBatchRecord[]; readonly totalItems: number }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const where: Prisma.ImportBatchWhereInput = {
      tenantId: input.tenantId,
      ...(input.importType ? { importType: input.importType } : {}),
    };

    const totalItems = await tx.importBatch.count({ where });
    const importTypeSql = input.importType
      ? Prisma.sql`AND "import_type" = ${input.importType}::"business"."ImportBatchType"`
      : Prisma.empty;
    const offset = (input.page - 1) * input.limit;

    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        import_type: ImportBatchTypeValue;
        attachment_id: string | null;
        filename: string;
        status: ImportBatchStatusValue;
        total_rows: number;
        valid_rows: number;
        error_summary: unknown;
        preview_sample: unknown;
        imported_by_id: string;
        created_at: Date;
        committed_at: Date | null;
      }>
    >`
      SELECT
        "id",
        "tenant_id",
        "import_type",
        "attachment_id",
        "filename",
        "status",
        "total_rows",
        "valid_rows",
        "error_summary",
        CASE
          WHEN jsonb_typeof("preview_data") = 'array'
            THEN jsonb_path_query_array("preview_data", '$[0 to 9]')
          ELSE '[]'::jsonb
        END AS "preview_sample",
        "imported_by_id",
        "created_at",
        "committed_at"
      FROM "business"."import_batches"
      WHERE "tenant_id" = ${input.tenantId}::uuid
        ${importTypeSql}
      ORDER BY "created_at" DESC, "id" DESC
      LIMIT ${input.limit}
      OFFSET ${offset}
    `;

    return {
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        importType: row.import_type,
        attachmentId: row.attachment_id,
        filename: row.filename,
        status: row.status,
        totalRows: row.total_rows,
        validRows: row.valid_rows,
        errorSummary: Array.isArray(row.error_summary)
          ? (row.error_summary as ImportRowValidationError[])
          : [],
        previewData: row.preview_sample,
        importedById: row.imported_by_id,
        createdAt: row.created_at,
        committedAt: row.committed_at,
      })),
      totalItems,
    };
  }

  async findBatchById(tenantId: string, batchId: string): Promise<ImportBatchRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.importBatch.findUnique({
      where: { tenantId_id: { tenantId, id: batchId } },
    });
    return row ? mapBatch(row) : null;
  }

  async lockBatchForUpdate(tenantId: string, batchId: string): Promise<ImportBatchRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        import_type: ImportBatchTypeValue;
        attachment_id: string | null;
        filename: string;
        status: ImportBatchStatusValue;
        total_rows: number;
        valid_rows: number;
        error_summary: unknown;
        preview_data: unknown;
        imported_by_id: string;
        created_at: Date;
        committed_at: Date | null;
      }>
    >`
      SELECT "id", "tenant_id", "import_type", "attachment_id", "filename",
             "status", "total_rows", "valid_rows", "error_summary", "preview_data",
             "imported_by_id", "created_at", "committed_at"
      FROM "business"."import_batches"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${batchId}::uuid
      FOR UPDATE
    `;

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      importType: row.import_type,
      attachmentId: row.attachment_id,
      filename: row.filename,
      status: row.status,
      totalRows: row.total_rows,
      validRows: row.valid_rows,
      errorSummary: Array.isArray(row.error_summary)
        ? (row.error_summary as ImportRowValidationError[])
        : [],
      previewData: row.preview_data,
      importedById: row.imported_by_id,
      createdAt: row.created_at,
      committedAt: row.committed_at,
    };
  }

  async markBatchCommitted(
    tenantId: string,
    batchId: string,
    committedAt: Date,
  ): Promise<ImportBatchRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.importBatch.update({
      where: { tenantId_id: { tenantId, id: batchId } },
      data: {
        status: "COMMITTED",
        committedAt,
      },
    });
    return mapBatch(updated);
  }

  async resolveBranchMapByCode(
    tenantId: string,
  ): Promise<
    ReadonlyMap<string, { readonly id: string; readonly code: string; readonly isActive: boolean }>
  > {
    const tx = this.unitOfWork.getActiveTransaction();
    const branches = await tx.branch.findMany({
      where: { tenantId },
      select: { id: true, code: true, isActive: true },
    });
    return new Map(branches.map((b) => [b.code.trim().toUpperCase(), b]));
  }

  async findExistingOriginalInvoiceNumbers(
    tenantId: string,
    originalInvoiceNumbers: readonly string[],
  ): Promise<ReadonlySet<string>> {
    const unique = [...new Set(originalInvoiceNumbers.map((n) => n.trim()).filter(Boolean))];
    if (unique.length === 0) {
      return new Set();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.invoice.findMany({
      where: {
        tenantId,
        originalInvoiceNumber: { in: unique },
      },
      select: { originalInvoiceNumber: true },
    });
    return new Set(
      rows
        .map((r) => r.originalInvoiceNumber)
        .filter((val): val is string => typeof val === "string" && val.length > 0),
    );
  }
}
