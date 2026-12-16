import { Injectable, Optional } from "@nestjs/common";
import { buildMyanmarSearchVariants, roundMoney } from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { SupplierStatementSourceData } from "../domain/supplier-statement.calculator.js";
import type {
  ListSuppliersFilter,
  SupplierProductRecord,
  SupplierRecord,
  SupplierRepositoryPort,
} from "../domain/supplier.repository.js";

function mapSupplierProduct(row: {
  id: string;
  tenantId: string;
  supplierId: string;
  supplier: { code: string; name: string };
  productId: string;
  product: {
    sku: string;
    name: string;
    nameSecondary: string | null;
    baseUnit: { code: string };
  };
  supplierProductCode: string | null;
  lastPurchasePrice: Prisma.Decimal | null;
  isPreferred: boolean;
  leadTimeDays: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SupplierProductRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    supplierId: row.supplierId,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    productId: row.productId,
    sku: row.product.sku,
    productName: row.product.name,
    productNameSecondary: row.product.nameSecondary,
    baseUnitCode: row.product.baseUnit.code,
    supplierProductCode: row.supplierProductCode,
    lastPurchasePrice: row.lastPurchasePrice?.toFixed(4) ?? null,
    isPreferred: row.isPreferred,
    leadTimeDays: row.leadTimeDays,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class PrismaSupplierRepository implements SupplierRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  async list(filter: ListSuppliersFilter): Promise<{
    readonly items: readonly SupplierRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];

    const where: Prisma.SupplierWhereInput = {
      ...(filter.includeArchived ? {} : { archivedAt: null, isActive: true }),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { code: { contains: variant, mode: "insensitive" } },
              { name: { contains: variant, mode: "insensitive" } },
              { nameSecondary: { contains: variant, mode: "insensitive" } },
              { phone: { contains: variant, mode: "insensitive" } },
              { email: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.supplier.count({ where });
    const rows = await tx.supplier.findMany({
      where,
      orderBy: [{ name: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const balanceMap = new Map<string, string>();
    if (rows.length > 0) {
      const grouped = await tx.purchase.groupBy({
        by: ["supplierId"],
        where: {
          supplierId: { in: rows.map((row) => row.id) },
          status: { not: "CANCELLED" },
          ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
        },
        _sum: { outstandingAmount: true },
      });

      for (const entry of grouped) {
        balanceMap.set(
          entry.supplierId,
          (entry._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
        );
      }
    }

    return {
      items: rows.map((row) => ({
        ...row,
        outstandingApBalance: balanceMap.get(row.id) ?? "0.00",
      })),
      totalItems,
    };
  }

  async findById(id: string, allowedBranchIds?: readonly string[]): Promise<SupplierRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplier.findUnique({ where: { id } });
    if (!row) {
      return null;
    }

    const aggregate = await tx.purchase.aggregate({
      where: {
        supplierId: row.id,
        status: { not: "CANCELLED" },
        ...(allowedBranchIds ? { branchId: { in: [...allowedBranchIds] } } : {}),
      },
      _sum: { outstandingAmount: true },
    });

    return {
      ...row,
      outstandingApBalance: (aggregate._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
    };
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly address: string | null;
    readonly paymentTermsDays: number;
  }): Promise<SupplierRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      const created = await tx.supplier.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          phone: input.phone,
          email: input.email,
          address: input.address,
          paymentTermsDays: input.paymentTermsDays,
        },
      });
      return {
        ...created,
        outstandingApBalance: "0.00",
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Supplier code "${input.code}" already exists.`,
          "SUPPLIER_CODE_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly paymentTermsDays?: number;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<SupplierRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.supplier.update({
        where: { id },
        data: patch,
      });
      const reloaded = await this.findById(id, allowedBranchIds);
      if (!reloaded) {
        throw new Error("Updated supplier could not be reloaded.");
      }
      return reloaded;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError("Supplier code already exists.", "SUPPLIER_CODE_CONFLICT");
      }
      throw error;
    }
  }

  async listSupplierProducts(supplierId: string): Promise<readonly SupplierProductRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.supplierProduct.findMany({
      where: { supplierId },
      include: {
        supplier: { select: { code: true, name: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            baseUnit: { select: { code: true } },
          },
        },
      },
      orderBy: [{ isPreferred: "desc" }, { product: { name: "asc" } }],
    });
    return rows.map(mapSupplierProduct);
  }

  async findSupplierProduct(
    supplierId: string,
    productId: string,
  ): Promise<SupplierProductRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplierProduct.findFirst({
      where: { supplierId, productId },
      include: {
        supplier: { select: { code: true, name: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            baseUnit: { select: { code: true } },
          },
        },
      },
    });
    return row ? mapSupplierProduct(row) : null;
  }

  async upsertSupplierProduct(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly supplierId: string;
    readonly productId: string;
    readonly supplierProductCode: string | null;
    readonly lastPurchasePrice: string | null;
    readonly isPreferred: boolean;
    readonly leadTimeDays: number | null;
    readonly isActive: boolean;
  }): Promise<SupplierProductRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { id: true, isActive: true, archivedAt: true },
    });
    if (!product || !product.isActive || product.archivedAt !== null) {
      throw new ValidationDomainError(
        `Product "${input.productId}" does not exist or is archived.`,
        "INVALID_PRODUCT",
      );
    }

    if (input.isPreferred) {
      await tx.supplierProduct.updateMany({
        where: {
          tenantId: input.tenantId,
          productId: input.productId,
          supplierId: { not: input.supplierId },
          isPreferred: true,
        },
        data: { isPreferred: false },
      });
    }

    await tx.supplierProduct.upsert({
      where: {
        tenantId_supplierId_productId: {
          tenantId: input.tenantId,
          supplierId: input.supplierId,
          productId: input.productId,
        },
      },
      update: {
        supplierProductCode: input.supplierProductCode,
        lastPurchasePrice: input.lastPurchasePrice,
        isPreferred: input.isPreferred,
        leadTimeDays: input.leadTimeDays,
        isActive: input.isActive,
      },
      create: {
        id: input.id,
        tenantId: input.tenantId,
        supplierId: input.supplierId,
        productId: input.productId,
        supplierProductCode: input.supplierProductCode,
        lastPurchasePrice: input.lastPurchasePrice,
        isPreferred: input.isPreferred,
        leadTimeDays: input.leadTimeDays,
        isActive: input.isActive,
      },
    });

    const saved = await this.findSupplierProduct(input.supplierId, input.productId);
    if (!saved) {
      throw new Error("Upserted supplier product link could not be reloaded.");
    }
    return saved;
  }

  async updateSupplierProduct(
    supplierId: string,
    productId: string,
    patch: {
      readonly supplierProductCode?: string | null;
      readonly lastPurchasePrice?: string | null;
      readonly isPreferred?: boolean;
      readonly leadTimeDays?: number | null;
      readonly isActive?: boolean;
    },
  ): Promise<SupplierProductRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await this.findSupplierProduct(supplierId, productId);
    if (!existing) {
      throw new Error("Supplier product link not found for update.");
    }

    if (patch.isPreferred === true) {
      await tx.supplierProduct.updateMany({
        where: {
          tenantId: existing.tenantId,
          productId,
          supplierId: { not: supplierId },
          isPreferred: true,
        },
        data: { isPreferred: false },
      });
    }

    await tx.supplierProduct.update({
      where: { id: existing.id },
      data: patch,
    });

    const updated = await this.findSupplierProduct(supplierId, productId);
    if (!updated) {
      throw new Error("Updated supplier product link could not be reloaded.");
    }
    return updated;
  }

  async deleteSupplierProduct(supplierId: string, productId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.supplierProduct.deleteMany({
      where: { supplierId, productId },
    });
  }

  async getStatementData(input: {
    readonly tenantId: string;
    readonly supplierId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly from?: Date | null;
    readonly to?: Date | null;
  }): Promise<SupplierStatementSourceData | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchScopeIds = input.branchId
      ? [input.branchId]
      : input.allowedBranchIds
        ? [...input.allowedBranchIds]
        : undefined;
    const branchWhere = branchScopeIds ? { in: branchScopeIds } : undefined;
    const buildBranchRawSql = (
      colSql: '"pu"."branch_id"' | '"sp"."branch_id"' | '"prt"."branch_id"',
    ): Prisma.Sql => {
      const col = Prisma.raw(colSql);
      if (branchScopeIds !== undefined) {
        if (branchScopeIds.length === 0) {
          return Prisma.sql`AND FALSE`;
        }
        return Prisma.sql`AND ${col} = ANY(${branchScopeIds}::uuid[])`;
      }
      return Prisma.empty;
    };

    const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
    if (!supplier) {
      return null;
    }

    let defaultCurrency = "MMK";
    let currencyScale = 2;
    if (this.tenantCalendar) {
      const calendar = await this.tenantCalendar.getTenantCalendar(input.tenantId);
      defaultCurrency = calendar.defaultCurrency;
      currencyScale = calendar.currencyScale;
    } else {
      const tenant = await this.unitOfWork.getPlatformClient().tenant.findUnique({
        where: { id: input.tenantId },
        select: { defaultCurrency: true, currencyScale: true },
      });
      defaultCurrency = tenant?.defaultCurrency ?? "MMK";
      currencyScale = tenant?.currencyScale ?? 2;
    }

    const apAgg = await tx.purchase.aggregate({
      where: {
        supplierId: supplier.id,
        status: { not: "CANCELLED" },
        ...(branchWhere ? { branchId: branchWhere } : {}),
      },
      _sum: { outstandingAmount: true },
    });

    let precomputedOpeningBalance: string | undefined;
    if (input.from) {
      const fromIso = input.from.toISOString();
      const poBranchSql = buildBranchRawSql('"pu"."branch_id"');
      const spBranchSql = buildBranchRawSql('"sp"."branch_id"');
      const ppPoBranchSql = buildBranchRawSql('"pu"."branch_id"');
      const prtBranchSql = buildBranchRawSql('"prt"."branch_id"');

      const openingRows = await tx.$queryRaw<Array<{ opening_balance: { toString(): string } }>>`
        SELECT (
          COALESCE((
            SELECT SUM("si"."total_amount")
            FROM "business"."supplier_invoices" "si"
            JOIN "business"."purchases" "pu"
              ON "pu"."tenant_id" = "si"."tenant_id"
             AND "pu"."id" = "si"."purchase_id"
            WHERE "si"."tenant_id" = ${input.tenantId}::uuid
              AND "pu"."supplier_id" = ${supplier.id}::uuid
              AND "pu"."status" <> 'CANCELLED'::"business"."PurchaseStatus"
              AND "si"."status" <> 'VOIDED'::"business"."SupplierInvoiceStatus"
              AND "si"."invoice_date" < ${fromIso}::timestamptz
              ${poBranchSql}
          ), 0)
          + COALESCE((
            SELECT SUM("pu"."total_amount")
            FROM "business"."purchases" "pu"
            WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
              AND "pu"."supplier_id" = ${supplier.id}::uuid
              AND "pu"."status" <> 'CANCELLED'::"business"."PurchaseStatus"
              AND "pu"."purchased_at" < ${fromIso}::timestamptz
              ${poBranchSql}
              AND NOT EXISTS (
                SELECT 1
                FROM "business"."supplier_invoices" "si2"
                WHERE "si2"."tenant_id" = "pu"."tenant_id"
                  AND "si2"."purchase_id" = "pu"."id"
                  AND "si2"."status" <> 'VOIDED'::"business"."SupplierInvoiceStatus"
              )
          ), 0)
          - COALESCE((
            SELECT SUM("prt"."ap_credit_applied")
            FROM "business"."purchase_returns" "prt"
            WHERE "prt"."tenant_id" = ${input.tenantId}::uuid
              AND "prt"."supplier_id" = ${supplier.id}::uuid
              AND "prt"."ap_credit_applied" > 0
              AND "prt"."returned_at" < ${fromIso}::timestamptz
              ${prtBranchSql}
          ), 0)
          - COALESCE((
            SELECT SUM("sp"."total_amount")
            FROM "business"."supplier_payments" "sp"
            WHERE "sp"."tenant_id" = ${input.tenantId}::uuid
              AND "sp"."supplier_id" = ${supplier.id}::uuid
              AND "sp"."paid_at" < ${fromIso}::timestamptz
              ${spBranchSql}
          ), 0)
          - COALESCE((
            SELECT SUM("pp"."amount")
            FROM "business"."purchase_payments" "pp"
            JOIN "business"."purchases" "pu"
              ON "pu"."tenant_id" = "pp"."tenant_id"
             AND "pu"."id" = "pp"."purchase_id"
            WHERE "pp"."tenant_id" = ${input.tenantId}::uuid
              AND "pp"."supplier_id" = ${supplier.id}::uuid
              AND "pp"."supplier_payment_id" IS NULL
              AND "pp"."paid_at" < ${fromIso}::timestamptz
              ${ppPoBranchSql}
          ), 0)
        ) AS "opening_balance"
      `;
      precomputedOpeningBalance = roundMoney(openingRows[0]?.opening_balance.toString() ?? "0", 2);
    }

    const dateFilter =
      input.from || input.to
        ? {
            ...(input.from ? { gte: input.from } : {}),
            ...(input.to ? { lte: input.to } : {}),
          }
        : undefined;

    const purchases = await tx.purchase.findMany({
      where: {
        supplierId: supplier.id,
        status: { not: "CANCELLED" },
        ...(branchWhere ? { branchId: branchWhere } : {}),
        ...(dateFilter
          ? {
              OR: [
                {
                  purchasedAt: dateFilter,
                  supplierInvoices: { none: { status: { not: "VOIDED" } } },
                },
                {
                  supplierInvoices: {
                    some: {
                      status: { not: "VOIDED" },
                      invoiceDate: dateFilter,
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        branch: { select: { name: true } },
        supplierInvoices: {
          ...(dateFilter
            ? {
                where: {
                  status: { not: "VOIDED" },
                  invoiceDate: dateFilter,
                },
              }
            : {}),
          include: { branch: { select: { name: true } } },
          orderBy: [{ invoiceDate: "asc" }, { id: "asc" }],
        },
      },
      orderBy: [{ purchasedAt: "asc" }, { id: "asc" }],
    });

    const supplierPayments = await tx.supplierPayment.findMany({
      where: {
        supplierId: supplier.id,
        ...(branchWhere ? { branchId: branchWhere } : {}),
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      include: { branch: { select: { name: true } } },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    });

    const standalonePayments = await tx.purchasePayment.findMany({
      where: {
        supplierId: supplier.id,
        supplierPaymentId: null,
        ...(branchWhere ? { purchase: { branchId: branchWhere } } : {}),
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      include: {
        purchase: {
          select: {
            purchaseNumber: true,
            branchId: true,
            branch: { select: { name: true } },
          },
        },
      },
      orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    });

    const purchaseReturns = await tx.purchaseReturn.findMany({
      where: {
        supplierId: supplier.id,
        ...(branchWhere ? { branchId: branchWhere } : {}),
        ...(dateFilter ? { returnedAt: dateFilter } : {}),
      },
      include: { branch: { select: { name: true } } },
      orderBy: [{ returnedAt: "asc" }, { id: "asc" }],
    });

    return {
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      paymentTermsDays: supplier.paymentTermsDays,
      currentApBalance: (apAgg._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      currency: defaultCurrency,
      currencyScale,
      ...(precomputedOpeningBalance !== undefined ? { precomputedOpeningBalance } : {}),
      purchases: purchases.map((po) => ({
        id: po.id,
        branchId: po.branchId,
        branchName: po.branch.name,
        purchaseNumber: po.purchaseNumber,
        purchasedAt: po.purchasedAt,
        dueAt: po.dueAt,
        totalAmount: po.totalAmount.toFixed(2),
        supplierInvoices: po.supplierInvoices.map((inv) => ({
          id: inv.id,
          branchId: inv.branchId,
          branchName: inv.branch.name,
          invoiceNumber: inv.invoiceNumber,
          supplierReferenceNo: inv.supplierReferenceNo,
          invoiceDate: inv.invoiceDate,
          dueDate: inv.dueDate,
          totalAmount: inv.totalAmount.toFixed(2),
          status: inv.status,
        })),
      })),
      supplierPayments: supplierPayments.map((sp) => ({
        id: sp.id,
        branchId: sp.branchId,
        branchName: sp.branch.name,
        paymentNumber: sp.paymentNumber,
        paymentMethod: sp.paymentMethod,
        totalAmount: sp.totalAmount.toFixed(2),
        paidAt: sp.paidAt,
        referenceNo: sp.referenceNo,
        notes: sp.notes,
      })),
      standalonePurchasePayments: standalonePayments.map((pp) => ({
        id: pp.id,
        branchId: pp.purchase.branchId,
        branchName: pp.purchase.branch.name,
        purchaseNumber: pp.purchase.purchaseNumber,
        paymentMethod: pp.paymentMethod,
        amount: pp.amount.toFixed(2),
        paidAt: pp.paidAt,
        referenceNo: pp.referenceNo,
        notes: pp.notes,
      })),
      purchaseReturns: purchaseReturns.map((ret) => ({
        id: ret.id,
        branchId: ret.branchId,
        branchName: ret.branch.name,
        returnNumber: ret.returnNumber,
        returnedAt: ret.returnedAt,
        apCreditApplied: ret.apCreditApplied.toFixed(2),
        reason: ret.reason,
      })),
    };
  }
}
