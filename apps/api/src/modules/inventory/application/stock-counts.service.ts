import { Inject, Injectable, Optional } from "@nestjs/common";
import { compareDecimal, formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  IDEMPOTENCY_PORT,
  type IdempotencyPort,
  type IdempotentExecutionResult,
} from "../../../common/application/idempotency.port.js";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  hasBranchPermission,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  DEFAULT_MAKER_CHECKER_CONFIG,
  requiresStockCountMakerChecker,
} from "../../settings/domain/internal-controls-config.js";
import {
  INVENTORY_REPOSITORY_PORT,
  type InventoryRepositoryPort,
} from "../domain/inventory.repository.js";
import { convertToBaseQuantity } from "../domain/inventory-math.js";
import {
  computeCountLineVariance,
  parseCountedUnitQuantity,
  rankCycleCountCandidates,
  type RankedCycleCountCandidate,
} from "../domain/stock-count-calculator.js";
import {
  STOCK_COUNT_REPOSITORY_PORT,
  type StockCountLineRecord,
  type StockCountLineStatusValue,
  type StockCountRepositoryPort,
  type StockCountStatusValue,
  type StockCountSummaryRecord,
  type StockCountTypeValue,
  type StockCountUnitOptionRecord,
} from "../domain/stock-count.repository.js";
import { InventoryFacade } from "./inventory.facade.js";

export interface StockCountSummaryResponsePayload {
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
  readonly blindMasked: boolean;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly title: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdByName: string | null;
  readonly submittedById: string | null;
  readonly submittedByName: string | null;
  readonly submittedAt: string | null;
  readonly approvedById: string | null;
  readonly approvedByName: string | null;
  readonly approvedAt: string | null;
  readonly approvalNotes: string | null;
  readonly cancelledById: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly totalLines: number;
  readonly pendingLines: number;
  readonly countedLines: number;
  readonly recountLines: number;
  readonly skippedLines: number;
  readonly adjustedLines: number;
  readonly varianceLines: number | null;
  readonly makerCheckerBlocked: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StockCountEntryResponsePayload {
  readonly id: string;
  readonly attemptNumber: number;
  readonly unitId: string;
  readonly unitCode: string;
  readonly enteredQuantity: string;
  readonly conversionFactor: string;
  readonly countedBaseQuantity: string;
  readonly systemQuantityAtCount: string | null;
  readonly varianceBaseQuantity: string | null;
  readonly countedById: string;
  readonly countedByName: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface StockCountLineResponsePayload {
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
  readonly systemQuantitySnapshot: string | null;
  readonly liveQuantityOnHand: string | null;
  readonly hasStockChangedSinceCount: boolean;
  readonly unitCostSnapshot: string | null;
  readonly countedUnitId: string | null;
  readonly countedUnitCode: string | null;
  readonly enteredQuantity: string | null;
  readonly conversionFactor: string | null;
  readonly countedBaseQuantity: string | null;
  readonly varianceBaseQuantity: string | null;
  readonly varianceValue: string | null;
  readonly recountCount: number;
  readonly recountReason: string | null;
  readonly countedById: string | null;
  readonly countedByName: string | null;
  readonly countedAt: string | null;
  readonly notes: string | null;
  readonly availableUnits: readonly StockCountUnitOptionRecord[];
  readonly entries: readonly StockCountEntryResponsePayload[];
}

function shouldMaskBlindValues(
  principal: StaffTenantContext,
  summary: StockCountSummaryRecord,
): boolean {
  if (!summary.isBlind) {
    return false;
  }
  const isReviewer =
    hasBranchPermission(principal, summary.branchId, "inventory.count.manage") ||
    hasBranchPermission(principal, summary.branchId, "inventory.adjust.approve");
  return summary.status === "IN_PROGRESS" || (!isReviewer && summary.status === "SUBMITTED");
}

function serializeSummary(
  summary: StockCountSummaryRecord,
  blindMasked: boolean,
  makerCheckerBlocked = false,
): StockCountSummaryResponsePayload {
  return {
    id: summary.id,
    tenantId: summary.tenantId,
    branchId: summary.branchId,
    branchCode: summary.branchCode,
    branchName: summary.branchName,
    branchNameSecondary: summary.branchNameSecondary,
    countNumber: summary.countNumber,
    countType: summary.countType,
    status: summary.status,
    isBlind: summary.isBlind,
    blindMasked,
    categoryId: summary.categoryId,
    categoryName: summary.categoryName,
    title: summary.title,
    notes: summary.notes,
    createdById: summary.createdById,
    createdByName: summary.createdByName,
    submittedById: summary.submittedById,
    submittedByName: summary.submittedByName,
    submittedAt: summary.submittedAt ? summary.submittedAt.toISOString() : null,
    approvedById: summary.approvedById,
    approvedByName: summary.approvedByName,
    approvedAt: summary.approvedAt ? summary.approvedAt.toISOString() : null,
    approvalNotes: summary.approvalNotes,
    cancelledById: summary.cancelledById,
    cancelledAt: summary.cancelledAt ? summary.cancelledAt.toISOString() : null,
    cancelReason: summary.cancelReason,
    totalLines: summary.totalLines,
    pendingLines: summary.pendingLines,
    countedLines: summary.countedLines,
    recountLines: summary.recountLines,
    skippedLines: summary.skippedLines,
    adjustedLines: summary.adjustedLines,
    varianceLines: blindMasked ? null : summary.varianceLines,
    makerCheckerBlocked,
    createdAt: summary.createdAt.toISOString(),
    updatedAt: summary.updatedAt.toISOString(),
  };
}

function serializeLine(
  line: StockCountLineRecord,
  blindMasked: boolean,
): StockCountLineResponsePayload {
  let varianceValue: string | null = null;
  if (!blindMasked && line.countedBaseQuantity !== null) {
    varianceValue = computeCountLineVariance({
      countedBaseQuantity: line.countedBaseQuantity,
      systemQuantitySnapshot: line.systemQuantitySnapshot,
      unitCostSnapshot: line.unitCostSnapshot,
    }).varianceValue;
  }

  const stockChanged =
    !blindMasked && compareDecimal(line.liveQuantityOnHand, line.systemQuantitySnapshot) !== 0;

  return {
    id: line.id,
    stockCountId: line.stockCountId,
    productId: line.productId,
    sku: line.sku,
    productName: line.productName,
    productNameSecondary: line.productNameSecondary,
    categoryName: line.categoryName,
    baseUnitId: line.baseUnitId,
    baseUnitCode: line.baseUnitCode,
    baseUnitAllowsDecimal: line.baseUnitAllowsDecimal,
    status: line.status,
    systemQuantitySnapshot: blindMasked ? null : line.systemQuantitySnapshot,
    liveQuantityOnHand: blindMasked ? null : line.liveQuantityOnHand,
    hasStockChangedSinceCount: stockChanged,
    unitCostSnapshot: blindMasked ? null : line.unitCostSnapshot,
    countedUnitId: line.countedUnitId,
    countedUnitCode: line.countedUnitCode,
    enteredQuantity: line.enteredQuantity,
    conversionFactor: line.conversionFactor,
    countedBaseQuantity: line.countedBaseQuantity,
    varianceBaseQuantity: blindMasked ? null : line.varianceBaseQuantity,
    varianceValue: blindMasked ? null : varianceValue,
    recountCount: line.recountCount,
    recountReason: line.recountReason,
    countedById: line.countedById,
    countedByName: line.countedByName,
    countedAt: line.countedAt ? line.countedAt.toISOString() : null,
    notes: line.notes,
    availableUnits: line.availableUnits,
    entries: line.entries.map((entry) => ({
      id: entry.id,
      attemptNumber: entry.attemptNumber,
      unitId: entry.unitId,
      unitCode: entry.unitCode,
      enteredQuantity: entry.enteredQuantity,
      conversionFactor: entry.conversionFactor,
      countedBaseQuantity: entry.countedBaseQuantity,
      systemQuantityAtCount: blindMasked ? null : entry.systemQuantityAtCount,
      varianceBaseQuantity: blindMasked ? null : entry.varianceBaseQuantity,
      countedById: entry.countedById,
      countedByName: entry.countedByName,
      notes: entry.notes,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

@Injectable()
export class StockCountsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(STOCK_COUNT_REPOSITORY_PORT) private readonly stockCountRepo: StockCountRepositoryPort,
    @Inject(INVENTORY_REPOSITORY_PORT) private readonly inventoryRepo: InventoryRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  private async isMakerCheckerEnforcedInCurrentTx(): Promise<boolean> {
    if (!this.settingsFacade) {
      return requiresStockCountMakerChecker(DEFAULT_MAKER_CHECKER_CONFIG);
    }
    const config = await this.settingsFacade.getMakerCheckerConfigInCurrentTx();
    return requiresStockCountMakerChecker(config);
  }

  private computeMakerCheckerBlocked(
    summary: StockCountSummaryRecord,
    actorId: string,
    enforceMakerChecker: boolean,
  ): boolean {
    return (
      enforceMakerChecker &&
      summary.status === "SUBMITTED" &&
      (summary.createdById === actorId || summary.submittedById === actorId)
    );
  }

  async getSuggestions(
    principal: StaffTenantContext,
    query: { readonly branchId: string; readonly limit: number },
  ): Promise<readonly RankedCycleCountCandidate[]> {
    assertBranchAccess(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.stockCountRepo.assertActiveBranchExists(query.branchId);
      const raw = await this.stockCountRepo.listCycleCountCandidates(query.branchId);
      return rankCycleCountCandidates(raw, query.limit);
    });
  }

  async listStockCounts(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly status?: StockCountStatusValue;
      readonly countType?: StockCountTypeValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const [result, enforceMakerChecker] = await Promise.all([
        this.stockCountRepo.listStockCounts({
          page: query.page,
          limit: query.limit,
          sortOrder: query.sortOrder,
          ...branchScope,
          status: query.status,
          countType: query.countType,
          search: query.search,
        }),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      return {
        data: result.items.map((item) =>
          serializeSummary(
            item,
            shouldMaskBlindValues(principal, item),
            this.computeMakerCheckerBlocked(item, principal.actorId, enforceMakerChecker),
          ),
        ),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async createStockCount(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly countType: StockCountTypeValue;
      readonly isBlind?: boolean;
      readonly categoryId?: string;
      readonly productIds?: readonly string[];
      readonly cycleLimit?: number;
      readonly title?: string | null;
      readonly notes?: string | null;
    },
  ): Promise<IdempotentExecutionResult<StockCountSummaryResponsePayload>> {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/stock-counts",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          await this.stockCountRepo.assertActiveBranchExists(input.branchId);

          if (input.countType === "CATEGORY") {
            if (!input.categoryId) {
              throw new ValidationDomainError(
                "categoryId is required when creating a CATEGORY stock count.",
                "CATEGORY_REQUIRED",
              );
            }
            await this.stockCountRepo.assertCategoryExists(input.categoryId);
          }

          let cycleCandidates: readonly string[] | undefined;
          if (input.countType === "CYCLE" && (!input.productIds || input.productIds.length === 0)) {
            const rawCandidates = await this.stockCountRepo.listCycleCountCandidates(
              input.branchId,
            );
            const ranked = rankCycleCountCandidates(rawCandidates, input.cycleLimit ?? 50);
            cycleCandidates = ranked.map((r) => r.productId);
          }

          const lines = await this.stockCountRepo.selectProductsForCountSession({
            tenantId: principal.tenantId,
            branchId: input.branchId,
            countType: input.countType,
            categoryId: input.categoryId,
            productIds: input.productIds,
            cycleCandidates,
          });

          const countNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "STOCK_COUNT",
            input.branchId,
          );

          const summary = await this.stockCountRepo.createStockCountWithLines({
            id: uuidv7(),
            tenantId: principal.tenantId,
            branchId: input.branchId,
            countNumber,
            countType: input.countType,
            isBlind: input.isBlind ?? true,
            categoryId: input.countType === "CATEGORY" ? (input.categoryId ?? null) : null,
            title: input.title?.trim() ? input.title.trim() : null,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            createdById: principal.actorId,
            lines,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "STOCK_COUNT_CREATED",
            entityType: "STOCK_COUNT",
            entityId: summary.id,
            newValues: {
              countNumber: summary.countNumber,
              branchId: summary.branchId,
              countType: summary.countType,
              isBlind: summary.isBlind,
              totalLines: summary.totalLines,
            },
            requestId: principal.requestId,
          });

          return serializeSummary(summary, shouldMaskBlindValues(principal, summary));
        },
      }),
    );
  }

  async getStockCountDetail(
    principal: StaffTenantContext,
    stockCountId: string,
  ): Promise<StockCountSummaryResponsePayload> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const [summary, enforceMakerChecker] = await Promise.all([
        this.requireAccessibleSummary(principal, stockCountId),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      return serializeSummary(
        summary,
        shouldMaskBlindValues(principal, summary),
        this.computeMakerCheckerBlocked(summary, principal.actorId, enforceMakerChecker),
      );
    });
  }

  async listStockCountLines(
    principal: StaffTenantContext,
    stockCountId: string,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly search?: string;
      readonly status?: StockCountLineStatusValue;
      readonly onlyWithVariance: boolean;
    },
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.requireAccessibleSummary(principal, stockCountId);
      const blindMasked = shouldMaskBlindValues(principal, summary);
      const result = await this.stockCountRepo.listStockCountLines({
        stockCountId,
        page: query.page,
        limit: query.limit,
        search: query.search,
        status: query.status,
        onlyWithVariance: blindMasked ? false : query.onlyWithVariance,
      });

      return {
        data: result.items.map((line) => serializeLine(line, blindMasked)),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async recordLineCount(
    principal: StaffTenantContext,
    stockCountId: string,
    lineId: string,
    input: {
      readonly unitId?: string;
      readonly enteredQuantity: string;
      readonly notes?: string | null;
    },
  ): Promise<StockCountLineResponsePayload> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.stockCountRepo.lockStockCountById(stockCountId);
      if (!summary) {
        throw new NotFoundDomainError(
          `Stock count "${stockCountId}" was not found.`,
          "STOCK_COUNT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, summary.branchId);

      if (summary.status !== "IN_PROGRESS") {
        throw new ConflictDomainError(
          `Cannot record counts when session "${summary.countNumber}" is ${summary.status}.`,
          "STOCK_COUNT_NOT_IN_PROGRESS",
        );
      }

      const line = await this.stockCountRepo.findLineForCount(stockCountId, lineId);
      if (!line) {
        throw new NotFoundDomainError(
          `Stock count line "${lineId}" was not found.`,
          "STOCK_COUNT_LINE_NOT_FOUND",
        );
      }
      if (line.status === "SKIPPED" || line.status === "ADJUSTED") {
        throw new ConflictDomainError(
          `Cannot count line "${lineId}" while status is ${line.status}.`,
          "STOCK_COUNT_LINE_LOCKED",
        );
      }

      const unitResolution = await this.inventoryRepo.resolveProductUnit(
        line.productId,
        input.unitId,
      );
      const enteredQtyDec = parseCountedUnitQuantity(
        input.enteredQuantity,
        unitResolution.selectedUnitAllowsDecimal,
        "enteredQuantity",
      );
      const countedBaseDec = convertToBaseQuantity(enteredQtyDec, unitResolution.factorToBase);
      const countedBaseQuantity = formatBaseQuantity(countedBaseDec);

      const snapshotVariance = computeCountLineVariance({
        countedBaseQuantity,
        systemQuantitySnapshot: line.systemQuantitySnapshot,
        unitCostSnapshot: line.unitCostSnapshot,
      });
      const entryVariance = computeCountLineVariance({
        countedBaseQuantity,
        systemQuantitySnapshot: line.liveQuantityOnHand,
        unitCostSnapshot: line.unitCostSnapshot,
      });

      const countedAt = new Date();
      const updatedLine = await this.stockCountRepo.recordLineCountAndEntry({
        tenantId: principal.tenantId,
        stockCountId,
        stockCountLineId: line.lineId,
        attemptNumber: line.nextAttemptNumber,
        unitId: unitResolution.selectedUnitId,
        enteredQuantity: enteredQtyDec.toFixed(4),
        conversionFactor: toDecimal(unitResolution.factorToBase).toFixed(6),
        countedBaseQuantity,
        systemQuantityAtCount: line.liveQuantityOnHand,
        varianceBaseQuantity: entryVariance.varianceBaseQuantity,
        countedById: principal.actorId,
        countedAt,
        notes: input.notes?.trim() ? input.notes.trim() : null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STOCK_COUNT_LINE_COUNTED",
        entityType: "STOCK_COUNT",
        entityId: stockCountId,
        newValues: {
          lineId: line.lineId,
          productId: line.productId,
          attemptNumber: line.nextAttemptNumber,
          unitId: unitResolution.selectedUnitId,
          enteredQuantity: enteredQtyDec.toFixed(4),
          countedBaseQuantity,
          varianceBaseQuantity: entryVariance.varianceBaseQuantity,
          snapshotVarianceBaseQuantity: snapshotVariance.varianceBaseQuantity,
        },
        requestId: principal.requestId,
      });

      return serializeLine(updatedLine, shouldMaskBlindValues(principal, summary));
    });
  }

  async submitStockCount(
    principal: StaffTenantContext,
    stockCountId: string,
    input: { readonly skipUncounted?: boolean },
  ): Promise<StockCountSummaryResponsePayload> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.stockCountRepo.lockStockCountById(stockCountId);
      if (!summary) {
        throw new NotFoundDomainError(
          `Stock count "${stockCountId}" was not found.`,
          "STOCK_COUNT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, summary.branchId);

      if (summary.status !== "IN_PROGRESS") {
        throw new ConflictDomainError(
          `Stock count "${summary.countNumber}" is ${summary.status} and cannot be submitted.`,
          "STOCK_COUNT_NOT_IN_PROGRESS",
        );
      }
      if (summary.recountLines > 0) {
        throw new ValidationDomainError(
          `${summary.recountLines} line(s) require a recount before submitting.`,
          "STOCK_COUNT_RECOUNT_PENDING",
        );
      }
      if (summary.pendingLines > 0) {
        if (!input.skipUncounted) {
          throw new ValidationDomainError(
            `${summary.pendingLines} pending line(s) have not been counted yet.`,
            "STOCK_COUNT_UNCOUNTED_LINES",
          );
        }
        if (!hasBranchPermission(principal, summary.branchId, "inventory.count.manage")) {
          throw new ForbiddenDomainError(
            "Only a manager with inventory.count.manage can submit with skipped uncounted lines.",
            "FORBIDDEN_SKIP_UNCOUNTED_LINES",
          );
        }
        await this.stockCountRepo.markPendingLinesSkipped(stockCountId);
      }

      if (summary.countedLines === 0) {
        throw new ValidationDomainError(
          "At least one line must be counted before submitting.",
          "STOCK_COUNT_NO_COUNTED_LINES",
        );
      }

      const submittedAt = new Date();
      await this.stockCountRepo.updateStockCountStatus({
        stockCountId,
        status: "SUBMITTED",
        submittedById: principal.actorId,
        submittedAt,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STOCK_COUNT_SUBMITTED",
        entityType: "STOCK_COUNT",
        entityId: stockCountId,
        newValues: {
          countNumber: summary.countNumber,
          countedLines: summary.countedLines,
          skippedPendingLines: input.skipUncounted ? summary.pendingLines : 0,
        },
        requestId: principal.requestId,
      });

      const [refreshed, enforceMakerChecker] = await Promise.all([
        this.stockCountRepo.findStockCountSummaryById(stockCountId),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      if (!refreshed) {
        throw new NotFoundDomainError("Stock count not found.", "STOCK_COUNT_NOT_FOUND");
      }
      return serializeSummary(
        refreshed,
        shouldMaskBlindValues(principal, refreshed),
        this.computeMakerCheckerBlocked(refreshed, principal.actorId, enforceMakerChecker),
      );
    });
  }

  async requestRecount(
    principal: StaffTenantContext,
    stockCountId: string,
    input: { readonly lineIds: readonly string[]; readonly reason: string },
  ): Promise<StockCountSummaryResponsePayload> {
    const trimmedReason = input.reason.trim();
    if (!trimmedReason) {
      throw new ValidationDomainError(
        "A reason is required when requesting a recount.",
        "RECOUNT_REASON_REQUIRED",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.stockCountRepo.lockStockCountById(stockCountId);
      if (!summary) {
        throw new NotFoundDomainError(
          `Stock count "${stockCountId}" was not found.`,
          "STOCK_COUNT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, summary.branchId);

      if (summary.status !== "IN_PROGRESS" && summary.status !== "SUBMITTED") {
        throw new ConflictDomainError(
          `Cannot request recount while stock count "${summary.countNumber}" is ${summary.status}.`,
          "STOCK_COUNT_LOCKED",
        );
      }

      await this.stockCountRepo.markLinesForRecount({
        stockCountId,
        lineIds: input.lineIds,
        reason: trimmedReason,
      });

      await this.stockCountRepo.updateStockCountStatus({
        stockCountId,
        status: "IN_PROGRESS",
        submittedById: null,
        submittedAt: null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STOCK_COUNT_RECOUNT_REQUESTED",
        entityType: "STOCK_COUNT",
        entityId: stockCountId,
        newValues: {
          lineIds: input.lineIds,
          reason: trimmedReason,
        },
        requestId: principal.requestId,
      });

      const [refreshed, enforceMakerChecker] = await Promise.all([
        this.stockCountRepo.findStockCountSummaryById(stockCountId),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      if (!refreshed) {
        throw new NotFoundDomainError("Stock count not found.", "STOCK_COUNT_NOT_FOUND");
      }
      return serializeSummary(
        refreshed,
        shouldMaskBlindValues(principal, refreshed),
        this.computeMakerCheckerBlocked(refreshed, principal.actorId, enforceMakerChecker),
      );
    });
  }

  async approveStockCount(
    principal: StaffTenantContext,
    idempotencyKey: string,
    stockCountId: string,
    input: {
      readonly notes?: string | null;
      readonly skipLineIds?: readonly string[];
    },
  ): Promise<IdempotentExecutionResult<StockCountSummaryResponsePayload>> {
    return this.unitOfWork.runInTenantTransaction(
      principal,
      () =>
        this.idempotencyPort.executeIdempotent({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          endpoint: `POST /api/v1/stock-counts/${stockCountId}/approve`,
          idempotencyKey,
          payload: { stockCountId, ...input },
          successStatusCode: 200,
          work: async () => {
            const summary = await this.stockCountRepo.lockStockCountById(stockCountId);
            if (!summary) {
              throw new NotFoundDomainError(
                `Stock count "${stockCountId}" was not found.`,
                "STOCK_COUNT_NOT_FOUND",
              );
            }
            assertBranchAccess(principal, summary.branchId);

            if (summary.status !== "SUBMITTED") {
              throw new ConflictDomainError(
                `Stock count "${summary.countNumber}" must be SUBMITTED before approval (current: ${summary.status}).`,
                "STOCK_COUNT_NOT_SUBMITTED",
              );
            }

            if (
              (await this.isMakerCheckerEnforcedInCurrentTx()) &&
              (summary.createdById === principal.actorId ||
                summary.submittedById === principal.actorId)
            ) {
              throw new ForbiddenDomainError(
                "Maker-checker control requires a different authorized approver than the staff member who created or submitted this stock count.",
                "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
              );
            }

            const allLines = await this.stockCountRepo.listAllLinesForApproval(stockCountId);
            const skipSet = new Set(input.skipLineIds ?? []);
            const now = new Date();
            const createdAdjustmentIds: string[] = [];

            for (const line of allLines) {
              if (line.status === "RECOUNT_REQUIRED") {
                throw new ValidationDomainError(
                  `Line "${line.sku}" still requires recounting before approval.`,
                  "STOCK_COUNT_RECOUNT_PENDING",
                );
              }
            }

            const varianceAdjustments: Array<{
              readonly line: (typeof allLines)[number];
              readonly adjustmentId: string;
            }> = [];
            const linesToSkip: string[] = [];

            for (const line of allLines) {
              if (line.status === "SKIPPED" || line.status === "PENDING") {
                if (line.status === "PENDING") {
                  linesToSkip.push(line.id);
                }
                continue;
              }
              if (skipSet.has(line.id)) {
                linesToSkip.push(line.id);
                continue;
              }
              if (line.status !== "COUNTED" || line.varianceBaseQuantity === null) {
                continue;
              }
              if (compareDecimal(line.varianceBaseQuantity, "0") === 0) {
                continue;
              }

              varianceAdjustments.push({ line, adjustmentId: uuidv7() });
            }

            if (linesToSkip.length > 0) {
              if (this.stockCountRepo.markLinesSkipped) {
                await this.stockCountRepo.markLinesSkipped(linesToSkip);
              } else {
                for (const skipId of linesToSkip) {
                  await this.stockCountRepo.markLineSkipped(skipId);
                }
              }
            }

            // Deterministic lock order: inventory/products (productId ASC) before number_sequences
            varianceAdjustments.sort((a, b) => a.line.productId.localeCompare(b.line.productId));

            const allowNegativeStock =
              varianceAdjustments.length > 0 && this.inventoryRepo.isNegativeStockAllowed
                ? await this.inventoryRepo.isNegativeStockAllowed()
                : undefined;

            // Pass 1: apply all stock movements before allocating sequence numbers
            const movementUnitCostByAdjustmentId = new Map<string, string>();
            for (const { line, adjustmentId } of varianceAdjustments) {
              const movementRes = await this.inventoryFacade.applyStockMovementInCurrentTx({
                tenantId: principal.tenantId,
                branchId: summary.branchId,
                productId: line.productId,
                movementType: "ADJUSTMENT",
                quantityDelta: line.varianceBaseQuantity!,
                unitCost: line.unitCostSnapshot,
                updateWac: false,
                ...(allowNegativeStock !== undefined ? { allowNegativeStock } : {}),
                referenceType: "STOCK_ADJUSTMENT",
                referenceId: adjustmentId,
                actorId: principal.actorId,
              });
              movementUnitCostByAdjustmentId.set(
                adjustmentId,
                movementRes?.movement?.unitCost ?? line.unitCostSnapshot,
              );
            }

            const glPostings: Array<{
              readonly adjustmentId: string;
              readonly adjustmentNumber: string;
              readonly quantityDelta: string;
              readonly unitCost: string;
            }> = [];

            // Pass 2: allocate ADJUSTMENT numbers, create adjustment rows, and mark lines adjusted
            if (
              varianceAdjustments.length > 0 &&
              this.inventoryRepo.createManyStockAdjustments &&
              this.stockCountRepo.markLinesAdjusted
            ) {
              const adjustmentRows: Array<{
                readonly id: string;
                readonly tenantId: string;
                readonly branchId: string;
                readonly productId: string;
                readonly unitId: string | null;
                readonly stockCountId: string;
                readonly stockCountLineId: string;
                readonly adjustmentNumber: string;
                readonly reasonCode: "COUNT_CORRECTION";
                readonly status: "APPROVED";
                readonly enteredQuantity: null;
                readonly conversionFactor: null;
                readonly quantityDelta: string;
                readonly unitCost: string | null;
                readonly notes: string;
                readonly approvedById: string;
                readonly approvedAt: Date;
                readonly createdById: string;
              }> = [];
              const adjustedLineIds: string[] = [];

              for (const { line, adjustmentId } of varianceAdjustments) {
                const isInbound = compareDecimal(line.varianceBaseQuantity!, "0") > 0;
                const adjustmentNumber = await this.numberSequencePort.nextSequenceNumber(
                  principal.tenantId,
                  "ADJUSTMENT",
                  summary.branchId,
                );
                adjustmentRows.push({
                  id: adjustmentId,
                  tenantId: principal.tenantId,
                  branchId: summary.branchId,
                  productId: line.productId,
                  unitId: null,
                  stockCountId,
                  stockCountLineId: line.id,
                  adjustmentNumber,
                  reasonCode: "COUNT_CORRECTION",
                  status: "APPROVED",
                  enteredQuantity: null,
                  conversionFactor: null,
                  quantityDelta: line.varianceBaseQuantity!,
                  unitCost: isInbound ? line.unitCostSnapshot : null,
                  notes:
                    line.notes ??
                    (input.notes?.trim()
                      ? input.notes.trim()
                      : `Physical count variance from ${summary.countNumber}`),
                  approvedById: principal.actorId,
                  approvedAt: now,
                  createdById: line.countedById ?? principal.actorId,
                });
                adjustedLineIds.push(line.id);
                createdAdjustmentIds.push(adjustmentId);
                glPostings.push({
                  adjustmentId,
                  adjustmentNumber,
                  quantityDelta: line.varianceBaseQuantity!,
                  unitCost:
                    movementUnitCostByAdjustmentId.get(adjustmentId) ?? line.unitCostSnapshot,
                });
              }

              await this.inventoryRepo.createManyStockAdjustments(adjustmentRows);
              await this.stockCountRepo.markLinesAdjusted(adjustedLineIds);
            } else {
              for (const { line, adjustmentId } of varianceAdjustments) {
                const isInbound = compareDecimal(line.varianceBaseQuantity!, "0") > 0;
                const adjustmentNumber = await this.numberSequencePort.nextSequenceNumber(
                  principal.tenantId,
                  "ADJUSTMENT",
                  summary.branchId,
                );

                await this.inventoryRepo.createStockAdjustment({
                  id: adjustmentId,
                  tenantId: principal.tenantId,
                  branchId: summary.branchId,
                  productId: line.productId,
                  unitId: null,
                  stockCountId,
                  stockCountLineId: line.id,
                  adjustmentNumber,
                  reasonCode: "COUNT_CORRECTION",
                  status: "APPROVED",
                  enteredQuantity: null,
                  conversionFactor: null,
                  quantityDelta: line.varianceBaseQuantity!,
                  unitCost: isInbound ? line.unitCostSnapshot : null,
                  notes:
                    line.notes ??
                    (input.notes?.trim()
                      ? input.notes.trim()
                      : `Physical count variance from ${summary.countNumber}`),
                  approvedById: principal.actorId,
                  approvedAt: now,
                  createdById: line.countedById ?? principal.actorId,
                });

                await this.stockCountRepo.markLineAdjusted(line.id);
                createdAdjustmentIds.push(adjustmentId);
                glPostings.push({
                  adjustmentId,
                  adjustmentNumber,
                  quantityDelta: line.varianceBaseQuantity!,
                  unitCost:
                    movementUnitCostByAdjustmentId.get(adjustmentId) ?? line.unitCostSnapshot,
                });
              }
            }

            for (const glPost of glPostings) {
              await this.accountingFacade?.postStockAdjustmentInCurrentTx({
                tenantId: principal.tenantId,
                branchId: summary.branchId,
                actorId: principal.actorId,
                requestId: principal.requestId,
                adjustmentId: glPost.adjustmentId,
                adjustmentNumber: glPost.adjustmentNumber,
                reasonCode: "COUNT_CORRECTION",
                quantityDelta: glPost.quantityDelta,
                unitCost: glPost.unitCost,
                entryDate: now,
              });
            }

            await this.stockCountRepo.updateStockCountStatus({
              stockCountId,
              status: "APPROVED",
              approvedById: principal.actorId,
              approvedAt: now,
              approvalNotes: input.notes?.trim() ? input.notes.trim() : null,
            });

            await this.auditLogsFacade.recordInCurrentTx({
              tenantId: principal.tenantId,
              actorId: principal.actorId,
              actorType: "STAFF",
              action: "STOCK_COUNT_APPROVED",
              entityType: "STOCK_COUNT",
              entityId: stockCountId,
              newValues: {
                countNumber: summary.countNumber,
                adjustmentCount: createdAdjustmentIds.length,
                adjustmentIds: createdAdjustmentIds,
              },
              requestId: principal.requestId,
            });

            const refreshed = await this.stockCountRepo.findStockCountSummaryById(stockCountId);
            if (!refreshed) {
              throw new NotFoundDomainError("Stock count not found.", "STOCK_COUNT_NOT_FOUND");
            }
            return serializeSummary(refreshed, false);
          },
        }),
      { timeoutMs: 60_000 },
    );
  }

  async cancelStockCount(
    principal: StaffTenantContext,
    stockCountId: string,
    reason: string,
  ): Promise<StockCountSummaryResponsePayload> {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new ValidationDomainError(
        "A cancellation reason is required when cancelling a stock count.",
        "CANCEL_REASON_REQUIRED",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const summary = await this.stockCountRepo.lockStockCountById(stockCountId);
      if (!summary) {
        throw new NotFoundDomainError(
          `Stock count "${stockCountId}" was not found.`,
          "STOCK_COUNT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, summary.branchId);

      if (summary.status !== "IN_PROGRESS" && summary.status !== "SUBMITTED") {
        throw new ConflictDomainError(
          `Cannot cancel stock count "${summary.countNumber}" with status ${summary.status}.`,
          "STOCK_COUNT_LOCKED",
        );
      }

      await this.stockCountRepo.updateStockCountStatus({
        stockCountId,
        status: "CANCELLED",
        cancelledById: principal.actorId,
        cancelledAt: new Date(),
        cancelReason: trimmedReason,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STOCK_COUNT_CANCELLED",
        entityType: "STOCK_COUNT",
        entityId: stockCountId,
        oldValues: { status: summary.status },
        newValues: {
          status: "CANCELLED",
          cancelReason: trimmedReason,
        },
        requestId: principal.requestId,
      });

      const [refreshed, enforceMakerChecker] = await Promise.all([
        this.stockCountRepo.findStockCountSummaryById(stockCountId),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      if (!refreshed) {
        throw new NotFoundDomainError("Stock count not found.", "STOCK_COUNT_NOT_FOUND");
      }
      return serializeSummary(
        refreshed,
        shouldMaskBlindValues(principal, refreshed),
        this.computeMakerCheckerBlocked(refreshed, principal.actorId, enforceMakerChecker),
      );
    });
  }

  private async requireAccessibleSummary(
    principal: StaffTenantContext,
    stockCountId: string,
  ): Promise<StockCountSummaryRecord> {
    const summary = await this.stockCountRepo.findStockCountSummaryById(stockCountId);
    if (!summary) {
      throw new NotFoundDomainError(
        `Stock count "${stockCountId}" was not found.`,
        "STOCK_COUNT_NOT_FOUND",
      );
    }
    assertBranchAccess(principal, summary.branchId);
    return summary;
  }
}
