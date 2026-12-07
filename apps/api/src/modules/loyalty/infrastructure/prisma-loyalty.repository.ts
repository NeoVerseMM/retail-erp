import { Injectable, Optional } from "@nestjs/common";
import { addMoney, roundMoney, roundQuantity } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import {
  Prisma,
  type LoyaltyAccount as PrismaLoyaltyAccount,
  type LoyaltyPointLot as PrismaLoyaltyPointLot,
  type LoyaltyProgram as PrismaLoyaltyProgram,
  type LoyaltyRule as PrismaLoyaltyRule,
  type LoyaltyTransaction as PrismaLoyaltyTransaction,
} from "../../../generated/prisma-business/client.js";
import type { LoyaltyRuleTypeValue, LoyaltyTxTypeValue } from "../domain/loyalty-calculator.js";
import type {
  LoyaltyAccountRecord,
  LoyaltyPointLotRecord,
  LoyaltyProgramRecord,
  LoyaltyRepositoryPort,
  LoyaltyRuleRecord,
  LoyaltyTransactionRecord,
} from "../domain/loyalty.repository.js";

function mapProgram(row: PrismaLoyaltyProgram): LoyaltyProgramRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    isActive: row.isActive,
    pointsCurrencyRatio: roundQuantity(row.pointsCurrencyRatio.toFixed(4), 4),
    expiryDays: row.expiryDays,
    allowNegativeClawback: row.allowNegativeClawback,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapRule(row: PrismaLoyaltyRule): LoyaltyRuleRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    programId: row.programId,
    ruleType: row.ruleType as LoyaltyRuleTypeValue,
    minEligibleAmount: roundMoney(row.minEligibleAmount.toFixed(2), 2),
    pointsPerUnit: roundQuantity(row.pointsPerUnit.toFixed(4), 4),
    maxRedeemPercent: roundMoney(row.maxRedeemPercent.toFixed(2), 2),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAccount(row: PrismaLoyaltyAccount): LoyaltyAccountRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    customerId: row.customerId,
    programId: row.programId,
    currentBalance: roundQuantity(row.currentBalance.toFixed(4), 4),
    lifetimeEarned: roundQuantity(row.lifetimeEarned.toFixed(4), 4),
    lifetimeRedeemed: roundQuantity(row.lifetimeRedeemed.toFixed(4), 4),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapTransaction(row: PrismaLoyaltyTransaction): LoyaltyTransactionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    accountId: row.accountId,
    customerId: row.customerId,
    txType: row.txType as LoyaltyTxTypeValue,
    pointsDelta: roundQuantity(row.pointsDelta.toFixed(4), 4),
    balanceAfter: roundQuantity(row.balanceAfter.toFixed(4), 4),
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    notes: row.notes,
    idempotencyKey: row.idempotencyKey,
    createdById: row.createdById,
    createdAt: row.createdAt,
  };
}

function mapLot(row: PrismaLoyaltyPointLot): LoyaltyPointLotRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    accountId: row.accountId,
    earnTransactionId: row.earnTransactionId,
    earnedPoints: roundQuantity(row.earnedPoints.toFixed(4), 4),
    remainingPoints: roundQuantity(row.remainingPoints.toFixed(4), 4),
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class PrismaLoyaltyRepository implements LoyaltyRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  async getTenantCurrencyScale(tenantId: string): Promise<number> {
    if (this.tenantCalendar) {
      const cal = await this.tenantCalendar.getTenantCalendar(tenantId);
      return cal.currencyScale;
    }
    const platformClient = this.unitOfWork.getPlatformClient();
    const tenant = await platformClient.tenant.findUnique({
      where: { id: tenantId },
      select: { currencyScale: true },
    });
    return tenant?.currencyScale ?? 2;
  }

  async assertCustomerExists(
    tenantId: string,
    customerId: string,
  ): Promise<{ readonly id: string; readonly isWalkIn: boolean; readonly name: string }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const customer = await tx.customer.findUnique({
      where: { tenantId_id: { tenantId, id: customerId } },
      select: { id: true, isWalkIn: true, name: true },
    });
    if (!customer) {
      throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
    }
    return customer;
  }

  async findActiveProgram(tenantId: string): Promise<LoyaltyProgramRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.loyaltyProgram.findFirst({
      where: { tenantId, isActive: true },
    });
    return row ? mapProgram(row) : null;
  }

  async upsertActiveProgram(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly isActive: boolean;
    readonly pointsCurrencyRatio: string;
    readonly expiryDays: number | null;
    readonly allowNegativeClawback: boolean;
  }): Promise<LoyaltyProgramRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await tx.loyaltyProgram.findFirst({
      where: { tenantId: input.tenantId },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    });

    if (!existing) {
      const created = await tx.loyaltyProgram.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          name: input.name,
          isActive: input.isActive,
          pointsCurrencyRatio: input.pointsCurrencyRatio,
          expiryDays: input.expiryDays,
          allowNegativeClawback: input.allowNegativeClawback,
        },
      });
      return mapProgram(created);
    }

    if (input.isActive) {
      await tx.loyaltyProgram.updateMany({
        where: {
          tenantId: input.tenantId,
          id: { not: existing.id },
          isActive: true,
        },
        data: { isActive: false },
      });
    }

    const updated = await tx.loyaltyProgram.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: existing.id } },
      data: {
        name: input.name,
        isActive: input.isActive,
        pointsCurrencyRatio: input.pointsCurrencyRatio,
        expiryDays: input.expiryDays,
        allowNegativeClawback: input.allowNegativeClawback,
      },
    });
    return mapProgram(updated);
  }

  async listRules(tenantId: string, programId: string): Promise<readonly LoyaltyRuleRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.loyaltyRule.findMany({
      where: { tenantId, programId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapRule);
  }

  async createRule(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly programId: string;
    readonly ruleType: LoyaltyRuleTypeValue;
    readonly minEligibleAmount: string;
    readonly pointsPerUnit: string;
    readonly maxRedeemPercent: string;
    readonly isActive: boolean;
  }): Promise<LoyaltyRuleRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.loyaltyRule.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        programId: input.programId,
        ruleType: input.ruleType,
        minEligibleAmount: input.minEligibleAmount,
        pointsPerUnit: input.pointsPerUnit,
        maxRedeemPercent: input.maxRedeemPercent,
        isActive: input.isActive,
      },
    });
    return mapRule(row);
  }

  async updateRule(
    tenantId: string,
    ruleId: string,
    patch: {
      readonly minEligibleAmount?: string;
      readonly pointsPerUnit?: string;
      readonly maxRedeemPercent?: string;
      readonly isActive?: boolean;
    },
  ): Promise<LoyaltyRuleRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await tx.loyaltyRule.findUnique({
      where: { tenantId_id: { tenantId, id: ruleId } },
    });
    if (!existing) {
      return null;
    }

    const updated = await tx.loyaltyRule.update({
      where: { tenantId_id: { tenantId, id: ruleId } },
      data: {
        ...(patch.minEligibleAmount !== undefined
          ? { minEligibleAmount: patch.minEligibleAmount }
          : {}),
        ...(patch.pointsPerUnit !== undefined ? { pointsPerUnit: patch.pointsPerUnit } : {}),
        ...(patch.maxRedeemPercent !== undefined
          ? { maxRedeemPercent: patch.maxRedeemPercent }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      },
    });
    return mapRule(updated);
  }

  async lockOrCreateAccount(
    tenantId: string,
    customerId: string,
    programId: string,
  ): Promise<LoyaltyAccountRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$executeRaw`
      INSERT INTO "business"."loyalty_accounts" (
        "id", "tenant_id", "customer_id", "program_id",
        "current_balance", "lifetime_earned", "lifetime_redeemed",
        "created_at", "updated_at"
      )
      VALUES (
        ${uuidv7()}::uuid, ${tenantId}::uuid, ${customerId}::uuid, ${programId}::uuid,
        0, 0, 0, now(), now()
      )
      ON CONFLICT ("tenant_id", "customer_id") DO NOTHING
    `;

    const account = await this.lockAccountIfExists(tenantId, customerId);
    if (!account) {
      throw new NotFoundDomainError("Failed to lock loyalty account.", "LOYALTY_ACCOUNT_NOT_FOUND");
    }
    return account;
  }

  async findAccountByCustomerId(
    tenantId: string,
    customerId: string,
  ): Promise<LoyaltyAccountRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.loyaltyAccount.findUnique({
      where: { tenantId_customerId: { tenantId, customerId } },
    });
    return row ? mapAccount(row) : null;
  }

  async lockAccountIfExists(
    tenantId: string,
    customerId: string,
  ): Promise<LoyaltyAccountRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        customer_id: string;
        program_id: string;
        current_balance: { toString(): string };
        lifetime_earned: { toString(): string };
        lifetime_redeemed: { toString(): string };
        created_at: Date;
        updated_at: Date;
      }>
    >`
      SELECT "id", "tenant_id", "customer_id", "program_id",
             "current_balance", "lifetime_earned", "lifetime_redeemed",
             "created_at", "updated_at"
      FROM "business"."loyalty_accounts"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "customer_id" = ${customerId}::uuid
      FOR UPDATE
    `;

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      customerId: row.customer_id,
      programId: row.program_id,
      currentBalance: roundQuantity(row.current_balance.toString(), 4),
      lifetimeEarned: roundQuantity(row.lifetime_earned.toString(), 4),
      lifetimeRedeemed: roundQuantity(row.lifetime_redeemed.toString(), 4),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async lockAccountById(tenantId: string, accountId: string): Promise<LoyaltyAccountRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        customer_id: string;
        program_id: string;
        current_balance: { toString(): string };
        lifetime_earned: { toString(): string };
        lifetime_redeemed: { toString(): string };
        created_at: Date;
        updated_at: Date;
      }>
    >`
      SELECT "id", "tenant_id", "customer_id", "program_id",
             "current_balance", "lifetime_earned", "lifetime_redeemed",
             "created_at", "updated_at"
      FROM "business"."loyalty_accounts"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${accountId}::uuid
      FOR UPDATE
    `;

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      customerId: row.customer_id,
      programId: row.program_id,
      currentBalance: roundQuantity(row.current_balance.toString(), 4),
      lifetimeEarned: roundQuantity(row.lifetime_earned.toString(), 4),
      lifetimeRedeemed: roundQuantity(row.lifetime_redeemed.toString(), 4),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async updateAccountBalances(input: {
    readonly tenantId: string;
    readonly accountId: string;
    readonly currentBalance: string;
    readonly lifetimeEarned: string;
    readonly lifetimeRedeemed: string;
  }): Promise<LoyaltyAccountRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.loyaltyAccount.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.accountId } },
      data: {
        currentBalance: input.currentBalance,
        lifetimeEarned: input.lifetimeEarned,
        lifetimeRedeemed: input.lifetimeRedeemed,
      },
    });
    return mapAccount(updated);
  }

  async listTransactions(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly LoyaltyTransactionRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.loyaltyTransaction.findMany({
      where: { tenantId: input.tenantId, customerId: input.customerId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    });
    const totalItems = await tx.loyaltyTransaction.count({
      where: { tenantId: input.tenantId, customerId: input.customerId },
    });

    return {
      items: rows.map(mapTransaction),
      totalItems,
    };
  }

  async findTransactionByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<LoyaltyTransactionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.loyaltyTransaction.findFirst({
      where: { tenantId, idempotencyKey },
    });
    return row ? mapTransaction(row) : null;
  }

  async findTransactionsByIdempotencyKeys(
    tenantId: string,
    idempotencyKeys: readonly string[],
  ): Promise<readonly LoyaltyTransactionRecord[]> {
    if (idempotencyKeys.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.loyaltyTransaction.findMany({
      where: {
        tenantId,
        idempotencyKey: { in: [...idempotencyKeys] },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapTransaction);
  }

  async findTransactionsByReference(input: {
    readonly tenantId: string;
    readonly referenceType: string;
    readonly referenceIds: readonly string[];
    readonly txType?: LoyaltyTxTypeValue;
  }): Promise<readonly LoyaltyTransactionRecord[]> {
    if (input.referenceIds.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.loyaltyTransaction.findMany({
      where: {
        tenantId: input.tenantId,
        referenceType: input.referenceType,
        referenceId: { in: [...input.referenceIds] },
        ...(input.txType ? { txType: input.txType } : {}),
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map(mapTransaction);
  }

  async appendTransaction(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly accountId: string;
    readonly customerId: string;
    readonly txType: LoyaltyTxTypeValue;
    readonly pointsDelta: string;
    readonly balanceAfter: string;
    readonly referenceType: string;
    readonly referenceId: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string | null;
  }): Promise<LoyaltyTransactionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.loyaltyTransaction.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        accountId: input.accountId,
        customerId: input.customerId,
        txType: input.txType,
        pointsDelta: input.pointsDelta,
        balanceAfter: input.balanceAfter,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });
    return mapTransaction(created);
  }

  async lockOpenLotsForAccount(
    tenantId: string,
    accountId: string,
  ): Promise<readonly LoyaltyPointLotRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        account_id: string;
        earn_transaction_id: string;
        earned_points: { toString(): string };
        remaining_points: { toString(): string };
        expires_at: Date | null;
        created_at: Date;
      }>
    >`
      SELECT "id", "tenant_id", "account_id", "earn_transaction_id",
             "earned_points", "remaining_points", "expires_at", "created_at"
      FROM "business"."loyalty_point_lots"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "account_id" = ${accountId}::uuid
        AND "remaining_points" > 0
      ORDER BY "expires_at" ASC NULLS LAST, "created_at" ASC, "id" ASC
      FOR UPDATE
    `;

    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      accountId: row.account_id,
      earnTransactionId: row.earn_transaction_id,
      earnedPoints: roundQuantity(row.earned_points.toString(), 4),
      remainingPoints: roundQuantity(row.remaining_points.toString(), 4),
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }));
  }

  async findAccountIdsWithExpiredLots(
    tenantId: string,
    asOf: Date,
    options?: { readonly limit?: number; readonly afterAccountId?: string },
  ): Promise<readonly string[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const cursorSql = options?.afterAccountId
      ? Prisma.sql`AND "account_id" > ${options.afterAccountId}::uuid`
      : Prisma.empty;
    const limitSql =
      options?.limit !== undefined && options.limit > 0
        ? Prisma.sql`LIMIT ${options.limit}`
        : Prisma.empty;
    const rows = await tx.$queryRaw<Array<{ account_id: string }>>`
      SELECT DISTINCT "account_id"
      FROM "business"."loyalty_point_lots"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "remaining_points" > 0
        AND "expires_at" IS NOT NULL
        AND "expires_at" <= ${asOf.toISOString()}::timestamptz
        ${cursorSql}
      ORDER BY "account_id" ASC
      ${limitSql}
    `;
    return rows.map((row) => row.account_id);
  }

  async createPointLot(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly accountId: string;
    readonly earnTransactionId: string;
    readonly earnedPoints: string;
    readonly remainingPoints: string;
    readonly expiresAt: Date | null;
  }): Promise<LoyaltyPointLotRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.loyaltyPointLot.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        accountId: input.accountId,
        earnTransactionId: input.earnTransactionId,
        earnedPoints: input.earnedPoints,
        remainingPoints: input.remainingPoints,
        expiresAt: input.expiresAt,
      },
    });
    return mapLot(created);
  }

  async updateLotRemainingPoints(
    tenantId: string,
    lotId: string,
    remainingPoints: string,
  ): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.loyaltyPointLot.update({
      where: { tenantId_id: { tenantId, id: lotId } },
      data: { remainingPoints },
    });
  }

  async sumLoyaltyPaymentsOnInvoices(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const allocations = await tx.paymentAllocation.findMany({
      where: {
        tenantId,
        invoiceId: { in: [...invoiceIds] },
        reversedAt: null,
        payment: {
          paymentMethod: "LOYALTY",
          status: "POSTED",
        },
      },
      select: {
        invoiceId: true,
        allocatedAmount: true,
      },
    });

    const sums = new Map<string, string>();
    for (const row of allocations) {
      const prev = sums.get(row.invoiceId) ?? "0.00";
      sums.set(row.invoiceId, addMoney(prev, row.allocatedAmount.toFixed(2), 2));
    }
    return sums;
  }

  async findInvoiceLoyaltyContext(
    tenantId: string,
    invoiceId: string,
  ): Promise<{ readonly allocationIds: readonly string[] }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const allocations = await tx.paymentAllocation.findMany({
      where: {
        tenantId,
        invoiceId,
        reversedAt: null,
        payment: { status: "POSTED" },
      },
      select: { id: true },
    });
    return { allocationIds: allocations.map((a) => a.id) };
  }

  async findAllocationInvoiceMap(
    tenantId: string,
    allocationIds: readonly string[],
  ): Promise<{
    readonly invoiceIdByAllocationId: ReadonlyMap<string, string>;
    readonly allocationIdsByInvoiceId: ReadonlyMap<string, readonly string[]>;
  }> {
    if (allocationIds.length === 0) {
      return {
        invoiceIdByAllocationId: new Map(),
        allocationIdsByInvoiceId: new Map(),
      };
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const targetRows = await tx.paymentAllocation.findMany({
      where: { tenantId, id: { in: [...allocationIds] } },
      select: { id: true, invoiceId: true },
    });

    const invoiceIdByAllocationId = new Map<string, string>();
    const invoiceIds = new Set<string>();
    for (const row of targetRows) {
      invoiceIdByAllocationId.set(row.id, row.invoiceId);
      invoiceIds.add(row.invoiceId);
    }

    const allocationIdsByInvoiceId = new Map<string, string[]>();
    if (invoiceIds.size > 0) {
      const siblingRows = await tx.paymentAllocation.findMany({
        where: { tenantId, invoiceId: { in: [...invoiceIds] } },
        select: { id: true, invoiceId: true },
      });
      for (const row of siblingRows) {
        const list = allocationIdsByInvoiceId.get(row.invoiceId) ?? [];
        list.push(row.id);
        allocationIdsByInvoiceId.set(row.invoiceId, list);
      }
    }

    return {
      invoiceIdByAllocationId,
      allocationIdsByInvoiceId,
    };
  }
}
