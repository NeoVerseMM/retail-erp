import { Inject, Injectable } from "@nestjs/common";
import {
  QUANTITY_SCALE,
  compareDecimal,
  formatInvoiceDescriptionSnapshot,
  normalizeOptionalBilingualText,
  roundCost,
  roundMoney,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  IDEMPOTENCY_PORT,
  type IdempotencyPort,
  type IdempotentExecutionResult,
} from "../../../common/application/idempotency.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess } from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { CustomersFacade } from "../../customers/application/customers.facade.js";
import { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import { InvoicesFacade } from "../../invoices/application/invoices.facade.js";
import { ProductsFacade } from "../../products/application/products.facade.js";
import {
  IMPORT_BATCH_REPOSITORY_PORT,
  type ImportBatchRecord,
  type ImportBatchRepositoryPort,
  type ImportBatchTypeValue,
  type ImportRowValidationError,
} from "../domain/import-batch.repository.js";
import {
  hasFormulaPrefix,
  MAX_IMPORT_FILE_BYTES,
  parseSpreadsheetBufferAsync,
  sanitizeTextCell,
} from "../domain/spreadsheet-parser.js";

const WRITE_PERMISSION_BY_IMPORT_TYPE: Record<ImportBatchTypeValue, string> = {
  PRODUCTS: "products.write",
  OPENING_STOCK: "inventory.adjust",
  CUSTOMERS: "customers.write",
  HISTORICAL_INVOICES: "invoices.finalize",
};

function extractOptionalSecondaryName(cells: Readonly<Record<string, string>>): {
  readonly present: boolean;
  readonly value: string | null;
} {
  const keys = ["name_secondary", "burmese_name", "secondary_name"] as const;
  if (!keys.some((key) => key in cells)) {
    return { present: false, value: null };
  }
  for (const key of keys) {
    const raw = cells[key];
    if (raw !== undefined && raw.trim().length > 0) {
      return {
        present: true,
        value: normalizeOptionalBilingualText(sanitizeTextCell(raw)) ?? null,
      };
    }
  }
  return { present: true, value: null };
}

interface NormalizedProductRow {
  readonly rowNumber: number;
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary?: string | null;
  readonly barcode: string | null;
  readonly baseUnitId: string;
  readonly categoryId: string | null;
  readonly brandId: string | null;
  readonly defaultSellingPrice: string;
  readonly taxRate: string;
  readonly isTaxExempt: boolean;
  readonly reorderLevel: string;
}

interface NormalizedOpeningStockRow {
  readonly rowNumber: number;
  readonly branchId: string;
  readonly productId: string;
  readonly quantity: string;
  readonly unitCost: string;
}

interface NormalizedCustomerRow {
  readonly rowNumber: number;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary?: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly address: string | null;
  readonly creditLimit: string | null;
}

interface NormalizedHistoricalInvoiceRow {
  readonly rowNumber: number;
  readonly branchId: string;
  readonly customerId: string;
  readonly originalInvoiceNumber: string;
  readonly issuedAt: string;
  readonly dueAt: string | null;
  readonly paidTotal: string;
  readonly notes: string | null;
  readonly productId: string | null;
  readonly descriptionSnapshot: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly taxRate?: string;
}

export interface SerializedImportBatch {
  readonly id: string;
  readonly importType: ImportBatchTypeValue;
  readonly attachmentId: string | null;
  readonly filename: string;
  readonly status: string;
  readonly totalRows: number;
  readonly validRows: number;
  readonly errorSummary: readonly ImportRowValidationError[];
  readonly previewSample: readonly unknown[];
  readonly importedById: string;
  readonly createdAt: string;
  readonly committedAt: string | null;
}

export interface CommitImportResult {
  readonly batch: SerializedImportBatch;
  readonly appliedCount: number;
}

function assertPermissionForImportType(
  principal: StaffTenantContext,
  importType: ImportBatchTypeValue,
): void {
  const required = WRITE_PERMISSION_BY_IMPORT_TYPE[importType];
  if (!principal.permissions.includes(required)) {
    throw new ForbiddenDomainError(
      `Missing permission "${required}" for ${importType} imports.`,
      "INSUFFICIENT_PERMISSIONS",
    );
  }
}

function parseStrictNonNegativeDecimal(raw: string, maxScale?: number): string | null {
  if (!raw || raw.startsWith("=")) {
    return null;
  }
  try {
    const dec = toDecimal(raw);
    if (!dec.isFinite() || dec.isNegative()) {
      return null;
    }
    if (maxScale !== undefined && (dec.decimalPlaces() ?? 0) > maxScale) {
      return null;
    }
    return dec.toString();
  } catch {
    return null;
  }
}

function serializeBatch(batch: ImportBatchRecord): SerializedImportBatch {
  const rows = Array.isArray(batch.previewData) ? batch.previewData : [];
  return {
    id: batch.id,
    importType: batch.importType,
    attachmentId: batch.attachmentId,
    filename: batch.filename,
    status: batch.status,
    totalRows: batch.totalRows,
    validRows: batch.validRows,
    errorSummary: batch.errorSummary,
    previewSample: rows.slice(0, 10),
    importedById: batch.importedById,
    createdAt: batch.createdAt.toISOString(),
    committedAt: batch.committedAt?.toISOString() ?? null,
  };
}

@Injectable()
export class ImportsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(IMPORT_BATCH_REPOSITORY_PORT) private readonly batchRepo: ImportBatchRepositoryPort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly attachmentsFacade: AttachmentsFacade,
    private readonly productsFacade: ProductsFacade,
    private readonly inventoryFacade: InventoryFacade,
    private readonly customersFacade: CustomersFacade,
    private readonly invoicesFacade: InvoicesFacade,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  async previewImport(
    principal: StaffTenantContext,
    input: {
      readonly importType: ImportBatchTypeValue;
      readonly attachmentId?: string;
      readonly uploadedFile?: {
        readonly filename: string;
        readonly mimeType?: string;
        readonly buffer: Buffer;
      };
    },
  ): Promise<SerializedImportBatch> {
    assertPermissionForImportType(principal, input.importType);

    if (!input.attachmentId && !input.uploadedFile) {
      throw new ValidationDomainError(
        "Provide either attachmentId (verified EXCEL_IMPORT) or a multipart file upload.",
        "IMPORT_SOURCE_REQUIRED",
      );
    }

    let filename: string;
    let mimeType: string | undefined;
    let buffer: Buffer;
    let attachmentId: string | null = null;

    if (input.attachmentId) {
      const resolvedAttachmentId = input.attachmentId;
      const attachment = await this.unitOfWork.runInTenantTransaction(principal, () =>
        this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
          principal.tenantId,
          resolvedAttachmentId,
          "IMPORT",
        ),
      );
      buffer = await this.attachmentsFacade.readVerifiedBuffer(attachment, MAX_IMPORT_FILE_BYTES);
      filename = attachment.originalFilename;
      mimeType = attachment.mimeType;
      attachmentId = attachment.id;
    } else {
      const file = input.uploadedFile!;
      filename = file.filename;
      mimeType = file.mimeType;
      buffer = file.buffer;
    }

    const parsed = await parseSpreadsheetBufferAsync({ filename, mimeType, buffer });

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { normalizedRows, errors } = await this.validateAndNormalizeRows(
        principal,
        input.importType,
        parsed.rows,
      );

      const errorRowSet = new Set(errors.map((e) => e.rowNumber));
      const validRows = parsed.rows.length - errorRowSet.size;
      const batchId = uuidv7();

      const saved = await this.batchRepo.createPreviewBatch({
        id: batchId,
        tenantId: principal.tenantId,
        importType: input.importType,
        attachmentId,
        filename,
        totalRows: parsed.rows.length,
        validRows,
        errorSummary: errors,
        previewData: normalizedRows,
        importedById: principal.actorId,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "IMPORT_PREVIEWED",
        entityType: "import_batches",
        entityId: saved.id,
        newValues: {
          importType: saved.importType,
          filename: saved.filename,
          totalRows: saved.totalRows,
          validRows: saved.validRows,
          errorCount: saved.errorSummary.length,
        },
        requestId: principal.requestId,
      });

      return serializeBatch(saved);
    });
  }

  async commitImport(
    principal: StaffTenantContext,
    idempotencyKey: string,
    batchId: string,
  ): Promise<IdempotentExecutionResult<CommitImportResult>> {
    return this.unitOfWork.runInTenantTransaction(
      principal,
      async () => {
        const preCheck = await this.batchRepo.findBatchById(principal.tenantId, batchId);
        if (!preCheck) {
          throw new NotFoundDomainError(
            `Import batch "${batchId}" not found.`,
            "IMPORT_BATCH_NOT_FOUND",
          );
        }
        assertPermissionForImportType(principal, preCheck.importType);

        // Verify branch access pre-check for branch-scoped imports using the exact import write permission
        if (
          (preCheck.importType === "OPENING_STOCK" ||
            preCheck.importType === "HISTORICAL_INVOICES") &&
          Array.isArray(preCheck.previewData)
        ) {
          const requiredPerm = WRITE_PERMISSION_BY_IMPORT_TYPE[preCheck.importType];
          for (const row of preCheck.previewData as Array<{ branchId?: string }>) {
            if (row.branchId) {
              assertBranchAccess(principal, row.branchId, requiredPerm);
            }
          }
        }

        return this.idempotencyPort.executeIdempotent({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          endpoint: "POST /api/v1/imports/excel/commit",
          idempotencyKey,
          payload: { batchId },
          successStatusCode: 200,
          work: async () => {
            const batch = await this.batchRepo.lockBatchForUpdate(principal.tenantId, batchId);
            if (!batch) {
              throw new NotFoundDomainError(
                `Import batch "${batchId}" not found.`,
                "IMPORT_BATCH_NOT_FOUND",
              );
            }
            if (batch.status === "COMMITTED") {
              throw new ConflictDomainError(
                "Import batch has already been committed.",
                "IMPORT_BATCH_ALREADY_COMMITTED",
              );
            }
            if (batch.status !== "PREVIEWED") {
              throw new ConflictDomainError(
                `Import batch with status ${batch.status} cannot be committed.`,
                "IMPORT_BATCH_INVALID_STATUS",
              );
            }
            if (batch.errorSummary.length > 0 || batch.validRows !== batch.totalRows) {
              throw new ValidationDomainError(
                "Import batch contains row validation errors and cannot be committed.",
                "IMPORT_BATCH_HAS_ERRORS",
              );
            }

            const rows = Array.isArray(batch.previewData) ? batch.previewData : [];
            let appliedCount = 0;

            if (batch.importType === "PRODUCTS") {
              for (const row of rows as NormalizedProductRow[]) {
                await this.productsFacade.upsertImportedProductInCurrentTx(principal, row);
                appliedCount += 1;
              }
            } else if (batch.importType === "OPENING_STOCK") {
              for (const row of rows as NormalizedOpeningStockRow[]) {
                assertBranchAccess(
                  principal,
                  row.branchId,
                  WRITE_PERMISSION_BY_IMPORT_TYPE.OPENING_STOCK,
                );
                await this.inventoryFacade.applyStockMovementInCurrentTx({
                  tenantId: principal.tenantId,
                  branchId: row.branchId,
                  productId: row.productId,
                  movementType: "OPENING_BALANCE",
                  quantityDelta: row.quantity,
                  unitCost: row.unitCost,
                  updateWac: true,
                  referenceType: "IMPORT_BATCH",
                  referenceId: batch.id,
                  actorId: principal.actorId,
                });
                appliedCount += 1;
              }
            } else if (batch.importType === "CUSTOMERS") {
              for (const row of rows as NormalizedCustomerRow[]) {
                await this.customersFacade.upsertImportedCustomerInCurrentTx(principal, row);
                appliedCount += 1;
              }
            } else if (batch.importType === "HISTORICAL_INVOICES") {
              const grouped = new Map<string, NormalizedHistoricalInvoiceRow[]>();
              for (const row of rows as NormalizedHistoricalInvoiceRow[]) {
                const bucket = grouped.get(row.originalInvoiceNumber);
                if (bucket) {
                  bucket.push(row);
                } else {
                  grouped.set(row.originalInvoiceNumber, [row]);
                }
              }

              for (const [origNo, lines] of grouped.entries()) {
                const first = lines[0]!;
                assertBranchAccess(
                  principal,
                  first.branchId,
                  WRITE_PERMISSION_BY_IMPORT_TYPE.HISTORICAL_INVOICES,
                );
                await this.invoicesFacade.createHistoricalInvoiceInCurrentTx(principal, {
                  branchId: first.branchId,
                  customerId: first.customerId,
                  originalInvoiceNumber: origNo,
                  issuedAt: first.issuedAt,
                  dueAt: first.dueAt,
                  paidTotal: first.paidTotal,
                  notes: first.notes,
                  sourceType: "HISTORICAL_IMPORT",
                  importBatchId: batch.id,
                  importSource: batch.filename,
                  items: lines.map((line) => ({
                    productId: line.productId,
                    descriptionSnapshot: line.descriptionSnapshot,
                    unitId: line.unitId,
                    quantity: line.quantity,
                    unitPrice: line.unitPrice,
                    taxRate: line.taxRate,
                  })),
                });
                appliedCount += 1;
              }
            }

            const committed = await this.batchRepo.markBatchCommitted(
              principal.tenantId,
              batch.id,
              new Date(),
            );

            await this.auditLogs.recordInCurrentTx({
              tenantId: principal.tenantId,
              actorId: principal.actorId,
              actorType: "STAFF",
              action: "IMPORT_COMMITTED",
              entityType: "import_batches",
              entityId: committed.id,
              oldValues: { status: batch.status },
              newValues: {
                status: committed.status,
                importType: committed.importType,
                appliedCount,
              },
              requestId: principal.requestId,
            });

            return {
              batch: serializeBatch(committed),
              appliedCount,
            };
          },
        });
      },
      { timeoutMs: 60_000 },
    );
  }

  async listBatches(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly importType?: ImportBatchTypeValue;
    },
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.batchRepo.listBatches({
        tenantId: principal.tenantId,
        page: query.page,
        limit: query.limit,
        importType: query.importType,
      });
      return {
        data: result.items.map(serializeBatch),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getBatch(principal: StaffTenantContext, batchId: string): Promise<SerializedImportBatch> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const batch = await this.batchRepo.findBatchById(principal.tenantId, batchId);
      if (!batch) {
        throw new NotFoundDomainError(
          `Import batch "${batchId}" not found.`,
          "IMPORT_BATCH_NOT_FOUND",
        );
      }
      return serializeBatch(batch);
    });
  }

  private async validateAndNormalizeRows(
    principal: StaffTenantContext,
    importType: ImportBatchTypeValue,
    rows: ReadonlyArray<{
      readonly rowNumber: number;
      readonly cells: Readonly<Record<string, string>>;
    }>,
  ): Promise<{ readonly normalizedRows: unknown[]; readonly errors: ImportRowValidationError[] }> {
    const errors: ImportRowValidationError[] = [];
    const normalizedRows: unknown[] = [];

    if (importType === "PRODUCTS") {
      const refs = await this.productsFacade.findImportReferenceMapsInCurrentTx(principal.tenantId);
      for (const row of rows) {
        const sku = row.cells["sku"]?.trim() ?? "";
        const name = sanitizeTextCell(row.cells["name"] ?? "");
        const unitCode = (row.cells["base_unit_code"] ?? "").trim().toUpperCase();
        const priceRaw = row.cells["default_selling_price"] ?? "";

        if (!sku || hasFormulaPrefix(sku)) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "sku",
            message: "Valid SKU without leading formula characters is required.",
          });
          continue;
        }
        if (!name) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "name",
            message: "Product name is required.",
          });
          continue;
        }
        const unit = refs.unitByCode.get(unitCode);
        if (!unit) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "base_unit_code",
            message: `Unknown unit code "${unitCode}".`,
          });
          continue;
        }
        const priceValid = parseStrictNonNegativeDecimal(priceRaw, 2);
        if (priceValid === null) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "default_selling_price",
            message: "default_selling_price must be a non-negative decimal with up to 2 decimals.",
          });
          continue;
        }

        const taxRaw = row.cells["tax_rate"]?.trim() || "0";
        const taxValid = parseStrictNonNegativeDecimal(taxRaw, 2);
        if (taxValid === null || compareDecimal(taxValid, "100") > 0) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "tax_rate",
            message: "tax_rate must be between 0 and 100 with up to 2 decimals.",
          });
          continue;
        }

        const reorderRaw = row.cells["reorder_level"]?.trim() || "0";
        const reorderValid = parseStrictNonNegativeDecimal(reorderRaw, QUANTITY_SCALE);
        if (reorderValid === null) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "reorder_level",
            message: `reorder_level must be non-negative with up to ${QUANTITY_SCALE} decimals.`,
          });
          continue;
        }

        const catName = row.cells["category_name"]?.trim().toLowerCase() ?? "";
        let categoryId: string | null = null;
        if (catName) {
          categoryId = refs.categoryByName.get(catName) ?? null;
          if (!categoryId) {
            errors.push({
              rowNumber: row.rowNumber,
              field: "category_name",
              message: `Unknown category "${row.cells["category_name"]}".`,
            });
            continue;
          }
        }

        const brandName = row.cells["brand_name"]?.trim().toLowerCase() ?? "";
        let brandId: string | null = null;
        if (brandName) {
          brandId = refs.brandByName.get(brandName) ?? null;
          if (!brandId) {
            errors.push({
              rowNumber: row.rowNumber,
              field: "brand_name",
              message: `Unknown brand "${row.cells["brand_name"]}".`,
            });
            continue;
          }
        }

        const rawBarcode = row.cells["barcode"]?.trim() ?? "";
        if (rawBarcode && hasFormulaPrefix(rawBarcode)) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "barcode",
            message: "Barcode cannot start with formula characters.",
          });
          continue;
        }

        const secondary = extractOptionalSecondaryName(row.cells);
        if (secondary.value && secondary.value.length > 200) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "name_secondary",
            message: "Secondary product name cannot exceed 200 characters.",
          });
          continue;
        }

        const exemptRaw = (row.cells["is_tax_exempt"] ?? "").trim().toLowerCase();
        normalizedRows.push({
          rowNumber: row.rowNumber,
          sku,
          name,
          ...(secondary.present ? { nameSecondary: secondary.value } : {}),
          barcode: rawBarcode || null,
          baseUnitId: unit.id,
          categoryId,
          brandId,
          defaultSellingPrice: roundMoney(priceValid, 2),
          taxRate: roundMoney(taxValid, 2),
          isTaxExempt: exemptRaw === "true" || exemptRaw === "1" || exemptRaw === "yes",
          reorderLevel: roundQuantity(reorderValid, QUANTITY_SCALE),
        } satisfies NormalizedProductRow);
      }
      return { normalizedRows, errors };
    }

    if (importType === "OPENING_STOCK") {
      const branches = await this.batchRepo.resolveBranchMapByCode(principal.tenantId);
      const productsBySku = await this.productsFacade.findImportProductsBySkusInCurrentTx(
        principal.tenantId,
        rows.map((r) => r.cells["sku"] ?? ""),
      );
      for (const row of rows) {
        const branchCode = (row.cells["branch_code"] ?? "").trim().toUpperCase();
        const branch = branches.get(branchCode);
        if (!branch || !branch.isActive) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "branch_code",
            message: `Active branch "${branchCode}" not found.`,
          });
          continue;
        }
        try {
          assertBranchAccess(principal, branch.id, WRITE_PERMISSION_BY_IMPORT_TYPE.OPENING_STOCK);
        } catch {
          errors.push({
            rowNumber: row.rowNumber,
            field: "branch_code",
            message: `You do not have access to branch "${branchCode}".`,
          });
          continue;
        }

        const sku = (row.cells["sku"] ?? "").trim();
        const product = sku ? (productsBySku.get(sku) ?? null) : null;
        if (!product || !product.isActive || product.archivedAt !== null) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "sku",
            message: `Active product SKU "${sku}" not found.`,
          });
          continue;
        }

        const qtyValid = parseStrictNonNegativeDecimal(row.cells["quantity"] ?? "", QUANTITY_SCALE);
        if (qtyValid === null || compareDecimal(qtyValid, "0") <= 0) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "quantity",
            message: `quantity must be a positive decimal with up to ${QUANTITY_SCALE} decimals.`,
          });
          continue;
        }
        if (!product.baseUnitAllowsDecimal && !toDecimal(qtyValid).isInteger()) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "quantity",
            message: `Unit ${product.baseUnitCode} does not allow fractional quantities.`,
          });
          continue;
        }

        const costValid = parseStrictNonNegativeDecimal(row.cells["unit_cost"] ?? "", 4);
        if (costValid === null) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "unit_cost",
            message: "unit_cost must be a non-negative decimal with up to 4 decimals.",
          });
          continue;
        }

        normalizedRows.push({
          rowNumber: row.rowNumber,
          branchId: branch.id,
          productId: product.id,
          quantity: roundQuantity(qtyValid, QUANTITY_SCALE),
          unitCost: roundCost(costValid, 4),
        } satisfies NormalizedOpeningStockRow);
      }
      return { normalizedRows, errors };
    }

    if (importType === "CUSTOMERS") {
      for (const row of rows) {
        const code = (row.cells["code"] ?? "").trim();
        const name = sanitizeTextCell(row.cells["name"] ?? "");
        if (
          !code ||
          code.toUpperCase() === "WALKIN" ||
          !/^[A-Za-z0-9_][A-Za-z0-9_-]*$/.test(code)
        ) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "code",
            message:
              "Valid non-WALKIN customer code (must start with letter, digit, or _; no leading '-') is required.",
          });
          continue;
        }
        if (!name || name.length < 2) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "name",
            message: "Customer name must be at least 2 characters.",
          });
          continue;
        }

        const creditRaw = row.cells["credit_limit"]?.trim() ?? "";
        let creditLimit: string | null = null;
        if (creditRaw) {
          const validCredit = parseStrictNonNegativeDecimal(creditRaw, 2);
          if (validCredit === null) {
            errors.push({
              rowNumber: row.rowNumber,
              field: "credit_limit",
              message: "credit_limit must be non-negative with up to 2 decimals.",
            });
            continue;
          }
          creditLimit = roundMoney(validCredit, 2);
        }

        const rawEmail = row.cells["email"]?.trim().toLowerCase() ?? "";
        if (
          rawEmail &&
          (hasFormulaPrefix(rawEmail) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail))
        ) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "email",
            message: "Customer email must be a valid email address without formula prefixes.",
          });
          continue;
        }

        const secondary = extractOptionalSecondaryName(row.cells);
        if (secondary.value && secondary.value.length > 160) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "name_secondary",
            message: "Secondary customer name cannot exceed 160 characters.",
          });
          continue;
        }

        const rawAddress = row.cells["address"]?.trim() ?? "";
        normalizedRows.push({
          rowNumber: row.rowNumber,
          code,
          name,
          ...(secondary.present ? { nameSecondary: secondary.value } : {}),
          phone: row.cells["phone"]?.trim() ? row.cells["phone"]!.trim() : null,
          email: rawEmail || null,
          address: rawAddress ? sanitizeTextCell(rawAddress) : null,
          creditLimit,
        } satisfies NormalizedCustomerRow);
      }
      return { normalizedRows, errors };
    }

    // HISTORICAL_INVOICES
    const branches = await this.batchRepo.resolveBranchMapByCode(principal.tenantId);
    const catalogRefs = await this.productsFacade.findImportReferenceMapsInCurrentTx(
      principal.tenantId,
    );
    const productsBySku = await this.productsFacade.findImportProductsBySkusInCurrentTx(
      principal.tenantId,
      rows.map((r) => r.cells["sku"] ?? ""),
    );
    const customersLookup =
      await this.customersFacade.findActiveCustomersByCodesAndPhonesInCurrentTx(
        principal.tenantId,
        {
          codes: rows.map((r) => r.cells["customer_code"] ?? ""),
          phones: rows.map((r) => r.cells["customer_phone"] ?? ""),
        },
      );
    const existingInvoiceNumbers = this.batchRepo.findExistingOriginalInvoiceNumbers
      ? await this.batchRepo.findExistingOriginalInvoiceNumbers(
          principal.tenantId,
          rows.map((r) => r.cells["original_invoice_number"] ?? ""),
        )
      : new Set<string>();
    const headerByOriginalInvoiceNo = new Map<
      string,
      {
        readonly branchId: string;
        readonly customerId: string;
        readonly issuedAt: string;
        readonly paidTotal: string;
      }
    >();

    for (const row of rows) {
      const branchCode = (row.cells["branch_code"] ?? "").trim().toUpperCase();
      const branch = branches.get(branchCode);
      if (!branch || !branch.isActive) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "branch_code",
          message: `Active branch "${branchCode}" not found.`,
        });
        continue;
      }
      try {
        assertBranchAccess(
          principal,
          branch.id,
          WRITE_PERMISSION_BY_IMPORT_TYPE.HISTORICAL_INVOICES,
        );
      } catch {
        errors.push({
          rowNumber: row.rowNumber,
          field: "branch_code",
          message: `You do not have access to branch "${branchCode}".`,
        });
        continue;
      }

      const originalInvoiceNumber = (row.cells["original_invoice_number"] ?? "").trim();
      if (!originalInvoiceNumber || hasFormulaPrefix(originalInvoiceNumber)) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "original_invoice_number",
          message: "original_invoice_number is required and cannot start with formula characters.",
        });
        continue;
      }
      if (existingInvoiceNumbers.has(originalInvoiceNumber)) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "original_invoice_number",
          message: `Original paper invoice number "${originalInvoiceNumber}" has already been migrated.`,
        });
        continue;
      }

      const customer = customersLookup.resolve({
        code: row.cells["customer_code"],
        phone: row.cells["customer_phone"],
      });
      if (!customer) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "customer_code",
          message: "Active customer matching customer_code or customer_phone was not found.",
        });
        continue;
      }

      const issuedRaw = (row.cells["issued_at"] ?? "").trim();
      const issuedDate = new Date(issuedRaw);
      if (!issuedRaw || Number.isNaN(issuedDate.getTime())) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "issued_at",
          message: "Valid ISO issued_at date is required.",
        });
        continue;
      }

      const dueRaw = (row.cells["due_at"] ?? "").trim();
      if (dueRaw && Number.isNaN(new Date(dueRaw).getTime())) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "due_at",
          message: "Invalid ISO due_at date.",
        });
        continue;
      }

      const unitCode = (row.cells["unit_code"] ?? "").trim().toUpperCase();
      const unit = catalogRefs.unitByCode.get(unitCode);
      if (!unit) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "unit_code",
          message: `Unit "${unitCode}" not found.`,
        });
        continue;
      }

      const sku = (row.cells["sku"] ?? "").trim();
      let productId: string | null = null;
      let defaultDesc = "";
      if (sku) {
        const product = productsBySku.get(sku) ?? null;
        if (!product) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "sku",
            message: `Product SKU "${sku}" not found (leave blank for unmapped item).`,
          });
          continue;
        }
        productId = product.id;
        defaultDesc = formatInvoiceDescriptionSnapshot(product.name, product.nameSecondary);
      }

      const descriptionSnapshot =
        sanitizeTextCell(row.cells["description"] ?? "") || defaultDesc || "Historical Paper Line";

      const qtyValid = parseStrictNonNegativeDecimal(row.cells["quantity"] ?? "", QUANTITY_SCALE);
      if (qtyValid === null || compareDecimal(qtyValid, "0") <= 0) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "quantity",
          message: `quantity must be a positive decimal with up to ${QUANTITY_SCALE} decimals.`,
        });
        continue;
      }
      if (!unit.allowsDecimal && !toDecimal(qtyValid).isInteger()) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "quantity",
          message: `Unit ${unit.code} requires an integer quantity.`,
        });
        continue;
      }

      const priceValid = parseStrictNonNegativeDecimal(row.cells["unit_price"] ?? "", 2);
      if (priceValid === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "unit_price",
          message: "unit_price must be a non-negative decimal with up to 2 decimals.",
        });
        continue;
      }

      const paidRaw = row.cells["paid_total"]?.trim() || "0";
      const paidValid = parseStrictNonNegativeDecimal(paidRaw, 2);
      if (paidValid === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: "paid_total",
          message: "paid_total must be a non-negative decimal with up to 2 decimals.",
        });
        continue;
      }

      const taxRaw = row.cells["tax_rate"]?.trim() ?? "";
      let taxRate: string | undefined;
      if (taxRaw) {
        const validTax = parseStrictNonNegativeDecimal(taxRaw, 2);
        if (validTax === null || compareDecimal(validTax, "100") > 0) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "tax_rate",
            message: "tax_rate must be between 0 and 100 with up to 2 decimals.",
          });
          continue;
        }
        taxRate = roundMoney(validTax, 2);
      }

      const notes = row.cells["notes"]?.trim() ? sanitizeTextCell(row.cells["notes"]!) : null;
      const issuedAtIso = issuedDate.toISOString();
      const paidTotalNorm = roundMoney(paidValid, 2);

      const seenHeader = headerByOriginalInvoiceNo.get(originalInvoiceNumber);
      if (seenHeader) {
        if (
          seenHeader.branchId !== branch.id ||
          seenHeader.customerId !== customer.id ||
          seenHeader.issuedAt !== issuedAtIso ||
          seenHeader.paidTotal !== paidTotalNorm
        ) {
          errors.push({
            rowNumber: row.rowNumber,
            field: "original_invoice_number",
            message: `Multi-line historical invoice "${originalInvoiceNumber}" has inconsistent branch, customer, issued_at, or paid_total across rows.`,
          });
          continue;
        }
      } else {
        headerByOriginalInvoiceNo.set(originalInvoiceNumber, {
          branchId: branch.id,
          customerId: customer.id,
          issuedAt: issuedAtIso,
          paidTotal: paidTotalNorm,
        });
      }

      normalizedRows.push({
        rowNumber: row.rowNumber,
        branchId: branch.id,
        customerId: customer.id,
        originalInvoiceNumber,
        issuedAt: issuedAtIso,
        dueAt: dueRaw ? new Date(dueRaw).toISOString() : null,
        paidTotal: paidTotalNorm,
        notes,
        productId,
        descriptionSnapshot,
        unitId: unit.id,
        quantity: roundQuantity(qtyValid, QUANTITY_SCALE),
        unitPrice: roundMoney(priceValid, 2),
        ...(taxRate !== undefined ? { taxRate } : {}),
      } satisfies NormalizedHistoricalInvoiceRow);
    }

    return { normalizedRows, errors };
  }
}
