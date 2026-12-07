import type { CycleCountCandidateInput } from "./stock-count-calculator.js";

export type StockCountTypeValue = "FULL" | "CYCLE" | "CATEGORY" | "SPOT";
export type StockCountStatusValue = "IN_PROGRESS" | "SUBMITTED" | "APPROVED" | "CANCELLED";
export type StockCountLineStatusValue =
  "PENDING" | "COUNTED" | "RECOUNT_REQUIRED" | "SKIPPED" | "ADJUSTED";

export interface StockCountUnitOptionRecord {
  readonly unitId: string;
  readonly unitCode: string;
  readonly unitName: string;
  readonly allowsDecimal: boolean;
  readonly factorToBase: string;
  readonly isBaseUnit: boolean;
}

export interface StockCountEntryRecord {
  readonly id: string;
  readonly stockCountLineId: string;
  readonly attemptNumber: number;
  readonly unitId: string;
  readonly unitCode: string;
  readonly enteredQuantity: string;
  readonly conversionFactor: string;
  readonly countedBaseQuantity: string;
  readonly systemQuantityAtCount: string;
  readonly varianceBaseQuantity: string;
  readonly countedById: string;
  readonly countedByName: string | null;
  readonly notes: string | null;
  readonly createdAt: Date;
}

export interface StockCountLineRecord {
  readonly id: string;
  readonly stockCountId: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly categoryName: string | null;
  readonly baseUnitId: string;
  readonly baseUnitCode: string;
  readonly baseUnitAllowsDecimal: boolean;
  readonly status: StockCountLineStatusValue;
  readonly systemQuantitySnapshot: string;
  readonly liveQuantityOnHand: string;
  readonly unitCostSnapshot: string;
  readonly countedUnitId: string | null;
  readonly countedUnitCode: string | null;
  readonly enteredQuantity: string | null;
  readonly conversionFactor: string | null;
  readonly countedBaseQuantity: string | null;
  readonly varianceBaseQuantity: string | null;
  readonly recountCount: number;
  readonly recountReason: string | null;
  readonly countedById: string | null;
  readonly countedByName: string | null;
  readonly countedAt: Date | null;
  readonly notes: string | null;
  readonly availableUnits: readonly StockCountUnitOptionRecord[];
  readonly entries: readonly StockCountEntryRecord[];
}

export interface StockCountSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly countNumber: string;
  readonly countType: StockCountTypeValue;
  readonly status: StockCountStatusValue;
  readonly isBlind: boolean;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly title: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdByName: string | null;
  readonly submittedById: string | null;
  readonly submittedByName: string | null;
  readonly submittedAt: Date | null;
  readonly approvedById: string | null;
  readonly approvedByName: string | null;
  readonly approvedAt: Date | null;
  readonly approvalNotes: string | null;
  readonly cancelledById: string | null;
  readonly cancelledAt: Date | null;
  readonly cancelReason: string | null;
  readonly totalLines: number;
  readonly pendingLines: number;
  readonly countedLines: number;
  readonly recountLines: number;
  readonly skippedLines: number;
  readonly adjustedLines: number;
  readonly varianceLines: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StockCountSeedLineProduct {
  readonly productId: string;
  readonly baseUnitId: string;
  readonly systemQuantitySnapshot: string;
  readonly unitCostSnapshot: string;
}

export interface StockCountRepositoryPort {
  assertActiveBranchExists(branchId: string): Promise<void>;
  assertCategoryExists(categoryId: string): Promise<void>;
  listCycleCountCandidates(branchId: string): Promise<readonly CycleCountCandidateInput[]>;
  selectProductsForCountSession(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly countType: StockCountTypeValue;
    readonly categoryId?: string;
    readonly productIds?: readonly string[];
    readonly cycleCandidates?: readonly string[];
  }): Promise<readonly StockCountSeedLineProduct[]>;
  createStockCountWithLines(input: {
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
  }): Promise<StockCountSummaryRecord>;
  listStockCounts(filter: {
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
  }>;
  findStockCountSummaryById(stockCountId: string): Promise<StockCountSummaryRecord | null>;
  lockStockCountById(stockCountId: string): Promise<StockCountSummaryRecord | null>;
  listStockCountLines(input: {
    readonly stockCountId: string;
    readonly page: number;
    readonly limit: number;
    readonly search?: string;
    readonly status?: StockCountLineStatusValue;
    readonly onlyWithVariance: boolean;
  }): Promise<{
    readonly items: readonly StockCountLineRecord[];
    readonly totalItems: number;
  }>;
  listAllLinesForApproval(stockCountId: string): Promise<readonly StockCountLineRecord[]>;
  findLineForCount(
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
  } | null>;
  recordLineCountAndEntry(input: {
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
  }): Promise<StockCountLineRecord>;
  markPendingLinesSkipped(stockCountId: string): Promise<number>;
  markLineSkipped(stockCountLineId: string): Promise<void>;
  markLinesSkipped?(stockCountLineIds: readonly string[]): Promise<void>;
  markLinesForRecount(input: {
    readonly stockCountId: string;
    readonly lineIds: readonly string[];
    readonly reason: string;
  }): Promise<void>;
  markLineAdjusted(stockCountLineId: string): Promise<void>;
  markLinesAdjusted?(stockCountLineIds: readonly string[]): Promise<void>;
  updateStockCountStatus(input: {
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
  }): Promise<void>;
  findPlatformUserNamesByIds(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export const STOCK_COUNT_REPOSITORY_PORT = Symbol("STOCK_COUNT_REPOSITORY_PORT");
