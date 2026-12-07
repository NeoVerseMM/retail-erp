import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants, formatBaseQuantity } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { CycleCountCandidateInput } from "../domain/stock-count-calculator.js";
import type {
  StockCountEntryRecord,
  StockCountLineRecord,
  StockCountLineStatusValue,
  StockCountRepositoryPort,
  StockCountSeedLineProduct,
  StockCountStatusValue,
  StockCountSummaryRecord,
  StockCountTypeValue,
  StockCountUnitOptionRecord,
} from "../domain/stock-count.repository.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class PrismaStockCountRepository implements StockCountRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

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

  async assertCategoryExists(categoryId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const category = await tx.category.findUnique({
      where: { id: categoryId },
      select: { id: true, isActive: true, archivedAt: true },
    });
    if (!category || !category.isActive || category.archivedAt !== null) {
      throw new ValidationDomainError(
        `Category "${categoryId}" was not found or is inactive.`,
        "CATEGORY_NOT_FOUND",
      );
    }
  }

  async listCycleCountCandidates(branchId: string): Promise<readonly CycleCountCandidateInput[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * MS_PER_DAY);
    const ninetyDaysAgo = new Date(now.getTime() - 90 * MS_PER_DAY);

    const rows = await tx.$queryRaw<
      Array<{
        product_id: string;
        sku: string;
        name: string;
        name_secondary: string | null;
        category_name: string | null;
        base_unit_code: string;
        quantity_on_hand: Prisma.Decimal;
        average_cost: Prisma.Decimal;
        movement_count_30d: bigint;
        mismatch_count_90d: bigint;
        last_counted_at: Date | null;
      }>
    >`
      SELECT
        p.id AS product_id,
        p.sku,
        p.name,
        p.name_secondary,
        c.name AS category_name,
        u.code AS base_unit_code,
        COALESCE(inv.quantity_on_hand, 0) AS quantity_on_hand,
        p.average_cost,
        COALESCE(mov.cnt, 0)::bigint AS movement_count_30d,
        COALESCE(adj.cnt, 0)::bigint AS mismatch_count_90d,
        cnt_hist.last_counted_at
      FROM business.products AS p
      JOIN business.units AS u
        ON u.tenant_id = p.tenant_id AND u.id = p.base_unit_id
      LEFT JOIN business.categories AS c
        ON c.tenant_id = p.tenant_id AND c.id = p.category_id
      LEFT JOIN business.inventory AS inv
        ON inv.tenant_id = p.tenant_id
       AND inv.product_id = p.id
       AND inv.branch_id = ${branchId}::uuid
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS cnt
        FROM business.inventory_movements AS m
        WHERE m.tenant_id = p.tenant_id
          AND m.branch_id = ${branchId}::uuid
          AND m.product_id = p.id
          AND m.created_at >= ${thirtyDaysAgo}
      ) AS mov ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS cnt
        FROM business.stock_adjustments AS sa
        WHERE sa.tenant_id = p.tenant_id
          AND sa.branch_id = ${branchId}::uuid
          AND sa.product_id = p.id
          AND sa.status = 'APPROVED'
          AND sa.reason_code IN ('COUNT_CORRECTION', 'SHRINKAGE', 'DAMAGE')
          AND sa.created_at >= ${ninetyDaysAgo}
      ) AS adj ON true
      LEFT JOIN LATERAL (
        SELECT MAX(scl.counted_at) AS last_counted_at
        FROM business.stock_count_lines AS scl
        JOIN business.stock_counts AS sc
          ON sc.tenant_id = scl.tenant_id
         AND sc.id = scl.stock_count_id
        WHERE scl.tenant_id = p.tenant_id
          AND sc.branch_id = ${branchId}::uuid
          AND sc.status = 'APPROVED'
          AND scl.product_id = p.id
          AND scl.counted_at IS NOT NULL
      ) AS cnt_hist ON true
      WHERE p.is_active = true
        AND p.archived_at IS NULL
      ORDER BY
        COALESCE(adj.cnt, 0) DESC,
        COALESCE(mov.cnt, 0) DESC,
        (GREATEST(COALESCE(inv.quantity_on_hand, 0), 0) * p.average_cost) DESC,
        (cnt_hist.last_counted_at IS NULL) DESC,
        cnt_hist.last_counted_at ASC NULLS FIRST,
        p.sku ASC
      LIMIT 500
    `;

    return rows.map((r) => {
      const daysSinceLastCount =
        r.last_counted_at !== null
          ? Math.max(0, Math.floor((now.getTime() - r.last_counted_at.getTime()) / MS_PER_DAY))
          : null;
      return {
        productId: r.product_id,
        sku: r.sku,
        name: r.name,
        nameSecondary: r.name_secondary,
        categoryName: r.category_name,
        baseUnitCode: r.base_unit_code,
        quantityOnHand: formatBaseQuantity(r.quantity_on_hand.toString()),
        averageCost: r.average_cost.toFixed(4),
        movementCount30d: Number(r.movement_count_30d),
        mismatchCount90d: Number(r.mismatch_count_90d),
        lastCountedAt: r.last_counted_at,
        daysSinceLastCount,
      };
    });
  }

  async selectProductsForCountSession(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly countType: StockCountTypeValue;
    readonly categoryId?: string;
    readonly productIds?: readonly string[];
    readonly cycleCandidates?: readonly string[];
  }): Promise<readonly StockCountSeedLineProduct[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    let targetIds: readonly string[] | undefined;

    if (input.countType === "SPOT") {
      targetIds = [...new Set(input.productIds ?? [])];
      if (targetIds.length === 0) {
        throw new ValidationDomainError(
          "productIds must contain at least one product for a SPOT count.",
          "EMPTY_STOCK_COUNT_SELECTION",
        );
      }
    } else if (input.countType === "CYCLE") {
      targetIds =
        input.productIds && input.productIds.length > 0
          ? [...new Set(input.productIds)]
          : [...new Set(input.cycleCandidates ?? [])];
      if (targetIds.length === 0) {
        throw new ValidationDomainError(
          "No eligible products found for this cycle count session.",
          "EMPTY_STOCK_COUNT_SELECTION",
        );
      }
    }

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      archivedAt: null,
      ...(input.countType === "CATEGORY" && input.categoryId
        ? { categoryId: input.categoryId }
        : {}),
      ...(targetIds ? { id: { in: [...targetIds] } } : {}),
    };

    const products = await tx.product.findMany({
      where,
      select: {
        id: true,
        sku: true,
        baseUnitId: true,
        averageCost: true,
        inventoryBalances: {
          where: { branchId: input.branchId },
          select: { quantityOnHand: true },
        },
      },
      orderBy: [{ sku: "asc" }],
      take: 5000,
    });

    if (targetIds && input.countType === "SPOT" && products.length !== targetIds.length) {
      throw new ValidationDomainError(
        "One or more selected products were not found or are inactive.",
        "PRODUCT_NOT_FOUND",
      );
    }

    if (products.length === 0) {
      throw new ValidationDomainError(
        "No active products match the selected stock count scope.",
        "EMPTY_STOCK_COUNT_SELECTION",
      );
    }

    return products.map((p) => ({
      productId: p.id,
      baseUnitId: p.baseUnitId,
      systemQuantitySnapshot: formatBaseQuantity(
        p.inventoryBalances[0]?.quantityOnHand.toString() ?? "0",
      ),
      unitCostSnapshot: p.averageCost.toFixed(4),
    }));
  }

  async createStockCountWithLines(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly countNumber: string;
    readonly countType: StockCountTypeValue;
    readonly isBlind: boolean;
    readonly categoryId: string | null;
    readonly title: string | null;
    readonly notes: string | null;
    readonly createdById: string;
    readonly lines: readonly StockCountSeedLineProduct[];
  }): Promise<StockCountSummaryRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCount.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        countNumber: input.countNumber,
        countType: input.countType,
        status: "IN_PROGRESS",
        isBlind: input.isBlind,
        categoryId: input.categoryId,
        title: input.title,
        notes: input.notes,
        createdById: input.createdById,
      },
    });

    await tx.stockCountLine.createMany({
      data: input.lines.map((line) => ({
        id: uuidv7(),
        tenantId: input.tenantId,
        stockCountId: input.id,
        productId: line.productId,
        baseUnitId: line.baseUnitId,
        status: "PENDING",
        systemQuantitySnapshot: line.systemQuantitySnapshot,
        unitCostSnapshot: line.unitCostSnapshot,
      })),
    });

    const summary = await this.findStockCountSummaryById(input.id);
    if (!summary) {
      throw new NotFoundDomainError(
        "Stock count was not found after creation.",
        "STOCK_COUNT_NOT_FOUND",
      );
    }
    return summary;
  }

  async listStockCounts(filter: {
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly status?: StockCountStatusValue;
    readonly countType?: StockCountTypeValue;
    readonly search?: string;
  }): Promise<{
    readonly items: readonly StockCountSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = filter.branchId
      ? filter.branchId
      : filter.allowedBranchIds
        ? { in: [...filter.allowedBranchIds] }
        : undefined;
    const search = filter.search?.trim();

    const where: Prisma.StockCountWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.countType ? { countType: filter.countType } : {}),
      ...(search
        ? {
            OR: [
              { countNumber: { contains: search, mode: "insensitive" } },
              { title: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.stockCount.count({ where });
    const rows = await tx.stockCount.findMany({
      where,
      select: { id: true },
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const summaries = await this.hydrateSummaries(rows.map((r) => r.id));
    return { items: summaries, totalItems };
  }

  async findStockCountSummaryById(stockCountId: string): Promise<StockCountSummaryRecord | null> {
    const summaries = await this.hydrateSummaries([stockCountId]);
    return summaries[0] ?? null;
  }

  async lockStockCountById(stockCountId: string): Promise<StockCountSummaryRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM business.stock_counts WHERE id = ${stockCountId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      return null;
    }
    return this.findStockCountSummaryById(stockCountId);
  }

  async listStockCountLines(input: {
    readonly stockCountId: string;
    readonly page: number;
    readonly limit: number;
    readonly search?: string;
    readonly status?: StockCountLineStatusValue;
    readonly onlyWithVariance: boolean;
  }): Promise<{
    readonly items: readonly StockCountLineRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = input.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];

    const where: Prisma.StockCountLineWhereInput = {
      stockCountId: input.stockCountId,
      ...(input.status ? { status: input.status } : {}),
      ...(input.onlyWithVariance
        ? {
            varianceBaseQuantity: { not: "0" },
          }
        : {}),
      ...(searchVariants.length > 0
        ? {
            product: {
              OR: searchVariants.flatMap((v) => [
                { sku: { contains: v, mode: "insensitive" } },
                { name: { contains: v, mode: "insensitive" } },
                { nameSecondary: { contains: v, mode: "insensitive" } },
                { barcode: { contains: v, mode: "insensitive" } },
              ]),
            },
          }
        : {}),
    };

    const totalItems = await tx.stockCountLine.count({ where });
    const rows = await tx.stockCountLine.findMany({
      where,
      select: { id: true },
      orderBy: [{ product: { sku: "asc" } }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    });

    const items = await this.hydrateLines(rows.map((r) => r.id));
    return { items, totalItems };
  }

  async listAllLinesForApproval(stockCountId: string): Promise<readonly StockCountLineRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.stockCountLine.findMany({
      where: { stockCountId },
      select: { id: true },
      orderBy: [{ productId: "asc" }],
    });
    return this.hydrateLines(rows.map((r) => r.id));
  }

  async findLineForCount(
    stockCountId: string,
    lineId: string,
  ): Promise<{
    readonly lineId: string;
    readonly productId: string;
    readonly baseUnitId: string;
    readonly status: StockCountLineStatusValue;
    readonly systemQuantitySnapshot: string;
    readonly unitCostSnapshot: string;
    readonly liveQuantityOnHand: string;
    readonly nextAttemptNumber: number;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const line = await tx.stockCountLine.findFirst({
      where: { id: lineId, stockCountId },
      select: {
        id: true,
        productId: true,
        baseUnitId: true,
        status: true,
        systemQuantitySnapshot: true,
        unitCostSnapshot: true,
        stockCount: { select: { branchId: true } },
        entries: { select: { attemptNumber: true }, orderBy: [{ attemptNumber: "desc" }], take: 1 },
      },
    });
    if (!line) {
      return null;
    }

    const inv = await tx.inventory.findFirst({
      where: { branchId: line.stockCount.branchId, productId: line.productId },
      select: { quantityOnHand: true },
    });

    return {
      lineId: line.id,
      productId: line.productId,
      baseUnitId: line.baseUnitId,
      status: line.status,
      systemQuantitySnapshot: formatBaseQuantity(line.systemQuantitySnapshot.toString()),
      unitCostSnapshot: line.unitCostSnapshot.toFixed(4),
      liveQuantityOnHand: formatBaseQuantity(inv?.quantityOnHand.toString() ?? "0"),
      nextAttemptNumber: (line.entries[0]?.attemptNumber ?? 0) + 1,
    };
  }

  async recordLineCountAndEntry(input: {
    readonly tenantId: string;
    readonly stockCountId: string;
    readonly stockCountLineId: string;
    readonly attemptNumber: number;
    readonly unitId: string;
    readonly enteredQuantity: string;
    readonly conversionFactor: string;
    readonly countedBaseQuantity: string;
    readonly systemQuantityAtCount: string;
    readonly varianceBaseQuantity: string;
    readonly countedById: string;
    readonly countedAt: Date;
    readonly notes: string | null;
  }): Promise<StockCountLineRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCountEntry.create({
      data: {
        id: uuidv7(),
        tenantId: input.tenantId,
        stockCountId: input.stockCountId,
        stockCountLineId: input.stockCountLineId,
        attemptNumber: input.attemptNumber,
        unitId: input.unitId,
        enteredQuantity: input.enteredQuantity,
        conversionFactor: input.conversionFactor,
        countedBaseQuantity: input.countedBaseQuantity,
        systemQuantityAtCount: input.systemQuantityAtCount,
        varianceBaseQuantity: input.varianceBaseQuantity,
        countedById: input.countedById,
        notes: input.notes,
      },
    });

    await tx.stockCountLine.update({
      where: { id: input.stockCountLineId },
      data: {
        status: "COUNTED",
        systemQuantitySnapshot: input.systemQuantityAtCount,
        countedUnitId: input.unitId,
        enteredQuantity: input.enteredQuantity,
        conversionFactor: input.conversionFactor,
        countedBaseQuantity: input.countedBaseQuantity,
        varianceBaseQuantity: input.varianceBaseQuantity,
        countedById: input.countedById,
        countedAt: input.countedAt,
        notes: input.notes,
      },
    });

    const lines = await this.hydrateLines([input.stockCountLineId]);
    const updated = lines[0];
    if (!updated) {
      throw new NotFoundDomainError("Stock count line not found.", "STOCK_COUNT_LINE_NOT_FOUND");
    }
    return updated;
  }

  async markPendingLinesSkipped(stockCountId: string): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    const res = await tx.stockCountLine.updateMany({
      where: { stockCountId, status: "PENDING" },
      data: { status: "SKIPPED" },
    });
    return res.count;
  }

  async markLineSkipped(stockCountLineId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCountLine.update({
      where: { id: stockCountLineId },
      data: { status: "SKIPPED" },
    });
  }

  async markLinesSkipped(stockCountLineIds: readonly string[]): Promise<void> {
    if (stockCountLineIds.length === 0) {
      return;
    }
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCountLine.updateMany({
      where: { id: { in: [...stockCountLineIds] } },
      data: { status: "SKIPPED" },
    });
  }

  async markLinesForRecount(input: {
    readonly stockCountId: string;
    readonly lineIds: readonly string[];
    readonly reason: string;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const lines = await tx.stockCountLine.findMany({
      where: { stockCountId: input.stockCountId, id: { in: [...input.lineIds] } },
      select: { id: true },
    });
    if (lines.length !== new Set(input.lineIds).size) {
      throw new ValidationDomainError(
        "One or more specified lineIds do not belong to this stock count session.",
        "STOCK_COUNT_LINE_NOT_FOUND",
      );
    }

    await tx.stockCountLine.updateMany({
      where: { stockCountId: input.stockCountId, id: { in: [...input.lineIds] } },
      data: {
        status: "RECOUNT_REQUIRED",
        recountCount: { increment: 1 },
        recountReason: input.reason,
      },
    });
  }

  async markLineAdjusted(stockCountLineId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCountLine.update({
      where: { id: stockCountLineId },
      data: { status: "ADJUSTED" },
    });
  }

  async markLinesAdjusted(stockCountLineIds: readonly string[]): Promise<void> {
    if (stockCountLineIds.length === 0) {
      return;
    }
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCountLine.updateMany({
      where: { id: { in: [...stockCountLineIds] } },
      data: { status: "ADJUSTED" },
    });
  }

  async updateStockCountStatus(input: {
    readonly stockCountId: string;
    readonly status: StockCountStatusValue;
    readonly submittedById?: string | null;
    readonly submittedAt?: Date | null;
    readonly approvedById?: string | null;
    readonly approvedAt?: Date | null;
    readonly approvalNotes?: string | null;
    readonly cancelledById?: string | null;
    readonly cancelledAt?: Date | null;
    readonly cancelReason?: string | null;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.stockCount.update({
      where: { id: input.stockCountId },
      data: {
        status: input.status,
        ...(input.submittedById !== undefined ? { submittedById: input.submittedById } : {}),
        ...(input.submittedAt !== undefined ? { submittedAt: input.submittedAt } : {}),
        ...(input.approvedById !== undefined ? { approvedById: input.approvedById } : {}),
        ...(input.approvedAt !== undefined ? { approvedAt: input.approvedAt } : {}),
        ...(input.approvalNotes !== undefined ? { approvalNotes: input.approvalNotes } : {}),
        ...(input.cancelledById !== undefined ? { cancelledById: input.cancelledById } : {}),
        ...(input.cancelledAt !== undefined ? { cancelledAt: input.cancelledAt } : {}),
        ...(input.cancelReason !== undefined ? { cancelReason: input.cancelReason } : {}),
      },
    });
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

  private async hydrateSummaries(
    orderedIds: readonly string[],
  ): Promise<readonly StockCountSummaryRecord[]> {
    if (orderedIds.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const uniqueIds = [...new Set(orderedIds)];
    const rows = await tx.stockCount.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        branch: { select: { code: true, name: true, nameSecondary: true } },
        category: { select: { name: true } },
      },
    });
    if (rows.length === 0) {
      return [];
    }

    const lineAggRows = await tx.$queryRaw<
      Array<{
        stock_count_id: string;
        total_lines: number;
        pending_lines: number;
        counted_lines: number;
        recount_lines: number;
        skipped_lines: number;
        adjusted_lines: number;
        variance_lines: number;
      }>
    >`
      SELECT
        stock_count_id,
        COUNT(*)::int AS total_lines,
        COUNT(*) FILTER (WHERE status = 'PENDING'::"business"."StockCountLineStatus")::int AS pending_lines,
        COUNT(*) FILTER (WHERE status = 'COUNTED'::"business"."StockCountLineStatus")::int AS counted_lines,
        COUNT(*) FILTER (WHERE status = 'RECOUNT_REQUIRED'::"business"."StockCountLineStatus")::int AS recount_lines,
        COUNT(*) FILTER (WHERE status = 'SKIPPED'::"business"."StockCountLineStatus")::int AS skipped_lines,
        COUNT(*) FILTER (WHERE status = 'ADJUSTED'::"business"."StockCountLineStatus")::int AS adjusted_lines,
        COUNT(*) FILTER (WHERE variance_base_quantity IS NOT NULL AND variance_base_quantity <> 0)::int AS variance_lines
      FROM business.stock_count_lines
      WHERE stock_count_id IN (${Prisma.join(uniqueIds.map((id) => Prisma.sql`${id}::uuid`))})
      GROUP BY stock_count_id
    `;

    const countsById = new Map(lineAggRows.map((c) => [c.stock_count_id, c]));
    const userNames = await this.findPlatformUserNamesByIds(
      rows.flatMap((r) => [r.createdById, r.submittedById, r.approvedById]),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));

    return orderedIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => {
        const counts = countsById.get(r.id);

        return {
          id: r.id,
          tenantId: r.tenantId,
          branchId: r.branchId,
          branchCode: r.branch.code,
          branchName: r.branch.name,
          branchNameSecondary: r.branch.nameSecondary,
          countNumber: r.countNumber,
          countType: r.countType,
          status: r.status,
          isBlind: r.isBlind,
          categoryId: r.categoryId,
          categoryName: r.category?.name ?? null,
          title: r.title,
          notes: r.notes,
          createdById: r.createdById,
          createdByName: userNames.get(r.createdById) ?? null,
          submittedById: r.submittedById,
          submittedByName: r.submittedById ? (userNames.get(r.submittedById) ?? null) : null,
          submittedAt: r.submittedAt,
          approvedById: r.approvedById,
          approvedByName: r.approvedById ? (userNames.get(r.approvedById) ?? null) : null,
          approvedAt: r.approvedAt,
          approvalNotes: r.approvalNotes,
          cancelledById: r.cancelledById,
          cancelledAt: r.cancelledAt,
          cancelReason: r.cancelReason,
          totalLines: counts?.total_lines ?? 0,
          pendingLines: counts?.pending_lines ?? 0,
          countedLines: counts?.counted_lines ?? 0,
          recountLines: counts?.recount_lines ?? 0,
          skippedLines: counts?.skipped_lines ?? 0,
          adjustedLines: counts?.adjusted_lines ?? 0,
          varianceLines: counts?.variance_lines ?? 0,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
      });
  }

  private async hydrateLines(
    orderedLineIds: readonly string[],
    branchId?: string,
  ): Promise<readonly StockCountLineRecord[]> {
    if (orderedLineIds.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const resolvedBranchId =
      branchId ??
      (
        await tx.stockCountLine.findUnique({
          where: { id: orderedLineIds[0] },
          select: { stockCount: { select: { branchId: true } } },
        })
      )?.stockCount.branchId;
    const rows = await tx.stockCountLine.findMany({
      where: { id: { in: [...orderedLineIds] } },
      include: {
        stockCount: { select: { branchId: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            category: { select: { name: true } },
            unitConversions: {
              include: {
                unit: { select: { id: true, code: true, name: true, allowsDecimal: true } },
              },
            },
            inventoryBalances: {
              ...(resolvedBranchId ? { where: { branchId: resolvedBranchId } } : {}),
              select: { branchId: true, quantityOnHand: true },
            },
          },
        },
        baseUnit: { select: { id: true, code: true, name: true, allowsDecimal: true } },
        countedUnit: { select: { code: true } },
        entries: {
          include: { unit: { select: { code: true } } },
          orderBy: [{ attemptNumber: "desc" }],
        },
      },
    });

    const userNames = await this.findPlatformUserNamesByIds(
      rows.flatMap((l) => [l.countedById, ...l.entries.map((e) => e.countedById)]),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));

    return orderedLineIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((l) => {
        const liveBal = l.product.inventoryBalances.find(
          (b) => b.branchId === l.stockCount.branchId,
        );
        const availableUnits: StockCountUnitOptionRecord[] = [
          {
            unitId: l.baseUnit.id,
            unitCode: l.baseUnit.code,
            unitName: l.baseUnit.name,
            allowsDecimal: l.baseUnit.allowsDecimal,
            factorToBase: "1.000000",
            isBaseUnit: true,
          },
          ...l.product.unitConversions.map((c) => ({
            unitId: c.unit.id,
            unitCode: c.unit.code,
            unitName: c.unit.name,
            allowsDecimal: c.unit.allowsDecimal,
            factorToBase: c.factorToBase.toFixed(6),
            isBaseUnit: false,
          })),
        ];

        const entries: StockCountEntryRecord[] = l.entries.map((e) => ({
          id: e.id,
          stockCountLineId: e.stockCountLineId,
          attemptNumber: e.attemptNumber,
          unitId: e.unitId,
          unitCode: e.unit.code,
          enteredQuantity: e.enteredQuantity.toFixed(4),
          conversionFactor: e.conversionFactor.toFixed(6),
          countedBaseQuantity: formatBaseQuantity(e.countedBaseQuantity.toString()),
          systemQuantityAtCount: formatBaseQuantity(e.systemQuantityAtCount.toString()),
          varianceBaseQuantity: formatBaseQuantity(e.varianceBaseQuantity.toString()),
          countedById: e.countedById,
          countedByName: userNames.get(e.countedById) ?? null,
          notes: e.notes,
          createdAt: e.createdAt,
        }));

        return {
          id: l.id,
          stockCountId: l.stockCountId,
          productId: l.productId,
          sku: l.product.sku,
          productName: l.product.name,
          productNameSecondary: l.product.nameSecondary,
          categoryName: l.product.category?.name ?? null,
          baseUnitId: l.baseUnitId,
          baseUnitCode: l.baseUnit.code,
          baseUnitAllowsDecimal: l.baseUnit.allowsDecimal,
          status: l.status,
          systemQuantitySnapshot: formatBaseQuantity(l.systemQuantitySnapshot.toString()),
          liveQuantityOnHand: formatBaseQuantity(liveBal?.quantityOnHand.toString() ?? "0"),
          unitCostSnapshot: l.unitCostSnapshot.toFixed(4),
          countedUnitId: l.countedUnitId,
          countedUnitCode: l.countedUnit?.code ?? null,
          enteredQuantity: l.enteredQuantity ? l.enteredQuantity.toFixed(4) : null,
          conversionFactor: l.conversionFactor ? l.conversionFactor.toFixed(6) : null,
          countedBaseQuantity: l.countedBaseQuantity
            ? formatBaseQuantity(l.countedBaseQuantity.toString())
            : null,
          varianceBaseQuantity: l.varianceBaseQuantity
            ? formatBaseQuantity(l.varianceBaseQuantity.toString())
            : null,
          recountCount: l.recountCount,
          recountReason: l.recountReason,
          countedById: l.countedById,
          countedByName: l.countedById ? (userNames.get(l.countedById) ?? null) : null,
          countedAt: l.countedAt,
          notes: l.notes,
          availableUnits,
          entries,
        };
      });
  }
}
