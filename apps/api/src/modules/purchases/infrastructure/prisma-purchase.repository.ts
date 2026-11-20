import { Injectable } from "@nestjs/common";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { LockedPurchaseState } from "../domain/purchase-calculator.js";
import type {
  ListPurchasesFilter,
  PurchaseDetailRecord,
  PurchaseRepositoryPort,
  PurchaseSummaryRecord,
  ResolvedPurchaseDraftContext,
  SupplierPaymentMethodValue,
} from "../domain/purchase.repository.js";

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
  outstandingAmount: Prisma.Decimal;
  notes: string | null;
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
    subtotal: row.subtotal.toFixed(4),
    discountAmount: row.discountAmount.toFixed(4),
    taxTotal: row.taxTotal.toFixed(4),
    totalAmount: row.totalAmount.toFixed(4),
    paidAmount: row.paidAmount.toFixed(4),
    outstandingAmount: row.outstandingAmount.toFixed(4),
    notes: row.notes,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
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
        payments: {
          orderBy: [{ paidAt: "desc" }],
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
        conversionFactor: item.conversionFactor.toFixed(4),
        baseQuantity: item.baseQuantity.toFixed(4),
        unitCost: item.unitCost.toFixed(4),
        taxAmount: item.taxAmount.toFixed(4),
        lineTotal: item.lineTotal.toFixed(4),
      })),
      payments: row.payments.map((payment) => ({
        id: payment.id,
        tenantId: payment.tenantId,
        purchaseId: payment.purchaseId,
        supplierId: payment.supplierId,
        paymentMethod: payment.paymentMethod,
        amount: payment.amount.toFixed(4),
        paidAt: payment.paidAt,
        referenceNo: payment.referenceNo,
        notes: payment.notes,
        idempotencyKey: payment.idempotencyKey,
        createdById: payment.createdById,
        createdAt: payment.createdAt,
      })),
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

    for (const line of input.lines) {
      const product = await tx.product.findUnique({
        where: { id: line.productId },
        include: {
          baseUnit: { select: { id: true, allowsDecimal: true } },
          unitConversions: {
            include: { unit: { select: { allowsDecimal: true } } },
          },
        },
      });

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
          conversionFactor: "1.0000",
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
        conversionFactor: conversion.factorToBase.toFixed(4),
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
        paidAmount: "0.0000",
        outstandingAmount: input.outstandingAmount,
        notes: input.notes,
        createdById: input.createdById,
      },
    });

    for (const item of input.items) {
      await tx.purchaseItem.create({
        data: {
          id: item.id,
          tenantId: input.tenantId,
          purchaseId: input.id,
          productId: item.productId,
          unitId: item.unitId,
          orderedQuantity: item.orderedQuantity,
          receivedQuantity: "0.0000",
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          unitCost: item.unitCost,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
        },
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
    (LockedPurchaseState & { readonly branchId: string; readonly supplierId: string }) | null
  > {
    const tx = this.unitOfWork.getActiveTransaction();

    // Deterministic lock order: purchases -> purchase_items (before inventory -> products -> number_sequences)
    const purchaseRows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        supplier_id: string;
        status: LockedPurchaseState["status"];
        subtotal: Prisma.Decimal;
        discount_amount: Prisma.Decimal;
        total_amount: Prisma.Decimal;
        paid_amount: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        branch_id,
        supplier_id,
        status,
        subtotal,
        discount_amount,
        total_amount,
        paid_amount,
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
        conversion_factor: Prisma.Decimal;
        base_quantity: Prisma.Decimal;
        unit_cost: Prisma.Decimal;
      }>
    >`
      SELECT
        pi.id,
        pi.product_id,
        pi.unit_id,
        u.allows_decimal,
        pi.ordered_quantity,
        pi.received_quantity,
        pi.conversion_factor,
        pi.base_quantity,
        pi.unit_cost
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
      status: purchaseRow.status,
      subtotal: new Prisma.Decimal(purchaseRow.subtotal).toFixed(4),
      discountAmount: new Prisma.Decimal(purchaseRow.discount_amount).toFixed(4),
      totalAmount: new Prisma.Decimal(purchaseRow.total_amount).toFixed(4),
      paidAmount: new Prisma.Decimal(purchaseRow.paid_amount).toFixed(4),
      outstandingAmount: new Prisma.Decimal(purchaseRow.outstanding_amount).toFixed(4),
      items: itemRows.map((item) => ({
        id: item.id,
        productId: item.product_id,
        unitId: item.unit_id,
        unitAllowsDecimal: item.allows_decimal,
        orderedQuantity: new Prisma.Decimal(item.ordered_quantity).toFixed(4),
        receivedQuantity: new Prisma.Decimal(item.received_quantity).toFixed(4),
        conversionFactor: new Prisma.Decimal(item.conversion_factor).toFixed(4),
        baseQuantity: new Prisma.Decimal(item.base_quantity).toFixed(4),
        unitCost: new Prisma.Decimal(item.unit_cost).toFixed(4),
      })),
    };
  }

  async applyReceiveUpdate(input: {
    readonly purchaseId: string;
    readonly nextStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
    readonly receivedAt: Date;
    readonly receivedById: string;
    readonly itemUpdates: ReadonlyArray<{
      readonly purchaseItemId: string;
      readonly nextReceivedQuantity: string;
    }>;
  }): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    for (const update of input.itemUpdates) {
      await tx.purchaseItem.update({
        where: { id: update.purchaseItemId },
        data: { receivedQuantity: update.nextReceivedQuantity },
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

  async createPaymentAndUpdateBalance(input: {
    readonly paymentId: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPaidAmount: string;
    readonly nextOutstandingAmount: string;
  }): Promise<PurchaseDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    try {
      await tx.purchasePayment.create({
        data: {
          id: input.paymentId,
          tenantId: input.tenantId,
          purchaseId: input.purchaseId,
          supplierId: input.supplierId,
          paymentMethod: input.paymentMethod,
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
}
