import { Injectable } from "@nestjs/common";
import {
  buildMyanmarSearchVariants,
  compareDecimal,
  formatBaseQuantity,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { toSqlLikeContainsPattern } from "../../../common/infrastructure/database/sql-like.util.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  InventoryBalanceRecord,
  InventoryMovementRecord,
  InventoryRepositoryPort,
  InventoryUnitResolution,
  ListInventoryFilter,
  ListMovementsFilter,
  ListStockAdjustmentsFilter,
  LockedInventoryProductState,
  StockAdjustmentRecord,
  StockAdjustmentStatusValue,
} from "../domain/inventory.repository.js";

const STOCK_ADJUSTMENT_INCLUDE = {
  branch: { select: { code: true, name: true, nameSecondary: true } },
  product: { select: { sku: true, name: true, nameSecondary: true } },
  unit: { select: { code: true } },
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
export class PrismaInventoryRepository implements InventoryRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listBalances(filter: ListInventoryFilter): Promise<{
    readonly items: readonly InventoryBalanceRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];
    const isDeltaQuery = filter.updatedSince !== undefined;

    if (filter.lowStockOnly) {
      const conditions: Prisma.Sql[] = [
        Prisma.sql`p.archived_at IS NULL`,
        Prisma.sql`p.is_active = true`,
        Prisma.sql`p.reorder_level > 0`,
        Prisma.sql`inv.quantity_on_hand <= p.reorder_level`,
      ];

      if (filter.updatedSince) {
        conditions.push(
          Prisma.sql`inv.updated_at >= ${filter.updatedSince.toISOString()}::timestamptz`,
        );
      }

      if (filter.branchId) {
        conditions.push(Prisma.sql`inv.branch_id = ${filter.branchId}::uuid`);
      } else if (filter.allowedBranchIds && filter.allowedBranchIds.length > 0) {
        conditions.push(
          Prisma.sql`inv.branch_id IN (${Prisma.join(filter.allowedBranchIds.map((id) => Prisma.sql`${id}::uuid`))})`,
        );
      } else if (filter.allowedBranchIds && filter.allowedBranchIds.length === 0) {
        return { items: [], totalItems: 0 };
      }

      if (filter.productId) {
        conditions.push(Prisma.sql`inv.product_id = ${filter.productId}::uuid`);
      }

      if (searchVariants.length > 0) {
        const variantClauses = searchVariants.map((variant) => {
          const pattern = toSqlLikeContainsPattern(variant);
          return Prisma.sql`(p.sku ILIKE ${pattern} ESCAPE '\\' OR p.name ILIKE ${pattern} ESCAPE '\\' OR COALESCE(p.name_secondary, '') ILIKE ${pattern} ESCAPE '\\' OR COALESCE(p.barcode, '') ILIKE ${pattern} ESCAPE '\\')`;
        });
        conditions.push(Prisma.sql`(${Prisma.join(variantClauses, " OR ")})`);
      }

      const whereSql = Prisma.join(conditions, " AND ");
      const countRows = await tx.$queryRaw<Array<{ total: bigint }>>`
        SELECT COUNT(*)::bigint AS total
        FROM business.inventory AS inv
        JOIN business.products AS p
          ON p.tenant_id = inv.tenant_id
         AND p.id = inv.product_id
        WHERE ${whereSql}
      `;
      const totalItems = Number(countRows[0]?.total ?? 0);
      if (totalItems === 0) {
        return { items: [], totalItems: 0 };
      }

      const offset = (filter.page - 1) * filter.limit;
      const orderDir =
        isDeltaQuery || filter.sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
      const matchedIdRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT inv.id
        FROM business.inventory AS inv
        JOIN business.products AS p
          ON p.tenant_id = inv.tenant_id
         AND p.id = inv.product_id
        WHERE ${whereSql}
        ORDER BY inv.updated_at ${orderDir}, inv.id ASC
        LIMIT ${filter.limit}
        OFFSET ${offset}
      `;

      const matchedIds = matchedIdRows.map((r) => r.id);
      if (matchedIds.length === 0) {
        return { items: [], totalItems };
      }

      const matchedRows = await tx.inventory.findMany({
        where: { id: { in: matchedIds } },
        include: {
          branch: { select: { code: true, name: true, nameSecondary: true } },
          product: {
            select: {
              sku: true,
              name: true,
              nameSecondary: true,
              baseUnitId: true,
              averageCost: true,
              reorderLevel: true,
              baseUnit: { select: { code: true, allowsDecimal: true } },
            },
          },
        },
      });
      const rowById = new Map(matchedRows.map((row) => [row.id, row]));
      return {
        items: matchedIds
          .map((id) => rowById.get(id))
          .filter((row): row is NonNullable<typeof row> => Boolean(row))
          .map((row) => this.mapBalance(row)),
        totalItems,
      };
    }

    const where: Prisma.InventoryWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.productId ? { productId: filter.productId } : {}),
      ...(filter.updatedSince ? { updatedAt: { gte: filter.updatedSince } } : {}),
      ...(searchVariants.length > 0
        ? {
            product: {
              OR: searchVariants.flatMap((variant) => [
                { sku: { contains: variant, mode: "insensitive" } },
                { name: { contains: variant, mode: "insensitive" } },
                { nameSecondary: { contains: variant, mode: "insensitive" } },
                { barcode: { contains: variant, mode: "insensitive" } },
              ]),
            },
          }
        : {}),
    };

    const totalItems = await tx.inventory.count({ where });
    const rows = await tx.inventory.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true, nameSecondary: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            baseUnitId: true,
            averageCost: true,
            reorderLevel: true,
            baseUnit: { select: { code: true, allowsDecimal: true } },
          },
        },
      },
      orderBy: isDeltaQuery
        ? [{ updatedAt: "asc" }, { id: "asc" }]
        : [{ updatedAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapBalance(row)),
      totalItems,
    };
  }

  async listMovements(filter: ListMovementsFilter): Promise<{
    readonly items: readonly InventoryMovementRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const where: Prisma.InventoryMovementWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.productId ? { productId: filter.productId } : {}),
      ...(filter.movementType ? { movementType: filter.movementType } : {}),
    };

    const totalItems = await tx.inventoryMovement.count({ where });
    const rows = await tx.inventoryMovement.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true, nameSecondary: true } },
        product: { select: { sku: true, name: true, nameSecondary: true } },
      },
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        branchId: row.branchId,
        branchCode: row.branch.code,
        branchName: row.branch.name,
        branchNameSecondary: row.branch.nameSecondary,
        productId: row.productId,
        sku: row.product.sku,
        productName: row.product.name,
        productNameSecondary: row.product.nameSecondary,
        movementType: row.movementType,
        quantityDelta: formatBaseQuantity(row.quantityDelta.toString()),
        balanceAfter: formatBaseQuantity(row.balanceAfter.toString()),
        unitCost: row.unitCost.toFixed(4),
        referenceType: row.referenceType,
        referenceId: row.referenceId,
        actorId: row.actorId,
        createdAt: row.createdAt,
      })),
      totalItems,
    };
  }

  async listStockAdjustments(filter: ListStockAdjustmentsFilter): Promise<{
    readonly items: readonly StockAdjustmentRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const where: Prisma.StockAdjustmentWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.productId ? { productId: filter.productId } : {}),
      ...(filter.reasonCode ? { reasonCode: filter.reasonCode } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const totalItems = await tx.stockAdjustment.count({ where });
    const rows = await tx.stockAdjustment.findMany({
      where,
      include: STOCK_ADJUSTMENT_INCLUDE,
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const userNames = await this.findPlatformUserNamesByIds(
      rows.flatMap((row) => [row.createdById, row.approvedById, row.rejectedById]),
    );

    return {
      items: rows.map((row) => this.mapAdjustment(row, userNames)),
      totalItems,
    };
  }

  async assertActiveBranchExists(branchId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch || !branch.isActive) {
      throw new ValidationDomainError(
        `Branch "${branchId}" does not exist or is inactive.`,
        "INVALID_BRANCH",
      );
    }
  }

  async resolveProductUnit(productId: string, unitId?: string): Promise<InventoryUnitResolution> {
    const tx = this.unitOfWork.getActiveTransaction();
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: {
        baseUnit: { select: { id: true, allowsDecimal: true } },
        unitConversions: {
          include: { unit: { select: { allowsDecimal: true } } },
        },
      },
    });

    if (!product) {
      throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
    }

    if (!unitId || unitId === product.baseUnitId) {
      return {
        productId: product.id,
        baseUnitId: product.baseUnitId,
        baseUnitAllowsDecimal: product.baseUnit.allowsDecimal,
        selectedUnitId: product.baseUnitId,
        selectedUnitAllowsDecimal: product.baseUnit.allowsDecimal,
        factorToBase: "1.000000",
        productIsActive: product.isActive,
        productArchivedAt: product.archivedAt,
      };
    }

    const conversion = product.unitConversions.find((c) => c.unitId === unitId);
    if (!conversion) {
      throw new ValidationDomainError(
        `Unit "${unitId}" is not configured as a base or conversion unit for this product.`,
        "INVALID_PRODUCT_UNIT",
      );
    }

    return {
      productId: product.id,
      baseUnitId: product.baseUnitId,
      baseUnitAllowsDecimal: product.baseUnit.allowsDecimal,
      selectedUnitId: conversion.unitId,
      selectedUnitAllowsDecimal: conversion.unit.allowsDecimal,
      factorToBase: conversion.factorToBase.toFixed(6),
      productIsActive: product.isActive,
      productArchivedAt: product.archivedAt,
    };
  }

  async ensureAndLockStockState(
    tenantId: string,
    branchId: string,
    productId: string,
    options?: {
      readonly allowNegativeStock?: boolean;
      readonly skipTenantTotalSum?: boolean;
    },
  ): Promise<LockedInventoryProductState> {
    const tx = this.unitOfWork.getActiveTransaction();

    // Ensure row exists before row lock so concurrent first-time movements serialize cleanly
    const newId = uuidv7();
    await tx.$executeRaw`
      INSERT INTO business.inventory (
        id,
        tenant_id,
        branch_id,
        product_id,
        quantity_on_hand,
        reserved_quantity,
        updated_at
      )
      VALUES (
        ${newId}::uuid,
        ${tenantId}::uuid,
        ${branchId}::uuid,
        ${productId}::uuid,
        0,
        0,
        NOW()
      )
      ON CONFLICT (tenant_id, branch_id, product_id) DO NOTHING
    `;

    // Deterministic lock order: inventory -> products
    const invRows = await tx.$queryRaw<
      Array<{
        id: string;
        quantity_on_hand: Prisma.Decimal;
        reserved_quantity: Prisma.Decimal;
      }>
    >`
      SELECT id, quantity_on_hand, reserved_quantity
      FROM business.inventory
      WHERE tenant_id = ${tenantId}::uuid
        AND branch_id = ${branchId}::uuid
        AND product_id = ${productId}::uuid
      FOR UPDATE
    `;

    const lockedInv = invRows[0];
    if (!lockedInv) {
      throw new NotFoundDomainError("Inventory balance row not found.", "INVENTORY_NOT_FOUND");
    }

    const prodRows = await tx.$queryRaw<
      Array<{
        average_cost: Prisma.Decimal;
        is_active: boolean;
        archived_at: Date | null;
      }>
    >`
      SELECT average_cost, is_active, archived_at
      FROM business.products
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${productId}::uuid
      FOR UPDATE
    `;

    const lockedProduct = prodRows[0];
    if (!lockedProduct) {
      throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
    }

    const sumRows = options?.skipTenantTotalSum
      ? null
      : await tx.$queryRaw<Array<{ total_qty: Prisma.Decimal }>>`
          SELECT COALESCE(SUM(quantity_on_hand), 0) AS total_qty
          FROM business.inventory
          WHERE tenant_id = ${tenantId}::uuid
            AND product_id = ${productId}::uuid
        `;

    let allowNegativeStockSetting: boolean;
    if (options?.allowNegativeStock !== undefined) {
      allowNegativeStockSetting = options.allowNegativeStock;
    } else {
      const negSetting = await tx.setting.findFirst({
        where: { key: "inventory.allow_negative_stock" },
        select: { value: true },
      });
      allowNegativeStockSetting =
        typeof negSetting?.value === "object" &&
        negSetting.value !== null &&
        !Array.isArray(negSetting.value) &&
        (negSetting.value as Record<string, unknown>)["enabled"] === true;
    }

    return {
      inventoryId: lockedInv.id,
      quantityOnHand: formatBaseQuantity(lockedInv.quantity_on_hand.toString()),
      tenantTotalQuantityOnHand: sumRows
        ? formatBaseQuantity((sumRows[0]?.total_qty ?? 0).toString())
        : formatBaseQuantity(lockedInv.quantity_on_hand.toString()),
      reservedQuantity: formatBaseQuantity(lockedInv.reserved_quantity.toString()),
      averageCost: new Prisma.Decimal(lockedProduct.average_cost).toFixed(4),
      productIsActive: lockedProduct.is_active,
      productArchivedAt: lockedProduct.archived_at,
      allowNegativeStockSetting,
    };
  }

  async ensureAndLockBatchStockState(
    tenantId: string,
    branchId: string,
    productIds: readonly string[],
    options?: {
      readonly allowNegativeStock?: boolean;
    },
  ): Promise<ReadonlyMap<string, LockedInventoryProductState>> {
    const sortedProductIds = [...new Set(productIds)].sort((a, b) => a.localeCompare(b));
    if (sortedProductIds.length === 0) {
      return new Map();
    }

    const tx = this.unitOfWork.getActiveTransaction();

    const insertValues = sortedProductIds.map(
      (productId) =>
        Prisma.sql`(${uuidv7()}::uuid, ${tenantId}::uuid, ${branchId}::uuid, ${productId}::uuid, 0, 0, NOW())`,
    );
    await tx.$executeRaw`
      INSERT INTO business.inventory (
        id,
        tenant_id,
        branch_id,
        product_id,
        quantity_on_hand,
        reserved_quantity,
        updated_at
      )
      VALUES ${Prisma.join(insertValues)}
      ON CONFLICT (tenant_id, branch_id, product_id) DO NOTHING
    `;

    const productIdSql = sortedProductIds.map((id) => Prisma.sql`${id}::uuid`);

    // Deterministic lock order: inventory (product_id ASC) -> products (id ASC)
    const invRows = await tx.$queryRaw<
      Array<{
        id: string;
        product_id: string;
        quantity_on_hand: Prisma.Decimal;
        reserved_quantity: Prisma.Decimal;
      }>
    >`
      SELECT id, product_id, quantity_on_hand, reserved_quantity
      FROM business.inventory
      WHERE tenant_id = ${tenantId}::uuid
        AND branch_id = ${branchId}::uuid
        AND product_id IN (${Prisma.join(productIdSql)})
      ORDER BY product_id ASC
      FOR UPDATE
    `;

    const prodRows = await tx.$queryRaw<
      Array<{
        id: string;
        average_cost: Prisma.Decimal;
        is_active: boolean;
        archived_at: Date | null;
      }>
    >`
      SELECT id, average_cost, is_active, archived_at
      FROM business.products
      WHERE tenant_id = ${tenantId}::uuid
        AND id IN (${Prisma.join(productIdSql)})
      ORDER BY id ASC
      FOR UPDATE
    `;

    let allowNegativeStockSetting: boolean;
    if (options?.allowNegativeStock !== undefined) {
      allowNegativeStockSetting = options.allowNegativeStock;
    } else {
      const negSetting = await tx.setting.findFirst({
        where: { key: "inventory.allow_negative_stock" },
        select: { value: true },
      });
      allowNegativeStockSetting =
        typeof negSetting?.value === "object" &&
        negSetting.value !== null &&
        !Array.isArray(negSetting.value) &&
        (negSetting.value as Record<string, unknown>)["enabled"] === true;
    }

    const invByProduct = new Map(invRows.map((row) => [row.product_id, row]));
    const prodById = new Map(prodRows.map((row) => [row.id, row]));
    const result = new Map<string, LockedInventoryProductState>();

    for (const productId of sortedProductIds) {
      const lockedProduct = prodById.get(productId);
      if (!lockedProduct) {
        throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
      }
      const lockedInv = invByProduct.get(productId);
      if (!lockedInv) {
        throw new NotFoundDomainError("Inventory balance row not found.", "INVENTORY_NOT_FOUND");
      }
      const qoh = formatBaseQuantity(lockedInv.quantity_on_hand.toString());
      result.set(productId, {
        inventoryId: lockedInv.id,
        quantityOnHand: qoh,
        tenantTotalQuantityOnHand: qoh,
        reservedQuantity: formatBaseQuantity(lockedInv.reserved_quantity.toString()),
        averageCost: new Prisma.Decimal(lockedProduct.average_cost).toFixed(4),
        productIsActive: lockedProduct.is_active,
        productArchivedAt: lockedProduct.archived_at,
        allowNegativeStockSetting,
      });
    }

    return result;
  }

  async applyBatchBalanceUpdatesAndMovements(input: {
    readonly tenantId: string;
    readonly updates: ReadonlyArray<{
      readonly inventoryId: string;
      readonly nextQuantityOnHand: string;
    }>;
    readonly movements: ReadonlyArray<{
      readonly id: string;
      readonly tenantId: string;
      readonly branchId: string;
      readonly productId: string;
      readonly movementType: InventoryMovementRecord["movementType"];
      readonly quantityDelta: string;
      readonly balanceAfter: string;
      readonly unitCost: string;
      readonly referenceType: string;
      readonly referenceId: string;
      readonly actorId: string;
    }>;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    if (input.updates.length > 0) {
      const updateValues = input.updates.map(
        (u) => Prisma.sql`(${u.inventoryId}::uuid, ${u.nextQuantityOnHand}::numeric)`,
      );
      await tx.$executeRaw`
        UPDATE business.inventory AS inv
        SET quantity_on_hand = v.next_qty,
            updated_at = NOW()
        FROM (VALUES ${Prisma.join(updateValues)}) AS v(id, next_qty)
        WHERE inv.tenant_id = ${input.tenantId}::uuid
          AND inv.id = v.id
      `;
    }
    if (input.movements.length > 0) {
      await tx.inventoryMovement.createMany({
        data: [...input.movements],
      });
    }
  }

  async updateBalanceAndProductCost(input: {
    readonly inventoryId: string;
    readonly productId: string;
    readonly nextQuantityOnHand: string;
    readonly nextAverageCost?: string;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.inventory.update({
      where: { id: input.inventoryId },
      data: { quantityOnHand: input.nextQuantityOnHand },
    });

    if (input.nextAverageCost !== undefined) {
      await tx.product.update({
        where: { id: input.productId },
        data: { averageCost: input.nextAverageCost },
      });
    }
  }

  async createInventoryMovement(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly productId: string;
    readonly movementType: InventoryMovementRecord["movementType"];
    readonly quantityDelta: string;
    readonly balanceAfter: string;
    readonly unitCost: string;
    readonly referenceType: string;
    readonly referenceId: string;
    readonly actorId: string;
  }): Promise<InventoryMovementRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.inventoryMovement.create({
      data: input,
      include: {
        branch: { select: { code: true, name: true, nameSecondary: true } },
        product: { select: { sku: true, name: true, nameSecondary: true } },
      },
    });

    return {
      id: created.id,
      tenantId: created.tenantId,
      branchId: created.branchId,
      branchCode: created.branch.code,
      branchName: created.branch.name,
      branchNameSecondary: created.branch.nameSecondary,
      productId: created.productId,
      sku: created.product.sku,
      productName: created.product.name,
      productNameSecondary: created.product.nameSecondary,
      movementType: created.movementType,
      quantityDelta: formatBaseQuantity(created.quantityDelta.toString()),
      balanceAfter: formatBaseQuantity(created.balanceAfter.toString()),
      unitCost: created.unitCost.toFixed(4),
      referenceType: created.referenceType,
      referenceId: created.referenceId,
      actorId: created.actorId,
      createdAt: created.createdAt,
    };
  }

  async createStockAdjustment(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly productId: string;
    readonly unitId: string | null;
    readonly stockCountId?: string | null;
    readonly stockCountLineId?: string | null;
    readonly adjustmentNumber: string;
    readonly reasonCode: StockAdjustmentRecord["reasonCode"];
    readonly status: StockAdjustmentStatusValue;
    readonly enteredQuantity: string | null;
    readonly conversionFactor: string | null;
    readonly quantityDelta: string;
    readonly unitCost: string | null;
    readonly notes: string | null;
    readonly approvedById: string | null;
    readonly approvedAt: Date | null;
    readonly createdById: string;
  }): Promise<StockAdjustmentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.stockAdjustment.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        productId: input.productId,
        unitId: input.unitId,
        stockCountId: input.stockCountId ?? null,
        stockCountLineId: input.stockCountLineId ?? null,
        adjustmentNumber: input.adjustmentNumber,
        reasonCode: input.reasonCode,
        status: input.status,
        enteredQuantity: input.enteredQuantity,
        conversionFactor: input.conversionFactor,
        quantityDelta: input.quantityDelta,
        unitCost: input.unitCost,
        notes: input.notes,
        approvedById: input.approvedById,
        approvedAt: input.approvedAt,
        createdById: input.createdById,
      },
      include: STOCK_ADJUSTMENT_INCLUDE,
    });

    const userNames = await this.findPlatformUserNamesByIds([
      created.createdById,
      created.approvedById,
      created.rejectedById,
    ]);
    return this.mapAdjustment(created, userNames);
  }

  async createManyStockAdjustments(
    inputs: ReadonlyArray<{
      readonly id: string;
      readonly tenantId: string;
      readonly branchId: string;
      readonly productId: string;
      readonly unitId: string | null;
      readonly stockCountId?: string | null;
      readonly stockCountLineId?: string | null;
      readonly adjustmentNumber: string;
      readonly reasonCode: StockAdjustmentRecord["reasonCode"];
      readonly status: StockAdjustmentStatusValue;
      readonly enteredQuantity: string | null;
      readonly conversionFactor: string | null;
      readonly quantityDelta: string;
      readonly unitCost: string | null;
      readonly notes: string | null;
      readonly approvedById: string | null;
      readonly approvedAt: Date | null;
      readonly createdById: string;
    }>,
  ): Promise<void> {
    if (inputs.length === 0) {
      return;
    }
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockAdjustment.createMany({
      data: inputs.map((input) => ({
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        productId: input.productId,
        unitId: input.unitId,
        stockCountId: input.stockCountId ?? null,
        stockCountLineId: input.stockCountLineId ?? null,
        adjustmentNumber: input.adjustmentNumber,
        reasonCode: input.reasonCode,
        status: input.status,
        enteredQuantity: input.enteredQuantity,
        conversionFactor: input.conversionFactor,
        quantityDelta: input.quantityDelta,
        unitCost: input.unitCost,
        notes: input.notes,
        approvedById: input.approvedById,
        approvedAt: input.approvedAt,
        createdById: input.createdById,
      })),
    });
  }

  async isNegativeStockAllowed(): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const settingRow = await tx.setting.findFirst({
      where: { key: "inventory.allow_negative_stock" },
      select: { value: true },
    });
    return (
      typeof settingRow?.value === "object" &&
      settingRow.value !== null &&
      "enabled" in settingRow.value &&
      Boolean((settingRow.value as Record<string, unknown>)["enabled"])
    );
  }

  async lockStockAdjustmentById(id: string): Promise<StockAdjustmentRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM business.stock_adjustments WHERE id = ${id}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      return null;
    }
    const row = await tx.stockAdjustment.findUnique({
      where: { id },
      include: STOCK_ADJUSTMENT_INCLUDE,
    });
    if (!row) {
      return null;
    }
    const userNames = await this.findPlatformUserNamesByIds([
      row.createdById,
      row.approvedById,
      row.rejectedById,
    ]);
    return this.mapAdjustment(row, userNames);
  }

  async updateStockAdjustmentDecision(input: {
    readonly id: string;
    readonly status: "APPROVED" | "REJECTED";
    readonly actorId: string;
    readonly decidedAt: Date;
    readonly rejectionReason?: string | null;
  }): Promise<StockAdjustmentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.stockAdjustment.update({
      where: { id: input.id },
      data:
        input.status === "APPROVED"
          ? {
              status: "APPROVED",
              approvedById: input.actorId,
              approvedAt: input.decidedAt,
              rejectedById: null,
              rejectedAt: null,
              rejectionReason: null,
            }
          : {
              status: "REJECTED",
              rejectedById: input.actorId,
              rejectedAt: input.decidedAt,
              rejectionReason: input.rejectionReason ?? "Rejected",
              approvedById: null,
              approvedAt: null,
            },
      include: STOCK_ADJUSTMENT_INCLUDE,
    });

    const userNames = await this.findPlatformUserNamesByIds([
      updated.createdById,
      updated.approvedById,
      updated.rejectedById,
    ]);
    return this.mapAdjustment(updated, userNames);
  }

  async findPlatformUserNamesByIds(
    userIds: readonly (string | null | undefined)[],
  ): Promise<ReadonlyMap<string, string>> {
    const unique = [
      ...new Set(userIds.filter((v): v is string => typeof v === "string" && v.length > 0)),
    ];
    if (unique.length === 0) {
      return new Map();
    }
    const platform = this.unitOfWork.getPlatformClient();
    const users = await platform.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  private mapAdjustment(
    row: {
      id: string;
      tenantId: string;
      branchId: string;
      branch: { code: string; name: string; nameSecondary: string | null };
      productId: string;
      product: { sku: string; name: string; nameSecondary: string | null };
      unit: { code: string } | null;
      stockCountId: string | null;
      stockCountLineId: string | null;
      adjustmentNumber: string;
      reasonCode: StockAdjustmentRecord["reasonCode"];
      status: StockAdjustmentStatusValue;
      unitId: string | null;
      enteredQuantity: Prisma.Decimal | null;
      conversionFactor: Prisma.Decimal | null;
      quantityDelta: Prisma.Decimal;
      unitCost: Prisma.Decimal | null;
      notes: string | null;
      approvedById: string | null;
      approvedAt: Date | null;
      rejectedById: string | null;
      rejectedAt: Date | null;
      rejectionReason: string | null;
      createdById: string;
      createdAt: Date;
    },
    userNames: ReadonlyMap<string, string>,
  ): StockAdjustmentRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      branchNameSecondary: row.branch.nameSecondary,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      productNameSecondary: row.product.nameSecondary,
      stockCountId: row.stockCountId,
      stockCountLineId: row.stockCountLineId,
      adjustmentNumber: row.adjustmentNumber,
      reasonCode: row.reasonCode,
      status: row.status,
      unitId: row.unitId,
      unitCode: row.unit?.code ?? null,
      enteredQuantity: row.enteredQuantity ? row.enteredQuantity.toFixed(4) : null,
      conversionFactor: row.conversionFactor ? row.conversionFactor.toFixed(6) : null,
      quantityDelta: formatBaseQuantity(row.quantityDelta.toString()),
      unitCost: row.unitCost?.toFixed(4) ?? null,
      notes: row.notes,
      approvedById: row.approvedById,
      approvedByName: row.approvedById ? (userNames.get(row.approvedById) ?? null) : null,
      approvedAt: row.approvedAt,
      rejectedById: row.rejectedById,
      rejectedByName: row.rejectedById ? (userNames.get(row.rejectedById) ?? null) : null,
      rejectedAt: row.rejectedAt,
      rejectionReason: row.rejectionReason,
      createdById: row.createdById,
      createdByName: userNames.get(row.createdById) ?? null,
      createdAt: row.createdAt,
    };
  }

  private mapBalance(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string; nameSecondary: string | null };
    productId: string;
    product: {
      sku: string;
      name: string;
      nameSecondary: string | null;
      baseUnitId: string;
      averageCost: Prisma.Decimal;
      reorderLevel: Prisma.Decimal;
      baseUnit: { code: string; allowsDecimal: boolean };
    };
    quantityOnHand: Prisma.Decimal;
    reservedQuantity: Prisma.Decimal;
    updatedAt: Date;
  }): InventoryBalanceRecord {
    const qtyStr = formatBaseQuantity(row.quantityOnHand.toString());
    const reorderStr = formatBaseQuantity(row.product.reorderLevel.toString());
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      branchNameSecondary: row.branch.nameSecondary,
      productId: row.productId,
      sku: row.product.sku,
      productName: row.product.name,
      productNameSecondary: row.product.nameSecondary,
      baseUnitId: row.product.baseUnitId,
      baseUnitCode: row.product.baseUnit.code,
      baseUnitAllowsDecimal: row.product.baseUnit.allowsDecimal,
      quantityOnHand: qtyStr,
      reservedQuantity: formatBaseQuantity(row.reservedQuantity.toString()),
      averageCost: row.product.averageCost.toFixed(4),
      reorderLevel: reorderStr,
      isLowStock: compareDecimal(reorderStr, "0") > 0 && compareDecimal(qtyStr, reorderStr) <= 0,
      updatedAt: row.updatedAt,
    };
  }
}
