import { Injectable } from "@nestjs/common";
import { formatBaseQuantity } from "@retail-erp/shared-utils";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { DiscountTypeValue } from "../domain/sales-calculator.js";
import type {
  CompletedSaleByIdempotencyKeyRecord,
  CreateOfflineSyncConflictInput,
  ListOfflineSyncConflictsFilter,
  ListSalesFilter,
  LockedSaleForMutation,
  OfflineSyncConflictRecord,
  OfflineSyncConflictStatusValue,
  SaleChannelValue,
  SaleReconciliationStatusValue,
  SaleRecord,
  SaleRepositoryPort,
  SaleStatusValue,
} from "../domain/sale.repository.js";

const OFFLINE_SYNC_CONFLICT_INCLUDE = {
  branch: { select: { code: true, name: true } },
  sale: { select: { saleNumber: true } },
  invoice: { select: { invoiceNumber: true } },
  product: {
    select: {
      sku: true,
      name: true,
      baseUnit: { select: { code: true } },
    },
  },
} as const;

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

@Injectable()
export class PrismaSaleRepository implements SaleRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListSalesFilter): Promise<{
    readonly items: readonly SaleRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.SaleWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(search
        ? {
            OR: [
              { saleNumber: { contains: search, mode: "insensitive" } },
              { customer: { name: { contains: search, mode: "insensitive" } } },
              { customer: { code: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.sale.count({ where });
    const rows = await tx.sale.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        invoices: { select: { id: true, invoiceNumber: true }, take: 1 },
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: { id: "asc" },
        },
      },
      orderBy: [{ soldAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapSale(row)),
      totalItems,
    };
  }

  async findById(id: string): Promise<SaleRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.sale.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        invoices: { select: { id: true, invoiceNumber: true }, take: 1 },
        items: {
          include: {
            product: { select: { sku: true, name: true } },
            unit: { select: { code: true } },
          },
          orderBy: { id: "asc" },
        },
      },
    });
    return row ? this.mapSale(row) : null;
  }

  async findCompletedByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<CompletedSaleByIdempotencyKeyRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.sale.findFirst({
      where: {
        tenantId,
        idempotencyKey,
        status: "COMPLETED",
      },
      include: {
        invoices: { select: { id: true, invoiceNumber: true }, take: 1 },
        items: {
          select: {
            productId: true,
            unitId: true,
            quantity: true,
            actualUnitPrice: true,
            discountType: true,
            discountValue: true,
          },
          orderBy: { id: "asc" },
        },
        offlineSyncConflicts: {
          select: {
            productId: true,
            requestedBaseQty: true,
            availableBeforeBaseQty: true,
            balanceAfterBaseQty: true,
            shortfallBaseQty: true,
          },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!row) {
      return null;
    }

    const linkedInvoice = row.invoices[0] ?? null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      customerId: row.customerId,
      saleNumber: row.saleNumber,
      cashierId: row.cashierId,
      status: row.status,
      discountType: row.discountType,
      discountValue: row.discountValue ? row.discountValue.toFixed(2) : null,
      invoiceId: linkedInvoice?.id ?? null,
      invoiceNumber: linkedInvoice?.invoiceNumber ?? null,
      isLateOfflineSync: row.isLateOfflineSync,
      reconciliationStatus: row.reconciliationStatus,
      items: row.items.map((item) => ({
        productId: item.productId,
        unitId: item.unitId,
        quantity: item.quantity.toFixed(4),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
      })),
      oversoldItems: row.offlineSyncConflicts.map((c) => ({
        productId: c.productId,
        requestedBaseQty: formatBaseQuantity(c.requestedBaseQty.toString()),
        availableBeforeBaseQty: formatBaseQuantity(c.availableBeforeBaseQty.toString()),
        balanceAfterBaseQty: formatBaseQuantity(c.balanceAfterBaseQty.toString()),
        shortfallBaseQty: formatBaseQuantity(c.shortfallBaseQty.toString()),
      })),
    };
  }

  async findBranchIdById(saleId: string): Promise<string | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.sale.findUnique({
      where: { id: saleId },
      select: { branchId: true },
    });
    return row?.branchId ?? null;
  }

  async createSale(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly saleNumber: string;
    readonly channel: SaleChannelValue;
    readonly status: SaleStatusValue;
    readonly soldAt: Date;
    readonly cashierId: string;
    readonly cashierSessionId?: string | null;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
    readonly discountReason: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly offlineReceiptNumber?: string | null;
    readonly offlineSoldAt?: Date | null;
    readonly isLateOfflineSync?: boolean;
    readonly reconciliationStatus?: SaleReconciliationStatusValue;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType: DiscountTypeValue | null;
      readonly discountValue: string | null;
      readonly discountAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<SaleRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.sale.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        saleNumber: input.saleNumber,
        channel: input.channel,
        status: input.status,
        soldAt: input.soldAt,
        cashierId: input.cashierId,
        cashierSessionId: input.cashierSessionId ?? null,
        discountType: input.discountType,
        discountValue: input.discountValue,
        discountReason: input.discountReason,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        ...(input.offlineReceiptNumber !== undefined
          ? { offlineReceiptNumber: input.offlineReceiptNumber }
          : {}),
        ...(input.offlineSoldAt !== undefined ? { offlineSoldAt: input.offlineSoldAt } : {}),
        ...(input.isLateOfflineSync !== undefined
          ? { isLateOfflineSync: input.isLateOfflineSync }
          : {}),
        ...(input.reconciliationStatus !== undefined
          ? { reconciliationStatus: input.reconciliationStatus }
          : {}),
      },
    });

    if (input.items.length > 0) {
      await tx.saleItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          saleId: input.id,
          productId: item.productId,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          discountAmount: item.discountAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    const reloaded = await this.findById(input.id);
    if (!reloaded) {
      throw new Error("Created sale could not be reloaded.");
    }
    return reloaded;
  }

  async lockSaleForUpdate(tenantId: string, saleId: string): Promise<LockedSaleForMutation | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        customer_id: string;
        channel: SaleChannelValue;
        status: SaleStatusValue;
        discount_type: DiscountTypeValue | null;
        discount_value: Prisma.Decimal | null;
        discount_reason: string | null;
        notes: string | null;
      }>
    >`
      SELECT
        id,
        branch_id,
        customer_id,
        channel,
        status,
        discount_type,
        discount_value,
        discount_reason,
        notes
      FROM business.sales
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${saleId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }

    const items = await tx.saleItem.findMany({
      where: { saleId },
      orderBy: { id: "asc" },
    });

    return {
      id: row.id,
      branchId: row.branch_id,
      customerId: row.customer_id,
      channel: row.channel,
      status: row.status,
      discountType: row.discount_type,
      discountValue: row.discount_value ? new Prisma.Decimal(row.discount_value).toFixed(2) : null,
      discountReason: row.discount_reason,
      notes: row.notes,
      items: items.map((item) => ({
        productId: item.productId,
        unitId: item.unitId,
        quantity: item.quantity.toFixed(4),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
      })),
    };
  }

  async replaceAndOptionallyCompleteSale(input: {
    readonly tenantId: string;
    readonly saleId: string;
    readonly customerId: string;
    readonly channel?: SaleChannelValue;
    readonly status: SaleStatusValue;
    readonly soldAt?: Date;
    readonly cashierSessionId?: string | null;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
    readonly discountReason: string | null;
    readonly notes: string | null;
    readonly idempotencyKey?: string | null;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType: DiscountTypeValue | null;
      readonly discountValue: string | null;
      readonly discountAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<SaleRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.saleItem.deleteMany({ where: { saleId: input.saleId } });

    await tx.sale.update({
      where: { id: input.saleId },
      data: {
        customerId: input.customerId,
        ...(input.channel ? { channel: input.channel } : {}),
        status: input.status,
        ...(input.soldAt ? { soldAt: input.soldAt } : {}),
        ...(input.cashierSessionId !== undefined
          ? { cashierSessionId: input.cashierSessionId }
          : {}),
        discountType: input.discountType,
        discountValue: input.discountValue,
        discountReason: input.discountReason,
        notes: input.notes,
        ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
      },
    });

    if (input.items.length > 0) {
      await tx.saleItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          saleId: input.saleId,
          productId: item.productId,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          discountAmount: item.discountAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    const reloaded = await this.findById(input.saleId);
    if (!reloaded) {
      throw new Error("Updated sale could not be reloaded.");
    }
    return reloaded;
  }

  async markDraftSaleVoided(saleId: string): Promise<SaleRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.sale.update({
      where: { id: saleId },
      data: { status: "VOIDED" },
    });
    const reloaded = await this.findById(saleId);
    if (!reloaded) {
      throw new Error("Voided sale could not be reloaded.");
    }
    return reloaded;
  }

  async updateSaleReconciliationStatus(
    saleId: string,
    reconciliationStatus: SaleReconciliationStatusValue,
  ): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.sale.update({
      where: { id: saleId },
      data: { reconciliationStatus },
    });
  }

  async createOfflineSyncConflicts(
    inputs: readonly CreateOfflineSyncConflictInput[],
  ): Promise<void> {
    if (inputs.length === 0) {
      return;
    }
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.offlineSyncConflict.createMany({
      data: inputs.map((item) => ({
        id: item.id,
        tenantId: item.tenantId,
        branchId: item.branchId,
        saleId: item.saleId,
        invoiceId: item.invoiceId,
        productId: item.productId,
        offlineReceiptNumber: item.offlineReceiptNumber,
        conflictType: item.conflictType,
        status: "OPEN",
        requestedBaseQty: item.requestedBaseQty,
        availableBeforeBaseQty: item.availableBeforeBaseQty,
        balanceAfterBaseQty: item.balanceAfterBaseQty,
        shortfallBaseQty: item.shortfallBaseQty,
      })),
    });
  }

  async listOfflineSyncConflicts(filter: ListOfflineSyncConflictsFilter): Promise<{
    readonly items: readonly OfflineSyncConflictRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);

    const where: Prisma.OfflineSyncConflictWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.saleId ? { saleId: filter.saleId } : {}),
      ...(filter.productId ? { productId: filter.productId } : {}),
    };

    const totalItems = await tx.offlineSyncConflict.count({ where });
    const rows = await tx.offlineSyncConflict.findMany({
      where,
      include: OFFLINE_SYNC_CONFLICT_INCLUDE,
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapOfflineSyncConflict(row)),
      totalItems,
    };
  }

  async lockOfflineSyncConflictForUpdate(
    tenantId: string,
    conflictId: string,
  ): Promise<OfflineSyncConflictRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM business.offline_sync_conflicts
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${conflictId}::uuid
      FOR UPDATE
    `;
    if (locked.length === 0) {
      return null;
    }

    const row = await tx.offlineSyncConflict.findUnique({
      where: { id: conflictId },
      include: OFFLINE_SYNC_CONFLICT_INCLUDE,
    });
    return row ? this.mapOfflineSyncConflict(row) : null;
  }

  async resolveOfflineSyncConflict(input: {
    readonly id: string;
    readonly resolvedById: string;
    readonly resolvedAt: Date;
    readonly resolutionNote: string;
  }): Promise<OfflineSyncConflictRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.offlineSyncConflict.update({
      where: { id: input.id },
      data: {
        status: "RESOLVED",
        resolvedById: input.resolvedById,
        resolvedAt: input.resolvedAt,
        resolutionNote: input.resolutionNote,
      },
      include: OFFLINE_SYNC_CONFLICT_INCLUDE,
    });
    return this.mapOfflineSyncConflict(updated);
  }

  async countOpenOfflineSyncConflictsForSale(tenantId: string, saleId: string): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.offlineSyncConflict.count({
      where: {
        tenantId,
        saleId,
        status: "OPEN",
      },
    });
  }

  private mapOfflineSyncConflict(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string };
    saleId: string;
    sale: { saleNumber: string };
    invoiceId: string | null;
    invoice: { invoiceNumber: string | null } | null;
    productId: string;
    product: { sku: string; name: string; baseUnit: { code: string } };
    offlineReceiptNumber: string;
    conflictType: string;
    status: OfflineSyncConflictStatusValue;
    requestedBaseQty: Prisma.Decimal;
    availableBeforeBaseQty: Prisma.Decimal;
    balanceAfterBaseQty: Prisma.Decimal;
    shortfallBaseQty: Prisma.Decimal;
    resolvedAt: Date | null;
    resolvedById: string | null;
    resolutionNote: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): OfflineSyncConflictRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      saleId: row.saleId,
      saleNumber: row.sale.saleNumber,
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoice?.invoiceNumber ?? null,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      baseUnitCode: row.product.baseUnit.code,
      offlineReceiptNumber: row.offlineReceiptNumber,
      conflictType: row.conflictType,
      status: row.status,
      requestedBaseQty: formatBaseQuantity(row.requestedBaseQty.toString()),
      availableBeforeBaseQty: formatBaseQuantity(row.availableBeforeBaseQty.toString()),
      balanceAfterBaseQty: formatBaseQuantity(row.balanceAfterBaseQty.toString()),
      shortfallBaseQty: formatBaseQuantity(row.shortfallBaseQty.toString()),
      resolvedAt: row.resolvedAt,
      resolvedById: row.resolvedById,
      resolutionNote: row.resolutionNote,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapSale(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string };
    customerId: string;
    customer: { code: string; name: string };
    saleNumber: string;
    channel: SaleChannelValue;
    status: SaleStatusValue;
    soldAt: Date;
    cashierId: string;
    discountType: DiscountTypeValue | null;
    discountValue: Prisma.Decimal | null;
    discountReason: string | null;
    notes: string | null;
    offlineReceiptNumber: string | null;
    offlineSoldAt: Date | null;
    isLateOfflineSync: boolean;
    reconciliationStatus: SaleReconciliationStatusValue;
    invoices: Array<{ id: string; invoiceNumber: string | null }>;
    createdAt: Date;
    updatedAt: Date;
    items: Array<{
      id: string;
      productId: string;
      product: { sku: string; name: string };
      unitId: string;
      unit: { code: string };
      quantity: Prisma.Decimal;
      conversionFactor: Prisma.Decimal;
      catalogUnitPrice: Prisma.Decimal;
      actualUnitPrice: Prisma.Decimal;
      discountType: DiscountTypeValue | null;
      discountValue: Prisma.Decimal | null;
      discountAmount: Prisma.Decimal;
      lineTotal: Prisma.Decimal;
    }>;
  }): SaleRecord {
    const linkedInvoice = row.invoices[0] ?? null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      customerId: row.customerId,
      customerCode: row.customer.code,
      customerName: row.customer.name,
      saleNumber: row.saleNumber,
      channel: row.channel,
      status: row.status,
      soldAt: row.soldAt,
      cashierId: row.cashierId,
      discountType: row.discountType,
      discountValue: row.discountValue ? row.discountValue.toFixed(2) : null,
      discountReason: row.discountReason,
      notes: row.notes,
      invoiceId: linkedInvoice?.id ?? null,
      invoiceNumber: linkedInvoice?.invoiceNumber ?? null,
      offlineReceiptNumber: row.offlineReceiptNumber,
      offlineSoldAt: row.offlineSoldAt,
      isLateOfflineSync: row.isLateOfflineSync,
      reconciliationStatus: row.reconciliationStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.product.sku,
        productName: item.product.name,
        unitId: item.unitId,
        unitCode: item.unit.code,
        quantity: item.quantity.toFixed(4),
        conversionFactor: item.conversionFactor.toFixed(6),
        catalogUnitPrice: item.catalogUnitPrice.toFixed(2),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
        discountAmount: item.discountAmount.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
      })),
    };
  }
}
