import { Inject, Injectable } from "@nestjs/common";
import {
  addMoney,
  compareDecimal,
  roundMoney,
  roundQuantity,
  subtractMoney,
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
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  allocateFifoPointLots,
  computeBackedLotRemainingPoints,
  type LoyaltyRuleTypeValue,
  resolveEffectiveMaxRedeemPercent,
} from "../domain/loyalty-calculator.js";
import {
  LOYALTY_REPOSITORY_PORT,
  type LoyaltyProgramRecord,
  type LoyaltyRepositoryPort,
  type LoyaltyRuleRecord,
  type LoyaltyTransactionRecord,
} from "../domain/loyalty.repository.js";
import { LoyaltyFacade } from "./loyalty.facade.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SerializedLoyaltyProgram {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly pointsCurrencyRatio: string;
  readonly expiryDays: number | null;
  readonly allowNegativeClawback: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedLoyaltyRule {
  readonly id: string;
  readonly programId: string;
  readonly ruleType: LoyaltyRuleTypeValue;
  readonly minEligibleAmount: string;
  readonly pointsPerUnit: string;
  readonly maxRedeemPercent: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedLoyaltyTransaction {
  readonly id: string;
  readonly accountId: string;
  readonly customerId: string;
  readonly txType: string;
  readonly pointsDelta: string;
  readonly balanceAfter: string;
  readonly referenceType: string;
  readonly referenceId: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface SerializedCustomerLoyaltySummary {
  readonly customerId: string;
  readonly customerName: string;
  readonly programActive: boolean;
  readonly pointsCurrencyRatio: string;
  readonly maxRedeemPercent: string;
  readonly currentBalance: string;
  readonly lifetimeEarned: string;
  readonly lifetimeRedeemed: string;
  readonly transactions: ReadonlyArray<SerializedLoyaltyTransaction>;
  readonly meta: ReturnType<typeof buildPaginationMeta>;
}

function serializeProgram(row: LoyaltyProgramRecord): SerializedLoyaltyProgram {
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    pointsCurrencyRatio: row.pointsCurrencyRatio,
    expiryDays: row.expiryDays,
    allowNegativeClawback: row.allowNegativeClawback,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeRule(row: LoyaltyRuleRecord): SerializedLoyaltyRule {
  return {
    id: row.id,
    programId: row.programId,
    ruleType: row.ruleType,
    minEligibleAmount: row.minEligibleAmount,
    pointsPerUnit: row.pointsPerUnit,
    maxRedeemPercent: row.maxRedeemPercent,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeTx(row: LoyaltyTransactionRecord): SerializedLoyaltyTransaction {
  return {
    id: row.id,
    accountId: row.accountId,
    customerId: row.customerId,
    txType: row.txType,
    pointsDelta: row.pointsDelta,
    balanceAfter: row.balanceAfter,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class LoyaltyService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(LOYALTY_REPOSITORY_PORT) private readonly loyaltyRepo: LoyaltyRepositoryPort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly loyaltyFacade: LoyaltyFacade,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  async getActiveProgram(principal: StaffTenantContext): Promise<{
    readonly program: SerializedLoyaltyProgram | null;
    readonly rules: readonly SerializedLoyaltyRule[];
  }> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const program = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
      if (!program) {
        return { program: null, rules: [] };
      }
      const rules = await this.loyaltyRepo.listRules(principal.tenantId, program.id);
      return {
        program: serializeProgram(program),
        rules: rules.map(serializeRule),
      };
    });
  }

  async upsertProgram(
    principal: StaffTenantContext,
    input: {
      readonly name: string;
      readonly isActive: boolean;
      readonly pointsCurrencyRatio: string;
      readonly expiryDays: number | null;
      readonly allowNegativeClawback: boolean;
    },
  ): Promise<SerializedLoyaltyProgram> {
    if (toDecimal(input.pointsCurrencyRatio).lte(0)) {
      throw new ValidationDomainError(
        "pointsCurrencyRatio must be greater than zero.",
        "INVALID_LOYALTY_RATIO",
      );
    }
    if (input.expiryDays !== null && input.expiryDays <= 0) {
      throw new ValidationDomainError(
        "expiryDays must be positive when specified.",
        "INVALID_EXPIRY_DAYS",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const previous = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
      const saved = await this.loyaltyRepo.upsertActiveProgram({
        id: uuidv7(),
        tenantId: principal.tenantId,
        name: input.name,
        isActive: input.isActive,
        pointsCurrencyRatio: roundQuantity(input.pointsCurrencyRatio, 4),
        expiryDays: input.expiryDays,
        allowNegativeClawback: input.allowNegativeClawback,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "LOYALTY_PROGRAM_SAVED",
        entityType: "loyalty_programs",
        entityId: saved.id,
        oldValues: previous ? { ...serializeProgram(previous) } : null,
        newValues: { ...serializeProgram(saved) },
      });

      return serializeProgram(saved);
    });
  }

  async listRules(principal: StaffTenantContext): Promise<readonly SerializedLoyaltyRule[]> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const program = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
      if (!program) {
        return [];
      }
      const rules = await this.loyaltyRepo.listRules(principal.tenantId, program.id);
      return rules.map(serializeRule);
    });
  }

  async createRule(
    principal: StaffTenantContext,
    input: {
      readonly ruleType: LoyaltyRuleTypeValue;
      readonly minEligibleAmount: string;
      readonly pointsPerUnit: string;
      readonly maxRedeemPercent: string;
      readonly isActive: boolean;
    },
  ): Promise<SerializedLoyaltyRule> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const program = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
      if (!program) {
        throw new ValidationDomainError(
          "Configure and activate a loyalty program before adding rules.",
          "LOYALTY_PROGRAM_NOT_ACTIVE",
        );
      }

      const minEligible = toDecimal(input.minEligibleAmount);
      const pointsPerUnit = toDecimal(input.pointsPerUnit);
      const maxRedeemPct = toDecimal(input.maxRedeemPercent);

      if (minEligible.lt(0) || pointsPerUnit.lt(0) || maxRedeemPct.lt(0) || maxRedeemPct.gt(100)) {
        throw new ValidationDomainError("Invalid loyalty rule parameters.", "INVALID_LOYALTY_RULE");
      }

      const created = await this.loyaltyRepo.createRule({
        id: uuidv7(),
        tenantId: principal.tenantId,
        programId: program.id,
        ruleType: input.ruleType,
        minEligibleAmount: roundMoney(input.minEligibleAmount, 2),
        pointsPerUnit: roundQuantity(input.pointsPerUnit, 4),
        maxRedeemPercent: roundMoney(input.maxRedeemPercent, 2),
        isActive: input.isActive,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "LOYALTY_RULE_CREATED",
        entityType: "loyalty_rules",
        entityId: created.id,
        newValues: { ...serializeRule(created) },
      });

      return serializeRule(created);
    });
  }

  async updateRule(
    principal: StaffTenantContext,
    ruleId: string,
    input: {
      readonly minEligibleAmount?: string;
      readonly pointsPerUnit?: string;
      readonly maxRedeemPercent?: string;
      readonly isActive?: boolean;
    },
  ): Promise<SerializedLoyaltyRule> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      if (input.maxRedeemPercent !== undefined) {
        const pct = toDecimal(input.maxRedeemPercent);
        if (pct.lt(0) || pct.gt(100)) {
          throw new ValidationDomainError(
            "maxRedeemPercent must be between 0 and 100.",
            "INVALID_LOYALTY_RULE",
          );
        }
      }

      const updated = await this.loyaltyRepo.updateRule(principal.tenantId, ruleId, {
        ...(input.minEligibleAmount !== undefined
          ? { minEligibleAmount: roundMoney(input.minEligibleAmount, 2) }
          : {}),
        ...(input.pointsPerUnit !== undefined
          ? { pointsPerUnit: roundQuantity(input.pointsPerUnit, 4) }
          : {}),
        ...(input.maxRedeemPercent !== undefined
          ? { maxRedeemPercent: roundMoney(input.maxRedeemPercent, 2) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      });

      if (!updated) {
        throw new NotFoundDomainError("Loyalty rule not found.", "LOYALTY_RULE_NOT_FOUND");
      }

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "LOYALTY_RULE_UPDATED",
        entityType: "loyalty_rules",
        entityId: updated.id,
        newValues: { ...serializeRule(updated) },
      });

      return serializeRule(updated);
    });
  }

  async getCustomerAccount(
    principal: StaffTenantContext,
    customerId: string,
    page: number,
    limit: number,
  ): Promise<SerializedCustomerLoyaltySummary> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const customer = await this.loyaltyRepo.assertCustomerExists(principal.tenantId, customerId);
      const program = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
      const account = await this.loyaltyRepo.findAccountByCustomerId(
        principal.tenantId,
        customerId,
      );
      const ledger = await this.loyaltyRepo.listTransactions({
        tenantId: principal.tenantId,
        customerId,
        page,
        limit,
      });

      const rules = program ? await this.loyaltyRepo.listRules(principal.tenantId, program.id) : [];
      const maxRedeemPercent = resolveEffectiveMaxRedeemPercent(rules);

      return {
        customerId: customer.id,
        customerName: customer.name,
        programActive: Boolean(program),
        pointsCurrencyRatio: program?.pointsCurrencyRatio ?? "1.0000",
        maxRedeemPercent,
        currentBalance: account?.currentBalance ?? "0.0000",
        lifetimeEarned: account?.lifetimeEarned ?? "0.0000",
        lifetimeRedeemed: account?.lifetimeRedeemed ?? "0.0000",
        transactions: ledger.items.map(serializeTx),
        meta: buildPaginationMeta(page, limit, ledger.totalItems),
      };
    });
  }

  async adjustPoints(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly customerId: string;
      readonly pointsDelta: string;
      readonly notes: string;
    },
  ): Promise<IdempotentExecutionResult<SerializedLoyaltyTransaction>> {
    const normalizedDelta = roundQuantity(input.pointsDelta, 4);
    if (compareDecimal(normalizedDelta, "0") === 0) {
      throw new ValidationDomainError(
        "Adjustment pointsDelta cannot be zero.",
        "INVALID_POINTS_ADJUSTMENT",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const customer = await this.loyaltyRepo.assertCustomerExists(
        principal.tenantId,
        input.customerId,
      );
      if (customer.isWalkIn) {
        throw new ValidationDomainError(
          "Walk-in customers cannot hold loyalty accounts.",
          "WALK_IN_LOYALTY_FORBIDDEN",
        );
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/loyalty/adjustments",
        idempotencyKey,
        payload: { ...input, pointsDelta: normalizedDelta },
        successStatusCode: 201,
        work: async () => {
          const program = await this.loyaltyRepo.findActiveProgram(principal.tenantId);
          if (!program) {
            throw new ValidationDomainError(
              "Active loyalty program is required before adjusting points.",
              "LOYALTY_PROGRAM_NOT_ACTIVE",
            );
          }

          const initialAccount = await this.loyaltyRepo.lockOrCreateAccount(
            principal.tenantId,
            input.customerId,
            program.id,
          );
          const now = new Date();
          const { account } = await this.loyaltyFacade.expireDueLotsForAccountInCurrentTx({
            tenantId: principal.tenantId,
            account: initialAccount,
            asOf: now,
            actorId: principal.actorId,
          });

          const isPositive = compareDecimal(normalizedDelta, "0") > 0;
          const nextBalance = addMoney(account.currentBalance, normalizedDelta, 4);
          if (!isPositive && compareDecimal(nextBalance, "0") < 0) {
            throw new ValidationDomainError(
              `Manual point deduction exceeds available balance (${account.currentBalance}).`,
              "INSUFFICIENT_LOYALTY_POINTS",
            );
          }

          const updatedAccount = await this.loyaltyRepo.updateAccountBalances({
            tenantId: principal.tenantId,
            accountId: account.id,
            currentBalance: nextBalance,
            lifetimeEarned: isPositive
              ? addMoney(account.lifetimeEarned, normalizedDelta, 4)
              : account.lifetimeEarned,
            lifetimeRedeemed: account.lifetimeRedeemed,
          });

          const txRecord = await this.loyaltyRepo.appendTransaction({
            id: uuidv7(),
            tenantId: principal.tenantId,
            accountId: updatedAccount.id,
            customerId: input.customerId,
            txType: "ADJUST",
            pointsDelta: normalizedDelta,
            balanceAfter: nextBalance,
            referenceType: "MANUAL_ADJUSTMENT",
            referenceId: null,
            notes: input.notes,
            idempotencyKey: `adjust:${idempotencyKey}`,
            createdById: principal.actorId,
          });

          if (isPositive) {
            await this.loyaltyRepo.createPointLot({
              id: uuidv7(),
              tenantId: principal.tenantId,
              accountId: updatedAccount.id,
              earnTransactionId: txRecord.id,
              earnedPoints: normalizedDelta,
              remainingPoints: computeBackedLotRemainingPoints(normalizedDelta, nextBalance),
              expiresAt:
                program.expiryDays !== null
                  ? new Date(now.getTime() + program.expiryDays * DAY_MS)
                  : null,
            });
          } else {
            const absDelta = subtractMoney("0", normalizedDelta, 4);
            const openLots = await this.loyaltyRepo.lockOpenLotsForAccount(
              principal.tenantId,
              updatedAccount.id,
            );
            const fifo = allocateFifoPointLots(openLots, absDelta, now);
            for (const step of fifo.consumedLots) {
              await this.loyaltyRepo.updateLotRemainingPoints(
                principal.tenantId,
                step.lotId,
                step.nextRemainingPoints,
              );
            }
          }

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "LOYALTY_POINTS_ADJUSTED",
            entityType: "loyalty_transactions",
            entityId: txRecord.id,
            newValues: { ...serializeTx(txRecord) },
          });

          return serializeTx(txRecord);
        },
      });
    });
  }

  async runExpirySweep(
    principal: StaffTenantContext,
  ): Promise<{ readonly accountsSwept: number; readonly pointsExpired: string }> {
    const SWEEP_CHUNK_SIZE = 200;
    const MAX_SWEEP_CHUNKS = 10;
    const now = new Date();
    let totalAccountsSwept = 0;
    let totalPointsExpired = "0.0000";
    let afterAccountId: string | undefined;

    for (let chunk = 0; chunk < MAX_SWEEP_CHUNKS; chunk += 1) {
      const chunkResult = await this.unitOfWork.runInTenantTransaction(principal, async () => {
        const uniqueAccountIds = await this.loyaltyRepo.findAccountIdsWithExpiredLots(
          principal.tenantId,
          now,
          { limit: SWEEP_CHUNK_SIZE, afterAccountId },
        );

        let chunkSwept = 0;
        let chunkExpired = "0.0000";

        for (const accountId of uniqueAccountIds) {
          const account = await this.loyaltyRepo.lockAccountById(principal.tenantId, accountId);
          if (!account) {
            continue;
          }
          const swept = await this.loyaltyFacade.expireDueLotsForAccountInCurrentTx({
            tenantId: principal.tenantId,
            account,
            asOf: now,
            actorId: principal.actorId,
          });
          if (compareDecimal(swept.expiredPoints, "0") > 0) {
            chunkSwept += 1;
            chunkExpired = addMoney(chunkExpired, swept.expiredPoints, 4);
          }
        }

        if (chunkSwept > 0) {
          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "LOYALTY_EXPIRY_SWEPT",
            entityType: "loyalty_programs",
            entityId: principal.tenantId,
            newValues: { accountsSwept: chunkSwept, pointsExpired: chunkExpired },
          });
        }

        return {
          fetchedCount: uniqueAccountIds.length,
          lastAccountId: uniqueAccountIds[uniqueAccountIds.length - 1],
          chunkSwept,
          chunkExpired,
        };
      });

      totalAccountsSwept += chunkResult.chunkSwept;
      totalPointsExpired = addMoney(totalPointsExpired, chunkResult.chunkExpired, 4);
      afterAccountId = chunkResult.lastAccountId;

      if (chunkResult.fetchedCount < SWEEP_CHUNK_SIZE || !afterAccountId) {
        break;
      }
    }

    return { accountsSwept: totalAccountsSwept, pointsExpired: totalPointsExpired };
  }
}
