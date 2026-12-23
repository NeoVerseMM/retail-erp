import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants, formatBaseQuantity } from "@retail-erp/shared-utils";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { toSqlLikeContainsPattern } from "../../../common/infrastructure/database/sql-like.util.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  LockedPurchaseState,
  LockedSupplierInvoiceState,
} from "../domain/purchase-calculator.js";
import type { ReorderCandidateInput } from "../domain/reorder-planner.js";
import type {
  GoodsReceiptRecord,
  ListGoodsReceiptsFilter,
  ListPurchasesFilter,
  ListReorderCandidatesFilter,
  ListSupplierInvoicesFilter,
  ListSupplierPaymentsFilter,
  PurchaseDetailRecord,
  PurchaseRepositoryPort,
  PurchaseReturnRecord,
  PurchaseSummaryRecord,
  ResolvedPurchaseDraftContext,
  SupplierInvoiceRecord,
  SupplierInvoiceStatusValue,
  SupplierPaymentMethodValue,
  SupplierPaymentRecord,
} from "../domain/purchase.repository.js";
import type {
  LockedSupplierInvoiceForPayment,
  PlannedPurchaseBalanceUpdate,
  PlannedSupplierInvoiceUpdate,
} from "../domain/supplier-payment-planner.js";

function buildBranchWhere(
  branchId?: string,
  allowedBranchIds?: readonly string[],
): string | { in: string[] } | undefined {
  if (branchId) {
    return branchId;
  }
  if (allowedBranchIds) {
    return { in: [...allowedBranchIds] };
  }
  return undefined;
}

function mapSummary(row: {
  id: string;
  tenantId: string;
  branchId: string;
  branch: { code: string; name: string };
  supplierId: string;
  supplier: { code: string; name: string };
  purchaseNumber: string;
  status: PurchaseSummaryRecord["status"];
  purchasedAt: Date;
  dueAt: Date | null;
  receivedAt: Date | null;
  receivedById: string | null;
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  returnedAmount: Prisma.Decimal;
  creditedAmount: Prisma.Decimal;
  outstandingAmount: Prisma.Decimal;
  notes: string | null;
  approvedById: string | null;
  approvedAt: Date | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}): PurchaseSummaryRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    supplierId: row.supplierId,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    purchaseNumber: row.purchaseNumber,
    status: row.status,
    purchasedAt: row.purchasedAt,
    dueAt: row.dueAt,
    receivedAt: row.receivedAt,
    receivedById: row.receivedById,
    subtotal: row.subtotal.toFixed(2),
    discountAmount: row.discountAmount.toFixed(2),
    taxTotal: row.taxTotal.toFixed(2),
    totalAmount: row.totalAmount.toFixed(2),
    paidAmount: row.paidAmount.toFixed(2),
    returnedAmount: row.returnedAmount.toFixed(2),
    creditedAmount: row.creditedAmount.toFixed(2),
    outstandingAmount: row.outstandingAmount.toFixed(2),
    notes: row.notes,
    approvedById: row.approvedById,
    approvedAt: row.approvedAt,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapGoodsReceipt(row: {
  id: string;
  tenantId: string;
  branchId: string;
  branch: { code: string; name: string };
  purchaseId: string;
  purchase: { purchaseNumber: string };
  supplierId: string;
  supplier: { code: string; name: string };
  receiptNumber: string;
  receivedAt: Date;
  receivedById: string;
  notes: string | null;
  createdAt: Date;
  items: Array<{
    id: string;
    purchaseItemId: string;
    productId: string;
    product: { sku: string; name: string };
    unitId: string;
    unit: { code: string };
    receivedQuantity: Prisma.Decimal;
    conversionFactor: Prisma.Decimal;
    baseQuantity: Prisma.Decimal;
    unitCost: Prisma.Decimal;
    baseUnitCost: Prisma.Decimal;
    lineTotal: Prisma.Decimal;
  }>;
}): GoodsReceiptRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    purchaseId: row.purchaseId,
    purchaseNumber: row.purchase.purchaseNumber,
    supplierId: row.supplierId,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    receiptNumber: row.receiptNumber,
    receivedAt: row.receivedAt,
    receivedById: row.receivedById,
    notes: row.notes,
    createdAt: row.createdAt,
    items: row.items.map((item) => ({
      id: item.id,
      purchaseItemId: item.purchaseItemId,
      productId: item.productId,
      sku: item.product.sku,
      productName: item.product.name,
      unitId: item.unitId,
      unitCode: item.unit.code,
      receivedQuantity: item.receivedQuantity.toFixed(4),
      conversionFactor: item.conversionFactor.toFixed(6),
      baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
      unitCost: item.unitCost.toFixed(2),
      baseUnitCost: item.baseUnitCost.toFixed(4),
      lineTotal: item.lineTotal.toFixed(2),
    })),
  };
}

function mapSupplierInvoice(row: {
  id: string;
  tenantId: string;
  branchId: string;
  branch: { code: string; name: string };
  supplierId: string;
  supplier: { code: string; name: string };
  purchaseId: string;
  purchase: { purchaseNumber: string };
  goodsReceiptId: string | null;
  invoiceNumber: string;
  supplierReferenceNo: string | null;
  status: SupplierInvoiceStatusValue;
  invoiceDate: Date;
  creditTermDays: number | null;
  dueDate: Date | null;
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  paidAmount: Prisma.Decimal;
  creditedAmount: Prisma.Decimal;
  outstandingAmount: Prisma.Decimal;
  notes: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}): SupplierInvoiceRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    supplierId: row.supplierId,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    purchaseId: row.purchaseId,
    purchaseNumber: row.purchase.purchaseNumber,
    goodsReceiptId: row.goodsReceiptId,
    invoiceNumber: row.invoiceNumber,
    supplierReferenceNo: row.supplierReferenceNo,
    status: row.status,
    invoiceDate: row.invoiceDate,
    creditTermDays: row.creditTermDays,
    dueDate: row.dueDate,
    subtotal: row.subtotal.toFixed(2),
    discountAmount: row.discountAmount.toFixed(2),
    taxTotal: row.taxTotal.toFixed(2),
    totalAmount: row.totalAmount.toFixed(2),
    paidAmount: row.paidAmount.toFixed(2),
    creditedAmount: row.creditedAmount.toFixed(2),
    outstandingAmount: row.outstandingAmount.toFixed(2),
    notes: row.notes,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapPurchaseReturn(row: {
  id: string;
  tenantId: string;
  branchId: string;
  purchaseId: string;
  supplierId: string;
  supplierInvoiceId: string | null;
  returnNumber: string;
  reason: string;
  returnedAt: Date;
  totalReturnAmount: Prisma.Decimal;
  apCreditApplied: Prisma.Decimal;
  refundDueAmount: Prisma.Decimal;
  createdById: string;
  createdAt: Date;
  items: Array<{
    id: string;
    purchaseItemId: string;
    productId: string;
    product: { sku: string; name: string };
    unitId: string;
    unit: { code: string };
    quantity: Prisma.Decimal;
    conversionFactor: Prisma.Decimal;
    baseQuantity: Prisma.Decimal;
    unitCost: Prisma.Decimal;
    baseUnitCost: Prisma.Decimal;
    taxRefundAmount: Prisma.Decimal;
    lineTotal: Prisma.Decimal;
  }>;
}): PurchaseReturnRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    purchaseId: row.purchaseId,
    supplierId: row.supplierId,
    supplierInvoiceId: row.supplierInvoiceId,
    returnNumber: row.returnNumber,
    reason: row.reason,
    returnedAt: row.returnedAt,
    totalReturnAmount: row.totalReturnAmount.toFixed(2),
    apCreditApplied: row.apCreditApplied.toFixed(2),
    refundDueAmount: row.refundDueAmount.toFixed(2),
    createdById: row.createdById,
    createdAt: row.createdAt,
    items: row.items.map((item) => ({
      id: item.id,
      purchaseItemId: item.purchaseItemId,
      productId: item.productId,
      sku: item.product.sku,
      productName: item.product.name,
      unitId: item.unitId,
      unitCode: item.unit.code,
      quantity: item.quantity.toFixed(4),
      conversionFactor: item.conversionFactor.toFixed(6),
      baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
      unitCost: item.unitCost.toFixed(2),
      baseUnitCost: item.baseUnitCost.toFixed(4),
      taxRefundAmount: item.taxRefundAmount.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
    })),
  };
}

@Injectable()
export class PrismaPurchaseRepository implements PurchaseRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListPurchasesFilter): Promise<{
    readonly items: readonly PurchaseSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.PurchaseWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(search
        ? {
            OR: [
              { purchaseNumber: { contains: search, mode: "insensitive" } },
              { supplier: { name: { contains: search, mode: "insensitive" } } },
              { supplier: { code: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.purchase.count({ where });
    const rows = await tx.purchase.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
      },
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map(mapSummary),
      totalItems,
    };
  }

  async findBranchIdById(id: string): Promise<string | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.purchase.findUnique({
      where: { id },
      select: { branchId: true },
    });
    return row?.branchId ?? null;
  }

  async findDetailById(id: string): Promise<PurchaseDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.purchase.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true, allowsDecimal: true } },
          },
          orderBy: [{ id: "asc" }],
        },
        goodsReceipts: {
          include: {
            branch: { select: { code: true, name: true } },
            supplier: { select: { code: true, name: true } },
            purchase: { select: { purchaseNumber: true } },
            items: {
              include: {
                product: { select: { sku: true, name: true } },
                unit: { select: { code: true } },
              },
              orderBy: [{ id: "asc" }],
            },
          },
          orderBy: [{ receivedAt: "desc" }, { createdAt: "desc" }],
        },
        supplierInvoices: {
          include: {
            branch: { select: { code: true, name: true } },
            supplier: { select: { code: true, name: true } },
            purchase: { select: { purchaseNumber: true } },
          },
          orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
        },
        payments: {
          orderBy: [{ paidAt: "desc" }],
        },
        returns: {
          include: {
            items: {
              include: {
                product: { select: { sku: true, name: true } },
                unit: { select: { code: true } },
              },
              orderBy: [{ id: "asc" }],
            },
          },
          orderBy: [{ returnedAt: "desc" }, { createdAt: "desc" }],
        },
      },
    });

    if (!row) {
      return null;
    }

    return {
      ...mapSummary(row),
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.product.sku,
        productName: item.product.name,
        unitId: item.unitId,
        unitCode: item.unit.code,
        unitAllowsDecimal: item.unit.allowsDecimal,
        orderedQuantity: item.orderedQuantity.toFixed(4),
        receivedQuantity: item.receivedQuantity.toFixed(4),
        returnedQuantity: item.returnedQuantity.toFixed(4),
        conversionFactor: item.conversionFactor.toFixed(6),
        baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
        unitCost: item.unitCost.toFixed(2),
        taxAmount: item.taxAmount.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
      })),
      goodsReceipts: row.goodsReceipts.map(mapGoodsReceipt),
      supplierInvoices: row.supplierInvoices.map(mapSupplierInvoice),
      payments: row.payments.map((payment) => ({
        id: payment.id,
        tenantId: payment.tenantId,
        purchaseId: payment.purchaseId,
        supplierId: payment.supplierId,
        supplierInvoiceId: payment.supplierInvoiceId,
        supplierPaymentId: payment.supplierPaymentId,
        paymentMethod: payment.paymentMethod,
        cashierSessionId: payment.cashierSessionId,
        amount: payment.amount.toFixed(2),
        paidAt: payment.paidAt,
        referenceNo: payment.referenceNo,
        notes: payment.notes,
        idempotencyKey: payment.idempotencyKey,
        createdById: payment.createdById,
        createdAt: payment.createdAt,
      })),
      returns: row.returns.map(mapPurchaseReturn),
    };
  }

  async resolveDraftReferences(input: {
    readonly branchId: string;
    readonly supplierId: string;
    readonly lines: ReadonlyArray<{ readonly productId: string; readonly unitId?: string }>;
  }): Promise<ResolvedPurchaseDraftContext> {
    const tx = this.unitOfWork.getActiveTransaction();

    const branch = await tx.branch.findUnique({ where: { id: input.branchId } });
    if (!branch || !branch.isActive) {
      throw new ValidationDomainError(
        `Branch "${input.branchId}" does not exist or is inactive.`,
        "INVALID_BRANCH",
      );
    }

    const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
    if (!supplier || !supplier.isActive || supplier.archivedAt !== null) {
      throw new ValidationDomainError(
        `Supplier "${input.supplierId}" does not exist or is archived.`,
        "INVALID_SUPPLIER",
      );
    }

    const resolvedLines: Array<{
      readonly productId: string;
      readonly unitId: string;
      readonly unitAllowsDecimal: boolean;
      readonly conversionFactor: string;
    }> = [];

    const uniqueProductIds = [...new Set(input.lines.map((line) => line.productId))];
    const products =
      uniqueProductIds.length > 0
        ? await tx.product.findMany({
            where: { id: { in: uniqueProductIds } },
            include: {
              baseUnit: { select: { id: true, allowsDecimal: true } },
              unitConversions: {
                include: { unit: { select: { allowsDecimal: true } } },
              },
            },
          })
        : [];
    const productById = new Map(products.map((product) => [product.id, product]));

    for (const line of input.lines) {
      const product = productById.get(line.productId);

      if (!product || !product.isActive || product.archivedAt !== null) {
        throw new ValidationDomainError(
          `Product "${line.productId}" does not exist or is archived.`,
          "INVALID_PRODUCT",
        );
      }

      if (!line.unitId || line.unitId === product.baseUnitId) {
        resolvedLines.push({
          productId: product.id,
          unitId: product.baseUnitId,
          unitAllowsDecimal: product.baseUnit.allowsDecimal,
          conversionFactor: "1.000000",
        });
        continue;
      }

      const conversion = product.unitConversions.find((c) => c.unitId === line.unitId);
      if (!conversion) {
        throw new ValidationDomainError(
          `Unit "${line.unitId}" is not configured for product "${product.sku}".`,
          "INVALID_PRODUCT_UNIT",
        );
      }

      resolvedLines.push({
        productId: product.id,
        unitId: conversion.unitId,
        unitAllowsDecimal: conversion.unit.allowsDecimal,
        conversionFactor: conversion.factorToBase.toFixed(6),
      });
    }

    return {
      supplierPaymentTermsDays: supplier.paymentTermsDays,
      lines: resolvedLines,
    };
  }

  async createDraft(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly purchaseNumber: string;
    readonly purchasedAt: Date;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountAmount: string;
    readonly taxTotal: string;
    readonly totalAmount: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly approvedById: string | null;
    readonly approvedAt: Date | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly orderedQuantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly unitCost: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.purchase.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        supplierId: input.supplierId,
        purchaseNumber: input.purchaseNumber,
        status: "DRAFT",
        purchasedAt: input.purchasedAt,
        dueAt: input.dueAt,
        subtotal: input.subtotal,
        discountAmount: input.discountAmount,
        taxTotal: input.taxTotal,
        totalAmount: input.totalAmount,
        paidAmount: "0.00",
        outstandingAmount: input.outstandingAmount,
        notes: input.notes,
        approvedById: input.approvedById,
        approvedAt: input.approvedAt,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.purchaseItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          purchaseId: input.id,
          productId: item.productId,
          unitId: item.unitId,
          orderedQuantity: item.orderedQuantity,
          receivedQuantity: "0.0",
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          unitCost: item.unitCost,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    const detail = await this.findDetailById(input.id);
    if (!detail) {
      throw new Error("Created purchase order could not be reloaded.");
    }
    return detail;
  }

  async lockPurchaseForMutation(
    tenantId: string,
    purchaseId: string,
  ): Promise<
    | (LockedPurchaseState & {
        readonly branchId: string;
        readonly supplierId: string;
        readonly createdById: string;
        readonly taxTotal: string;
      })
    | null
  > {
    const tx = this.unitOfWork.getActiveTransaction();

    // Deterministic lock order: purchases -> purchase_items (before inventory -> products -> number_sequences)
    const purchaseRows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        supplier_id: string;
        created_by_id: string;
        status: LockedPurchaseState["status"];
        approved_at: Date | null;
        subtotal: Prisma.Decimal;
        discount_amount: Prisma.Decimal;
        tax_total: Prisma.Decimal;
        total_amount: Prisma.Decimal;
        paid_amount: Prisma.Decimal;
        returned_amount: Prisma.Decimal;
        credited_amount: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        branch_id,
        supplier_id,
        created_by_id,
        status,
        approved_at,
        subtotal,
        discount_amount,
        tax_total,
        total_amount,
        paid_amount,
        returned_amount,
        credited_amount,
        outstanding_amount
      FROM business.purchases
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${purchaseId}::uuid
      FOR UPDATE
    `;

    const purchaseRow = purchaseRows[0];
    if (!purchaseRow) {
      return null;
    }

    const itemRows = await tx.$queryRaw<
      Array<{
        id: string;
        product_id: string;
        unit_id: string;
        allows_decimal: boolean;
        ordered_quantity: Prisma.Decimal;
        received_quantity: Prisma.Decimal;
        returned_quantity: Prisma.Decimal;
        conversion_factor: Prisma.Decimal;
        base_quantity: Prisma.Decimal;
        unit_cost: Prisma.Decimal;
        tax_amount: Prisma.Decimal;
        line_total: Prisma.Decimal;
      }>
    >`
      SELECT
        pi.id,
        pi.product_id,
        pi.unit_id,
        u.allows_decimal,
        pi.ordered_quantity,
        pi.received_quantity,
        pi.returned_quantity,
        pi.conversion_factor,
        pi.base_quantity,
        pi.unit_cost,
        pi.tax_amount,
        pi.line_total
      FROM business.purchase_items AS pi
      JOIN business.units AS u
        ON u.tenant_id = pi.tenant_id
       AND u.id = pi.unit_id
      WHERE pi.tenant_id = ${tenantId}::uuid
        AND pi.purchase_id = ${purchaseId}::uuid
      ORDER BY pi.id ASC
      FOR UPDATE OF pi
    `;

    return {
      id: purchaseRow.id,
      branchId: purchaseRow.branch_id,
      supplierId: purchaseRow.supplier_id,
      createdById: purchaseRow.created_by_id,
      status: purchaseRow.status,
      approvedAt: purchaseRow.approved_at,
      subtotal: new Prisma.Decimal(purchaseRow.subtotal).toFixed(2),
      discountAmount: new Prisma.Decimal(purchaseRow.discount_amount).toFixed(2),
      taxTotal: new Prisma.Decimal(purchaseRow.tax_total).toFixed(2),
      totalAmount: new Prisma.Decimal(purchaseRow.total_amount).toFixed(2),
      paidAmount: new Prisma.Decimal(purchaseRow.paid_amount).toFixed(2),
      returnedAmount: new Prisma.Decimal(purchaseRow.returned_amount).toFixed(2),
      creditedAmount: new Prisma.Decimal(purchaseRow.credited_amount).toFixed(2),
      outstandingAmount: new Prisma.Decimal(purchaseRow.outstanding_amount).toFixed(2),
      items: itemRows.map((item) => ({
        id: item.id,
        productId: item.product_id,
        unitId: item.unit_id,
        unitAllowsDecimal: item.allows_decimal,
        orderedQuantity: new Prisma.Decimal(item.ordered_quantity).toFixed(4),
        receivedQuantity: new Prisma.Decimal(item.received_quantity).toFixed(4),
        returnedQuantity: new Prisma.Decimal(item.returned_quantity).toFixed(4),
        conversionFactor: new Prisma.Decimal(item.conversion_factor).toFixed(6),
        baseQuantity: formatBaseQuantity(new Prisma.Decimal(item.base_quantity).toString()),
        unitCost: new Prisma.Decimal(item.unit_cost).toFixed(2),
        taxAmount: new Prisma.Decimal(item.tax_amount).toFixed(2),
        lineTotal: new Prisma.Decimal(item.line_total).toFixed(2),
      })),
    };
  }

  async applyReceiveUpdate(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly goodsReceiptId: string;
    readonly receiptNumber: string;
    readonly nextStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
    readonly receivedAt: Date;
    readonly receivedById: string;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly itemUpdates: ReadonlyArray<{
      readonly goodsReceiptItemId: string;
      readonly purchaseItemId: string;
      readonly productId: string;
      readonly unitId: string;
      readonly receivedQuantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly nextReceivedQuantity: string;
      readonly unitCost: string;
      readonly baseUnitCost: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.goodsReceipt.create({
      data: {
        id: input.goodsReceiptId,
        tenantId: input.tenantId,
        branchId: input.branchId,
        purchaseId: input.purchaseId,
        supplierId: input.supplierId,
        receiptNumber: input.receiptNumber,
        receivedAt: input.receivedAt,
        receivedById: input.receivedById,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
      },
    });

    if (input.itemUpdates.length > 0) {
      await tx.goodsReceiptItem.createMany({
        data: input.itemUpdates.map((update) => ({
          id: update.goodsReceiptItemId,
          tenantId: input.tenantId,
          goodsReceiptId: input.goodsReceiptId,
          purchaseItemId: update.purchaseItemId,
          productId: update.productId,
          unitId: update.unitId,
          receivedQuantity: update.receivedQuantity,
          conversionFactor: update.conversionFactor,
          baseQuantity: update.baseQuantity,
          unitCost: update.unitCost,
          baseUnitCost: update.baseUnitCost,
          lineTotal: update.lineTotal,
        })),
      });
    }

    for (const update of input.itemUpdates) {
      await tx.purchaseItem.update({
        where: { id: update.purchaseItemId },
        data: { receivedQuantity: update.nextReceivedQuantity },
      });

      await tx.supplierProduct.updateMany({
        where: {
          tenantId: input.tenantId,
          supplierId: input.supplierId,
          productId: update.productId,
        },
        data: { lastPurchasePrice: update.baseUnitCost },
      });
    }

    await tx.purchase.update({
      where: { id: input.purchaseId },
      data: {
        status: input.nextStatus,
        receivedAt: input.receivedAt,
        receivedById: input.receivedById,
      },
    });

    const detail = await this.findDetailById(input.purchaseId);
    if (!detail) {
      throw new Error("Updated purchase order could not be reloaded.");
    }
    return detail;
  }

  async markCancelled(purchaseId: string): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { status: "CANCELLED" },
    });

    const detail = await this.findDetailById(purchaseId);
    if (!detail) {
      throw new Error("Cancelled purchase order could not be reloaded.");
    }
    return detail;
  }

  async markApproved(
    purchaseId: string,
    approvedById: string,
    approvedAt: Date,
  ): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.purchase.update({
      where: { id: purchaseId },
      data: { approvedById, approvedAt },
    });

    const detail = await this.findDetailById(purchaseId);
    if (!detail) {
      throw new Error("Approved purchase order could not be reloaded.");
    }
    return detail;
  }

  async findSupplierPaymentTermsDays(supplierId: string): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    const supplier = await tx.supplier.findUnique({
      where: { id: supplierId },
      select: { paymentTermsDays: true },
    });
    return supplier?.paymentTermsDays ?? 0;
  }

  async createPaymentAndUpdateBalance(input: {
    readonly paymentId: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly supplierInvoiceId: string | null;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPaidAmount: string;
    readonly nextOutstandingAmount: string;
    readonly supplierInvoiceUpdate?: {
      readonly id: string;
      readonly nextPaidAmount: string;
      readonly nextOutstandingAmount: string;
      readonly nextStatus: "PARTIALLY_PAID" | "PAID";
    } | null;
  }): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    try {
      await tx.purchasePayment.create({
        data: {
          id: input.paymentId,
          tenantId: input.tenantId,
          purchaseId: input.purchaseId,
          supplierId: input.supplierId,
          supplierInvoiceId: input.supplierInvoiceId,
          paymentMethod: input.paymentMethod,
          cashierSessionId: input.cashierSessionId,
          amount: input.amount,
          paidAt: input.paidAt,
          referenceNo: input.referenceNo,
          notes: input.notes,
          idempotencyKey: input.idempotencyKey,
          createdById: input.createdById,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "Duplicate purchase payment idempotency key.",
          "IDEMPOTENCY_CONFLICT",
        );
      }
      throw error;
    }

    if (input.supplierInvoiceUpdate) {
      await tx.supplierInvoice.update({
        where: { id: input.supplierInvoiceUpdate.id },
        data: {
          paidAmount: input.supplierInvoiceUpdate.nextPaidAmount,
          outstandingAmount: input.supplierInvoiceUpdate.nextOutstandingAmount,
          status: input.supplierInvoiceUpdate.nextStatus,
        },
      });
    }

    await tx.purchase.update({
      where: { id: input.purchaseId },
      data: {
        paidAmount: input.nextPaidAmount,
        outstandingAmount: input.nextOutstandingAmount,
      },
    });

    const detail = await this.findDetailById(input.purchaseId);
    if (!detail) {
      throw new Error("Paid purchase order could not be reloaded.");
    }
    return detail;
  }

  async listGoodsReceipts(filter: ListGoodsReceiptsFilter): Promise<{
    readonly items: readonly GoodsReceiptRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.GoodsReceiptWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...(filter.purchaseId ? { purchaseId: filter.purchaseId } : {}),
      ...(search
        ? {
            OR: [
              { receiptNumber: { contains: search, mode: "insensitive" } },
              { purchase: { purchaseNumber: { contains: search, mode: "insensitive" } } },
              { supplier: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.goodsReceipt.count({ where });
    const rows = await tx.goodsReceipt.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        purchase: { select: { purchaseNumber: true } },
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: [{ id: "asc" }],
        },
      },
      orderBy: [{ receivedAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { createdAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map(mapGoodsReceipt),
      totalItems,
    };
  }

  async findGoodsReceiptById(id: string): Promise<GoodsReceiptRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.goodsReceipt.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        purchase: { select: { purchaseNumber: true } },
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: [{ id: "asc" }],
        },
      },
    });
    return row ? mapGoodsReceipt(row) : null;
  }

  async listSupplierInvoices(filter: ListSupplierInvoicesFilter): Promise<{
    readonly items: readonly SupplierInvoiceRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.SupplierInvoiceWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...(filter.purchaseId ? { purchaseId: filter.purchaseId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: "insensitive" } },
              { supplierReferenceNo: { contains: search, mode: "insensitive" } },
              { purchase: { purchaseNumber: { contains: search, mode: "insensitive" } } },
              { supplier: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.supplierInvoice.count({ where });
    const rows = await tx.supplierInvoice.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        purchase: { select: { purchaseNumber: true } },
      },
      orderBy: [
        { invoiceDate: filter.sortOrder === "asc" ? "asc" : "desc" },
        { createdAt: "desc" },
      ],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map(mapSupplierInvoice),
      totalItems,
    };
  }

  async findSupplierInvoiceById(id: string): Promise<SupplierInvoiceRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplierInvoice.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        purchase: { select: { purchaseNumber: true } },
      },
    });
    return row ? mapSupplierInvoice(row) : null;
  }

  async lockSupplierInvoiceForMutation(
    tenantId: string,
    supplierInvoiceId: string,
  ): Promise<
    | (LockedSupplierInvoiceState & {
        readonly branchId: string;
        readonly purchaseId: string;
        readonly supplierId: string;
      })
    | null
  > {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        purchase_id: string;
        supplier_id: string;
        status: LockedSupplierInvoiceState["status"];
        total_amount: Prisma.Decimal;
        paid_amount: Prisma.Decimal;
        credited_amount: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        branch_id,
        purchase_id,
        supplier_id,
        status,
        total_amount,
        paid_amount,
        credited_amount,
        outstanding_amount
      FROM business.supplier_invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${supplierInvoiceId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      branchId: row.branch_id,
      purchaseId: row.purchase_id,
      supplierId: row.supplier_id,
      status: row.status,
      totalAmount: new Prisma.Decimal(row.total_amount).toFixed(2),
      paidAmount: new Prisma.Decimal(row.paid_amount).toFixed(2),
      creditedAmount: new Prisma.Decimal(row.credited_amount).toFixed(2),
      outstandingAmount: new Prisma.Decimal(row.outstanding_amount).toFixed(2),
    };
  }

  async sumNonVoidedInvoicesForPurchase(purchaseId: string): Promise<string> {
    const tx = this.unitOfWork.getActiveTransaction();
    const agg = await tx.supplierInvoice.aggregate({
      where: {
        purchaseId,
        status: { not: "VOIDED" },
      },
      _sum: { totalAmount: true },
    });
    return (agg._sum.totalAmount ?? new Prisma.Decimal(0)).toFixed(2);
  }

  async goodsReceiptBelongsToPurchase(
    goodsReceiptId: string,
    purchaseId: string,
  ): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.goodsReceipt.findUnique({
      where: { id: goodsReceiptId },
      select: { purchaseId: true },
    });
    return row !== null && row.purchaseId === purchaseId;
  }

  async findGoodsReceiptMatchData(
    goodsReceiptId: string,
    purchaseId: string,
  ): Promise<{
    readonly items: ReadonlyArray<{
      readonly purchaseItemId: string;
      readonly receivedQuantity: string;
      readonly unitCost: string;
    }>;
    readonly existingInvoicedTotal: string;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const grn = await tx.goodsReceipt.findUnique({
      where: { id: goodsReceiptId },
      select: {
        purchaseId: true,
        items: {
          select: {
            purchaseItemId: true,
            receivedQuantity: true,
            unitCost: true,
          },
        },
      },
    });
    if (!grn || grn.purchaseId !== purchaseId) {
      return null;
    }
    const agg = await tx.supplierInvoice.aggregate({
      where: {
        goodsReceiptId,
        status: { not: "VOIDED" },
      },
      _sum: { totalAmount: true },
    });
    return {
      items: grn.items.map((item) => ({
        purchaseItemId: item.purchaseItemId,
        receivedQuantity: new Prisma.Decimal(item.receivedQuantity).toFixed(4),
        unitCost: new Prisma.Decimal(item.unitCost).toFixed(2),
      })),
      existingInvoicedTotal: (agg._sum.totalAmount ?? new Prisma.Decimal(0)).toFixed(2),
    };
  }

  async createSupplierInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly purchaseId: string;
    readonly goodsReceiptId: string | null;
    readonly invoiceNumber: string;
    readonly supplierReferenceNo: string | null;
    readonly invoiceDate: Date;
    readonly creditTermDays: number | null;
    readonly dueDate: Date | null;
    readonly subtotal: string;
    readonly discountAmount: string;
    readonly taxTotal: string;
    readonly totalAmount: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
  }): Promise<SupplierInvoiceRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.supplierInvoice.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        supplierId: input.supplierId,
        purchaseId: input.purchaseId,
        goodsReceiptId: input.goodsReceiptId,
        invoiceNumber: input.invoiceNumber,
        supplierReferenceNo: input.supplierReferenceNo,
        status: "OPEN",
        invoiceDate: input.invoiceDate,
        creditTermDays: input.creditTermDays,
        dueDate: input.dueDate,
        subtotal: input.subtotal,
        discountAmount: input.discountAmount,
        taxTotal: input.taxTotal,
        totalAmount: input.totalAmount,
        paidAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: input.outstandingAmount,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });

    const created = await this.findSupplierInvoiceById(input.id);
    if (!created) {
      throw new Error("Created supplier invoice could not be reloaded.");
    }
    return created;
  }

  async voidSupplierInvoice(id: string): Promise<SupplierInvoiceRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.supplierInvoice.update({
      where: { id },
      data: {
        status: "VOIDED",
        outstandingAmount: "0.00",
      },
    });
    const updated = await this.findSupplierInvoiceById(id);
    if (!updated) {
      throw new Error("Voided supplier invoice could not be reloaded.");
    }
    return updated;
  }

  async createPurchaseReturnAndUpdateBalances(input: {
    readonly returnId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly supplierInvoiceId: string | null;
    readonly returnNumber: string;
    readonly reason: string;
    readonly returnedAt: Date;
    readonly totalReturnAmount: string;
    readonly apCreditApplied: string;
    readonly refundDueAmount: string;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPurchaseReturnedAmount: string;
    readonly nextPurchaseCreditedAmount: string;
    readonly nextPurchaseOutstandingAmount: string;
    readonly invoiceCreditUpdate: {
      readonly supplierInvoiceId: string;
      readonly nextCreditedAmount: string;
      readonly nextOutstandingAmount: string;
      readonly nextStatus: "OPEN" | "PARTIALLY_PAID" | "PAID";
    } | null;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly purchaseItemId: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly nextReturnedQuantity: string;
      readonly unitCost: string;
      readonly baseUnitCost: string;
      readonly taxRefundAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseReturnRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.purchaseReturn.create({
      data: {
        id: input.returnId,
        tenantId: input.tenantId,
        branchId: input.branchId,
        purchaseId: input.purchaseId,
        supplierId: input.supplierId,
        supplierInvoiceId: input.supplierInvoiceId,
        returnNumber: input.returnNumber,
        reason: input.reason,
        returnedAt: input.returnedAt,
        totalReturnAmount: input.totalReturnAmount,
        apCreditApplied: input.apCreditApplied,
        refundDueAmount: input.refundDueAmount,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.purchaseReturnItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          purchaseReturnId: input.returnId,
          purchaseItemId: item.purchaseItemId,
          productId: item.productId,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          unitCost: item.unitCost,
          baseUnitCost: item.baseUnitCost,
          taxRefundAmount: item.taxRefundAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    for (const item of input.items) {
      await tx.purchaseItem.update({
        where: { id: item.purchaseItemId },
        data: { returnedQuantity: item.nextReturnedQuantity },
      });
    }

    if (input.invoiceCreditUpdate) {
      await tx.supplierInvoice.update({
        where: { id: input.invoiceCreditUpdate.supplierInvoiceId },
        data: {
          creditedAmount: input.invoiceCreditUpdate.nextCreditedAmount,
          outstandingAmount: input.invoiceCreditUpdate.nextOutstandingAmount,
          status: input.invoiceCreditUpdate.nextStatus,
        },
      });
    }

    await tx.purchase.update({
      where: { id: input.purchaseId },
      data: {
        returnedAmount: input.nextPurchaseReturnedAmount,
        creditedAmount: input.nextPurchaseCreditedAmount,
        outstandingAmount: input.nextPurchaseOutstandingAmount,
      },
    });

    const created = await tx.purchaseReturn.findUnique({
      where: { id: input.returnId },
      include: {
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: [{ id: "asc" }],
        },
      },
    });
    if (!created) {
      throw new Error("Created purchase return could not be reloaded.");
    }
    return mapPurchaseReturn(created);
  }

  async listPurchaseReturns(purchaseId: string): Promise<readonly PurchaseReturnRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.purchaseReturn.findMany({
      where: { purchaseId },
      include: {
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: [{ id: "asc" }],
        },
      },
      orderBy: [{ returnedAt: "desc" }, { createdAt: "desc" }],
    });
    return rows.map(mapPurchaseReturn);
  }

  private mapSupplierPayment(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string };
    supplierId: string;
    supplier: { code: string; name: string };
    paymentNumber: string;
    paymentMethod: SupplierPaymentMethodValue;
    cashierSessionId: string | null;
    totalAmount: Prisma.Decimal;
    paidAt: Date;
    referenceNo: string | null;
    notes: string | null;
    createdById: string;
    createdAt: Date;
    allocations: Array<{
      id: string;
      purchaseId: string;
      purchase: { purchaseNumber: string };
      supplierInvoiceId: string | null;
      supplierInvoice: { invoiceNumber: string; supplierReferenceNo: string | null } | null;
      amount: Prisma.Decimal;
    }>;
  }): SupplierPaymentRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      supplierId: row.supplierId,
      supplierCode: row.supplier.code,
      supplierName: row.supplier.name,
      paymentNumber: row.paymentNumber,
      paymentMethod: row.paymentMethod,
      cashierSessionId: row.cashierSessionId,
      totalAmount: row.totalAmount.toFixed(2),
      paidAt: row.paidAt,
      referenceNo: row.referenceNo,
      notes: row.notes,
      createdById: row.createdById,
      createdAt: row.createdAt,
      allocations: row.allocations.map((alloc) => ({
        id: alloc.id,
        purchaseId: alloc.purchaseId,
        purchaseNumber: alloc.purchase.purchaseNumber,
        supplierInvoiceId: alloc.supplierInvoiceId,
        supplierInvoiceNumber: alloc.supplierInvoice?.invoiceNumber ?? null,
        supplierReferenceNo: alloc.supplierInvoice?.supplierReferenceNo ?? null,
        amount: alloc.amount.toFixed(2),
      })),
    };
  }

  async listSupplierPayments(filter: ListSupplierPaymentsFilter): Promise<{
    readonly items: readonly SupplierPaymentRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.SupplierPaymentWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
      ...(filter.paymentMethod ? { paymentMethod: filter.paymentMethod } : {}),
      ...(search
        ? {
            OR: [
              { paymentNumber: { contains: search, mode: "insensitive" } },
              { referenceNo: { contains: search, mode: "insensitive" } },
              { supplier: { name: { contains: search, mode: "insensitive" } } },
              { supplier: { code: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.supplierPayment.count({ where });
    const rows = await tx.supplierPayment.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        allocations: {
          include: {
            purchase: { select: { purchaseNumber: true } },
            supplierInvoice: { select: { invoiceNumber: true, supplierReferenceNo: true } },
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ paidAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapSupplierPayment(row)),
      totalItems,
    };
  }

  async findSupplierPaymentById(id: string): Promise<SupplierPaymentRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplierPayment.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        supplier: { select: { code: true, name: true } },
        allocations: {
          include: {
            purchase: { select: { purchaseNumber: true } },
            supplierInvoice: { select: { invoiceNumber: true, supplierReferenceNo: true } },
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
    return row ? this.mapSupplierPayment(row) : null;
  }

  async assertActiveBranchExists(branchId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch || !branch.isActive || branch.archivedAt !== null) {
      throw new ValidationDomainError(
        `Branch "${branchId}" does not exist or is inactive.`,
        "INVALID_BRANCH",
      );
    }
  }

  async findSupplierInvoiceBranchesByIds(invoiceIds: readonly string[]): Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly branchId: string;
      readonly purchaseId: string;
    }>
  > {
    if (invoiceIds.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const uniqueIds = [...new Set(invoiceIds)];
    return tx.supplierInvoice.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, branchId: true, purchaseId: true },
    });
  }

  async lockSupplierForPayment(
    tenantId: string,
    supplierId: string,
  ): Promise<{
    readonly id: string;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{ id: string; is_active: boolean; archived_at: Date | null }>
    >`
      SELECT id, is_active, archived_at
      FROM business.suppliers
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${supplierId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
    }
    if (!row.is_active || row.archived_at !== null) {
      throw new ValidationDomainError(
        `Supplier "${supplierId}" is inactive or archived.`,
        "INACTIVE_SUPPLIER",
      );
    }
    return {
      id: row.id,
      isActive: row.is_active,
      archivedAt: row.archived_at,
    };
  }

  async lockSupplierInvoicesByIds(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, LockedSupplierInvoiceForPayment>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const sortedIds = [...new Set(invoiceIds)].sort((a, b) => a.localeCompare(b));
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        branch_id: string;
        supplier_id: string;
        purchase_id: string;
        purchase_number: string;
        invoice_number: string;
        supplier_reference_no: string | null;
        status: LockedSupplierInvoiceForPayment["status"];
        invoice_date: Date;
        due_date: Date | null;
        total_amount: Prisma.Decimal;
        paid_amount: Prisma.Decimal;
        credited_amount: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        si.id,
        si.tenant_id,
        si.branch_id,
        si.supplier_id,
        si.purchase_id,
        p.purchase_number,
        si.invoice_number,
        si.supplier_reference_no,
        si.status,
        si.invoice_date,
        si.due_date,
        si.total_amount,
        si.paid_amount,
        si.credited_amount,
        si.outstanding_amount
      FROM business.supplier_invoices AS si
      JOIN business.purchases AS p
        ON p.tenant_id = si.tenant_id
       AND p.id = si.purchase_id
      WHERE si.tenant_id = ${tenantId}::uuid
        AND si.id IN (${Prisma.join(sortedIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY si.id ASC
      FOR UPDATE OF si
    `;

    const result = new Map<string, LockedSupplierInvoiceForPayment>();
    for (const row of rows) {
      result.set(row.id, {
        id: row.id,
        tenantId: row.tenant_id,
        branchId: row.branch_id,
        supplierId: row.supplier_id,
        purchaseId: row.purchase_id,
        purchaseNumber: row.purchase_number,
        invoiceNumber: row.invoice_number,
        supplierReferenceNo: row.supplier_reference_no,
        status: row.status,
        invoiceDate: row.invoice_date,
        dueDate: row.due_date,
        totalAmount: new Prisma.Decimal(row.total_amount).toFixed(2),
        paidAmount: new Prisma.Decimal(row.paid_amount).toFixed(2),
        creditedAmount: new Prisma.Decimal(row.credited_amount).toFixed(2),
        outstandingAmount: new Prisma.Decimal(row.outstanding_amount).toFixed(2),
      });
    }
    return result;
  }

  async findOpenSupplierInvoiceRefsForAutoAllocation(
    tenantId: string,
    supplierId: string,
    allowedBranchIds?: readonly string[],
  ): Promise<ReadonlyArray<{ readonly id: string; readonly purchaseId: string }>> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.supplierInvoice.findMany({
      where: {
        tenantId,
        supplierId,
        status: { in: ["OPEN", "PARTIALLY_PAID"] },
        outstandingAmount: { gt: 0 },
        ...(allowedBranchIds && allowedBranchIds.length > 0
          ? { branchId: { in: [...allowedBranchIds] } }
          : {}),
      },
      select: { id: true, purchaseId: true },
      orderBy: [{ id: "asc" }],
    });
  }

  async lockPurchasesByIds(
    tenantId: string,
    purchaseIds: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      Pick<
        LockedPurchaseState,
        "id" | "status" | "totalAmount" | "paidAmount" | "creditedAmount" | "outstandingAmount"
      >
    >
  > {
    if (purchaseIds.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const sortedIds = [...new Set(purchaseIds)].sort((a, b) => a.localeCompare(b));
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: LockedPurchaseState["status"];
        total_amount: Prisma.Decimal;
        paid_amount: Prisma.Decimal;
        credited_amount: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        status,
        total_amount,
        paid_amount,
        credited_amount,
        outstanding_amount
      FROM business.purchases
      WHERE tenant_id = ${tenantId}::uuid
        AND id IN (${Prisma.join(sortedIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY id ASC
      FOR UPDATE
    `;

    const result = new Map<
      string,
      Pick<
        LockedPurchaseState,
        "id" | "status" | "totalAmount" | "paidAmount" | "creditedAmount" | "outstandingAmount"
      >
    >();
    for (const row of rows) {
      result.set(row.id, {
        id: row.id,
        status: row.status,
        totalAmount: new Prisma.Decimal(row.total_amount).toFixed(2),
        paidAmount: new Prisma.Decimal(row.paid_amount).toFixed(2),
        creditedAmount: new Prisma.Decimal(row.credited_amount).toFixed(2),
        outstandingAmount: new Prisma.Decimal(row.outstanding_amount).toFixed(2),
      });
    }
    return result;
  }

  async createSupplierPaymentWithAllocations(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly totalAmount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly invoiceUpdates: readonly PlannedSupplierInvoiceUpdate[];
    readonly purchaseUpdates: readonly PlannedPurchaseBalanceUpdate[];
  }): Promise<SupplierPaymentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const { v7: generateUuid } = await import("uuid");

    try {
      await tx.supplierPayment.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          branchId: input.branchId,
          supplierId: input.supplierId,
          paymentNumber: input.paymentNumber,
          paymentMethod: input.paymentMethod,
          cashierSessionId: input.cashierSessionId,
          totalAmount: input.totalAmount,
          paidAt: input.paidAt,
          referenceNo: input.referenceNo,
          notes: input.notes,
          idempotencyKey: input.idempotencyKey,
          createdById: input.createdById,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "Duplicate supplier payment idempotency key or payment number.",
          "IDEMPOTENCY_CONFLICT",
        );
      }
      throw error;
    }

    for (const invUpdate of input.invoiceUpdates) {
      await tx.purchasePayment.create({
        data: {
          id: generateUuid(),
          tenantId: input.tenantId,
          purchaseId: invUpdate.purchaseId,
          supplierId: input.supplierId,
          supplierInvoiceId: invUpdate.supplierInvoiceId,
          supplierPaymentId: input.id,
          paymentMethod: input.paymentMethod,
          cashierSessionId: input.cashierSessionId,
          amount: invUpdate.allocatedAmount,
          paidAt: input.paidAt,
          referenceNo: input.referenceNo,
          notes: input.notes,
          idempotencyKey: null,
          createdById: input.createdById,
        },
      });

      await tx.supplierInvoice.update({
        where: { id: invUpdate.supplierInvoiceId },
        data: {
          paidAmount: invUpdate.nextPaidAmount,
          outstandingAmount: invUpdate.nextOutstandingAmount,
          status: invUpdate.nextStatus,
        },
      });
    }

    for (const poUpdate of input.purchaseUpdates) {
      await tx.purchase.update({
        where: { id: poUpdate.purchaseId },
        data: {
          paidAmount: poUpdate.nextPaidAmount,
          outstandingAmount: poUpdate.nextOutstandingAmount,
        },
      });
    }

    const created = await this.findSupplierPaymentById(input.id);
    if (!created) {
      throw new Error("Created supplier payment could not be reloaded.");
    }
    return created;
  }

  async listReorderCandidates(
    filter: ListReorderCandidatesFilter,
  ): Promise<readonly ReorderCandidateInput[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const conditions: Prisma.Sql[] = [
      Prisma.sql`b.is_active = true`,
      Prisma.sql`p.is_active = true`,
      Prisma.sql`p.archived_at IS NULL`,
      Prisma.sql`p.reorder_level > 0`,
      Prisma.sql`(inv.quantity_on_hand - inv.reserved_quantity) <= p.reorder_level`,
    ];

    if (filter.branchId) {
      conditions.push(Prisma.sql`inv.branch_id = ${filter.branchId}::uuid`);
    } else if (filter.allowedBranchIds && filter.allowedBranchIds.length > 0) {
      conditions.push(
        Prisma.sql`inv.branch_id IN (${Prisma.join(
          filter.allowedBranchIds.map((id) => Prisma.sql`${id}::uuid`),
        )})`,
      );
    } else if (filter.allowedBranchIds && filter.allowedBranchIds.length === 0) {
      return [];
    }

    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];
    if (searchVariants.length > 0) {
      const variantClauses = searchVariants.map((variant) => {
        const pattern = toSqlLikeContainsPattern(variant);
        return Prisma.sql`(p.sku ILIKE ${pattern} ESCAPE '\\' OR p.name ILIKE ${pattern} ESCAPE '\\' OR COALESCE(p.name_secondary, '') ILIKE ${pattern} ESCAPE '\\' OR COALESCE(p.barcode, '') ILIKE ${pattern} ESCAPE '\\')`;
      });
      conditions.push(Prisma.sql`(${Prisma.join(variantClauses, " OR ")})`);
    }

    const whereSql = Prisma.join(conditions, " AND ");
    const lowStockRows = await tx.$queryRaw<
      Array<{
        branch_id: string;
        branch_code: string;
        branch_name: string;
        branch_name_secondary: string | null;
        product_id: string;
        sku: string;
        product_name: string;
        product_name_secondary: string | null;
        base_unit_id: string;
        base_unit_code: string;
        base_unit_allows_decimal: boolean;
        quantity_on_hand: Prisma.Decimal;
        reserved_quantity: Prisma.Decimal;
        reorder_level: Prisma.Decimal;
        average_cost: Prisma.Decimal;
      }>
    >`
      SELECT
        inv.branch_id,
        b.code AS branch_code,
        b.name AS branch_name,
        b.name_secondary AS branch_name_secondary,
        inv.product_id,
        p.sku,
        p.name AS product_name,
        p.name_secondary AS product_name_secondary,
        p.base_unit_id,
        u.code AS base_unit_code,
        u.allows_decimal AS base_unit_allows_decimal,
        inv.quantity_on_hand,
        inv.reserved_quantity,
        p.reorder_level,
        p.average_cost
      FROM business.inventory AS inv
      JOIN business.branches AS b
        ON b.tenant_id = inv.tenant_id
       AND b.id = inv.branch_id
      JOIN business.products AS p
        ON p.tenant_id = inv.tenant_id
       AND p.id = inv.product_id
      JOIN business.units AS u
        ON u.tenant_id = p.tenant_id
       AND u.id = p.base_unit_id
      WHERE ${whereSql}
      ORDER BY b.code ASC, (inv.quantity_on_hand - inv.reserved_quantity) ASC, p.sku ASC
      LIMIT 500
    `;

    if (lowStockRows.length === 0) {
      return [];
    }

    const productIds = Array.from(new Set(lowStockRows.map((row) => row.product_id)));
    const branchIds = Array.from(new Set(lowStockRows.map((row) => row.branch_id)));

    const [openPoRows, purchaseUnitRows, supplierProductRows] = await Promise.all([
      tx.$queryRaw<
        Array<{
          branch_id: string;
          product_id: string;
          open_base_qty: Prisma.Decimal;
        }>
      >`
        SELECT
          po.branch_id,
          pi.product_id,
          COALESCE(
            SUM(GREATEST(pi.ordered_quantity - pi.received_quantity, 0) * pi.conversion_factor),
            0
          ) AS open_base_qty
        FROM business.purchases AS po
        JOIN business.purchase_items AS pi
          ON pi.tenant_id = po.tenant_id
         AND pi.purchase_id = po.id
        WHERE po.status IN ('DRAFT', 'PARTIALLY_RECEIVED')
          AND po.branch_id IN (${Prisma.join(branchIds.map((id) => Prisma.sql`${id}::uuid`))})
          AND pi.product_id IN (${Prisma.join(productIds.map((id) => Prisma.sql`${id}::uuid`))})
        GROUP BY po.branch_id, pi.product_id
      `,
      tx.productUnitConversion.findMany({
        where: {
          productId: { in: productIds },
          isDefaultPurchaseUnit: true,
        },
        select: {
          productId: true,
          unitId: true,
          factorToBase: true,
          unit: { select: { code: true, allowsDecimal: true } },
        },
      }),
      tx.supplierProduct.findMany({
        where: {
          productId: { in: productIds },
          isActive: true,
          supplier: { isActive: true, archivedAt: null },
        },
        include: {
          supplier: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ isPreferred: "desc" }, { updatedAt: "desc" }],
      }),
    ]);

    const openPoByKey = new Map<string, string>();
    for (const row of openPoRows) {
      openPoByKey.set(
        `${row.branch_id}:${row.product_id}`,
        new Prisma.Decimal(row.open_base_qty).toFixed(4),
      );
    }

    const purchaseUnitByProductId = new Map(
      purchaseUnitRows.map((row) => [
        row.productId,
        {
          unitId: row.unitId,
          unitCode: row.unit.code,
          allowsDecimal: row.unit.allowsDecimal,
          factorToBase: new Prisma.Decimal(row.factorToBase).toFixed(6),
        },
      ]),
    );

    const preferredSupplierByProductId = new Map<
      string,
      NonNullable<ReorderCandidateInput["preferredSupplier"]>
    >();
    for (const link of supplierProductRows) {
      if (filter.supplierId && link.supplierId !== filter.supplierId) {
        continue;
      }
      if (!preferredSupplierByProductId.has(link.productId)) {
        preferredSupplierByProductId.set(link.productId, {
          supplierId: link.supplier.id,
          supplierCode: link.supplier.code,
          supplierName: link.supplier.name,
          supplierProductCode: link.supplierProductCode,
          lastPurchasePrice: link.lastPurchasePrice
            ? new Prisma.Decimal(link.lastPurchasePrice).toFixed(4)
            : null,
          leadTimeDays: link.leadTimeDays,
          isPreferred: link.isPreferred,
        });
      }
    }

    const candidates: ReorderCandidateInput[] = [];
    for (const row of lowStockRows) {
      const supplier = preferredSupplierByProductId.get(row.product_id) ?? null;
      if (filter.supplierId && !supplier) {
        continue;
      }
      const purchaseUnit = purchaseUnitByProductId.get(row.product_id);
      candidates.push({
        branchId: row.branch_id,
        branchCode: row.branch_code,
        branchName: row.branch_name,
        branchNameSecondary: row.branch_name_secondary,
        productId: row.product_id,
        sku: row.sku,
        productName: row.product_name,
        productNameSecondary: row.product_name_secondary,
        baseUnitId: row.base_unit_id,
        baseUnitCode: row.base_unit_code,
        baseUnitAllowsDecimal: row.base_unit_allows_decimal,
        purchaseUnitId: purchaseUnit?.unitId ?? null,
        purchaseUnitCode: purchaseUnit?.unitCode ?? null,
        purchaseUnitAllowsDecimal: purchaseUnit?.allowsDecimal ?? null,
        purchaseUnitConversionFactor: purchaseUnit?.factorToBase ?? null,
        quantityOnHand: new Prisma.Decimal(row.quantity_on_hand).toFixed(4),
        reservedQuantity: new Prisma.Decimal(row.reserved_quantity).toFixed(4),
        openOnOrderBaseQuantity: openPoByKey.get(`${row.branch_id}:${row.product_id}`) ?? "0.0000",
        reorderLevel: new Prisma.Decimal(row.reorder_level).toFixed(4),
        averageCost: new Prisma.Decimal(row.average_cost).toFixed(4),
        preferredSupplier: supplier,
      });
    }

    return candidates;
  }
}
