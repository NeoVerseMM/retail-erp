import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { DiscountTypeValue } from "../domain/sales-calculator.js";
import type {
  ListSalesFilter,
  LockedSaleForMutation,
  SaleChannelValue,
  SaleRecord,
  SaleRepositoryPort,
  SaleStatusValue,
} from "../domain/sale.repository.js";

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
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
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
        lineTotal: item.lineTotal.toFixed(2),
      })),
    };
  }
}
