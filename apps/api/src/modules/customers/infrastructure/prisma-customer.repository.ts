import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants } from "@retail-erp/shared-utils";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { CustomerStatementSourceData } from "../domain/customer-statement.calculator.js";
import type {
  CustomerCreditRecord,
  CustomerPortalAccountSummary,
  CustomerPortalLookupForStaff,
  CustomerRecord,
  CustomerRepositoryPort,
  ListCustomersFilter,
} from "../domain/customer.repository.js";

function mapPortalSummary(
  row: {
    id: string;
    phone: string;
    email: string | null;
    isActive: boolean;
    lockedUntil: Date | null;
    lastLoginAt: Date | null;
  } | null,
): CustomerPortalAccountSummary | null {
  if (!row) {
    return null;
  }
  const now = new Date();
  return {
    id: row.id,
    phone: row.phone,
    email: row.email,
    isActive: row.isActive,
    isLocked: row.lockedUntil !== null && row.lockedUntil.getTime() > now.getTime(),
    lockedUntil: row.lockedUntil,
    lastLoginAt: row.lastLoginAt,
  };
}

@Injectable()
export class PrismaCustomerRepository implements CustomerRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListCustomersFilter): Promise<{
    readonly items: readonly CustomerRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];

    const where: Prisma.CustomerWhereInput = {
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

    const totalItems = await tx.customer.count({ where });
    const rows = await tx.customer.findMany({
      where,
      include: {
        customerUsers: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: {
            id: true,
            phone: true,
            email: true,
            isActive: true,
            lockedUntil: true,
            lastLoginAt: true,
          },
        },
      },
      orderBy: [{ isWalkIn: "desc" }, { name: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const arMap = new Map<string, string>();
    const creditMap = new Map<string, string>();

    if (rows.length > 0) {
      const customerIds = rows.map((row) => row.id);
      const arGrouped = await tx.invoice.groupBy({
        by: ["customerId"],
        where: {
          customerId: { in: customerIds },
          status: { in: ["FINALIZED", "MIGRATED"] },
          ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
        },
        _sum: { outstandingAmount: true },
      });
      for (const entry of arGrouped) {
        arMap.set(
          entry.customerId,
          (entry._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
        );
      }

      const creditGrouped = await tx.customerCredit.groupBy({
        by: ["customerId"],
        where: {
          customerId: { in: customerIds },
          remainingAmount: { gt: 0 },
        },
        _sum: { remainingAmount: true },
      });
      for (const entry of creditGrouped) {
        creditMap.set(
          entry.customerId,
          (entry._sum.remainingAmount ?? new Prisma.Decimal(0)).toFixed(2),
        );
      }
    }

    return {
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        code: row.code,
        name: row.name,
        nameSecondary: row.nameSecondary,
        phone: row.phone,
        email: row.email,
        address: row.address,
        creditLimit: row.creditLimit ? row.creditLimit.toFixed(2) : null,
        creditDays: row.creditDays,
        isWalkIn: row.isWalkIn,
        isActive: row.isActive,
        archivedAt: row.archivedAt,
        outstandingArBalance: arMap.get(row.id) ?? "0.00",
        availableCreditBalance: creditMap.get(row.id) ?? "0.00",
        portalAccount: mapPortalSummary(row.customerUsers[0] ?? null),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
      totalItems,
    };
  }

  async findById(id: string, allowedBranchIds?: readonly string[]): Promise<CustomerRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.customer.findUnique({
      where: { id },
      include: {
        customerUsers: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: {
            id: true,
            phone: true,
            email: true,
            isActive: true,
            lockedUntil: true,
            lastLoginAt: true,
          },
        },
      },
    });
    if (!row) {
      return null;
    }

    const arAgg = await tx.invoice.aggregate({
      where: {
        customerId: row.id,
        status: { in: ["FINALIZED", "MIGRATED"] },
        ...(allowedBranchIds ? { branchId: { in: [...allowedBranchIds] } } : {}),
      },
      _sum: { outstandingAmount: true },
    });

    const creditAgg = await tx.customerCredit.aggregate({
      where: { customerId: row.id, remainingAmount: { gt: 0 } },
      _sum: { remainingAmount: true },
    });

    return {
      id: row.id,
      tenantId: row.tenantId,
      code: row.code,
      name: row.name,
      nameSecondary: row.nameSecondary,
      phone: row.phone,
      email: row.email,
      address: row.address,
      creditLimit: row.creditLimit ? row.creditLimit.toFixed(2) : null,
      creditDays: row.creditDays,
      isWalkIn: row.isWalkIn,
      isActive: row.isActive,
      archivedAt: row.archivedAt,
      outstandingArBalance: (arAgg._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      availableCreditBalance: (creditAgg._sum.remainingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      portalAccount: mapPortalSummary(row.customerUsers[0] ?? null),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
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
    readonly creditLimit: string | null;
    readonly creditDays: number;
  }): Promise<CustomerRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      const created = await tx.customer.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          phone: input.phone,
          email: input.email,
          address: input.address,
          creditLimit: input.creditLimit,
          creditDays: input.creditDays,
          isWalkIn: false,
          isActive: true,
        },
      });
      return {
        id: created.id,
        tenantId: created.tenantId,
        code: created.code,
        name: created.name,
        nameSecondary: created.nameSecondary,
        phone: created.phone,
        email: created.email,
        address: created.address,
        creditLimit: created.creditLimit ? created.creditLimit.toFixed(2) : null,
        creditDays: created.creditDays,
        isWalkIn: created.isWalkIn,
        isActive: created.isActive,
        archivedAt: created.archivedAt,
        outstandingArBalance: "0.00",
        availableCreditBalance: "0.00",
        portalAccount: null,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Customer code "${input.code}" already exists.`,
          "CUSTOMER_CODE_CONFLICT",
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
      readonly creditLimit?: string | null;
      readonly creditDays?: number;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<CustomerRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.customer.update({
        where: { id },
        data: patch,
      });
      const reloaded = await this.findById(id, allowedBranchIds);
      if (!reloaded) {
        throw new Error("Updated customer could not be reloaded.");
      }
      return reloaded;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError("Customer code already exists.", "CUSTOMER_CODE_CONFLICT");
      }
      throw error;
    }
  }

  async findCustomerForPortalAction(
    customerId: string,
  ): Promise<CustomerPortalLookupForStaff | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.customer.findUnique({
      where: { id: customerId },
      include: {
        customerUsers: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: {
            id: true,
            phone: true,
            email: true,
            isActive: true,
            lockedUntil: true,
            lastLoginAt: true,
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      customerId: row.id,
      isWalkIn: row.isWalkIn,
      isActive: row.isActive,
      archivedAt: row.archivedAt,
      portalUser: row.customerUsers[0] ?? null,
    };
  }

  async createPortalUser(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly customerId: string;
    readonly phone: string;
    readonly email: string | null;
    readonly passcodeHash: string;
  }): Promise<CustomerPortalAccountSummary> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      const created = await tx.customerUser.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          customerId: input.customerId,
          phone: input.phone,
          email: input.email,
          passcodeHash: input.passcodeHash,
          isActive: true,
        },
      });
      return mapPortalSummary(created)!;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "A customer portal account with this phone or email already exists in this shop.",
          "PORTAL_IDENTIFIER_CONFLICT",
        );
      }
      throw error;
    }
  }

  async updatePortalUser(
    tenantId: string,
    customerUserId: string,
    patch: {
      readonly phone?: string;
      readonly email?: string | null;
      readonly passcodeHash?: string;
      readonly isActive?: boolean;
      readonly resetLockout?: boolean;
    },
    revokeTokens: boolean,
  ): Promise<CustomerPortalAccountSummary> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      const updated = await tx.customerUser.update({
        where: { id: customerUserId },
        data: {
          ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
          ...(patch.email !== undefined ? { email: patch.email } : {}),
          ...(patch.passcodeHash !== undefined ? { passcodeHash: patch.passcodeHash } : {}),
          ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
          ...(patch.resetLockout ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
        },
      });

      if (revokeTokens) {
        await tx.customerRefreshToken.updateMany({
          where: { tenantId, customerUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return mapPortalSummary(updated)!;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "A customer portal account with this phone or email already exists in this shop.",
          "PORTAL_IDENTIFIER_CONFLICT",
        );
      }
      throw error;
    }
  }

  async deletePortalUser(tenantId: string, customerUserId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.customerRefreshToken.deleteMany({
      where: { tenantId, customerUserId },
    });
    await tx.customerUserPreference.deleteMany({
      where: { tenantId, customerUserId },
    });
    await tx.customerUser.delete({
      where: { id: customerUserId },
    });
  }

  async customerExists(customerId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.customer.findUnique({
      where: { id: customerId },
      select: { id: true },
    });
    return Boolean(row);
  }

  async findSummaryByCode(tenantId: string, code: string) {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.customer.findUnique({
      where: { tenantId_code: { tenantId, code } },
      select: { id: true, code: true, isWalkIn: true, isActive: true, archivedAt: true },
    });
  }

  async findSummaryByPhone(tenantId: string, phone: string) {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.customer.findFirst({
      where: { tenantId, phone },
      select: { id: true, code: true, isWalkIn: true, isActive: true, archivedAt: true },
    });
  }

  async listCredits(customerId: string): Promise<readonly CustomerCreditRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.customerCredit.findMany({
      where: { customerId },
      orderBy: [{ createdAt: "desc" }],
    });
    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenantId,
      customerId: row.customerId,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      originalAmount: row.originalAmount.toFixed(2),
      remainingAmount: row.remainingAmount.toFixed(2),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  async getStatementData(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
  }): Promise<CustomerStatementSourceData | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchScopeIds = input.branchId
      ? [input.branchId]
      : input.allowedBranchIds
        ? [...input.allowedBranchIds]
        : undefined;
    const branchWhere = branchScopeIds ? { in: branchScopeIds } : undefined;

    const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
    if (!customer) {
      return null;
    }

    const platformClient = this.unitOfWork.getPlatformClient();
    const tenant = await platformClient.tenant.findUnique({
      where: { id: input.tenantId },
      select: { defaultCurrency: true, currencyScale: true },
    });

    const [arAgg, creditAgg, invoices, payments, salesReturns] = await Promise.all([
      tx.invoice.aggregate({
        where: {
          customerId: customer.id,
          status: { in: ["FINALIZED", "MIGRATED"] },
          ...(branchWhere ? { branchId: branchWhere } : {}),
        },
        _sum: { outstandingAmount: true },
      }),
      tx.customerCredit.aggregate({
        where: { customerId: customer.id, remainingAmount: { gt: 0 } },
        _sum: { remainingAmount: true },
      }),
      tx.invoice.findMany({
        where: {
          customerId: customer.id,
          status: { in: ["FINALIZED", "MIGRATED"] },
          ...(branchWhere ? { branchId: branchWhere } : {}),
        },
        include: {
          branch: { select: { name: true } },
          allocations: {
            where: { reversedAt: null },
            select: { allocatedAmount: true },
          },
        },
        orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
      }),
      tx.payment.findMany({
        where: {
          customerId: customer.id,
          status: "POSTED",
          ...(branchWhere ? { branchId: branchWhere } : {}),
        },
        include: { branch: { select: { name: true } } },
        orderBy: [{ paidAt: "asc" }, { id: "asc" }],
      }),
      tx.salesReturn.findMany({
        where: {
          customerId: customer.id,
          ...(branchWhere ? { branchId: branchWhere } : {}),
        },
        include: { branch: { select: { name: true } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
    ]);

    return {
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      phone: customer.phone,
      creditLimit: customer.creditLimit ? customer.creditLimit.toFixed(2) : null,
      creditDays: customer.creditDays,
      currentOutstandingAr: (arAgg._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      currentAvailableCredit: (creditAgg._sum.remainingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      currency: tenant?.defaultCurrency ?? "MMK",
      currencyScale: tenant?.currencyScale ?? 2,
      invoices: invoices.map((inv) => {
        const activeAllocSum = inv.allocations.reduce(
          (sum, alloc) => sum.plus(alloc.allocatedAmount),
          new Prisma.Decimal(0),
        );
        return {
          id: inv.id,
          branchId: inv.branchId,
          branchName: inv.branch.name,
          invoiceNumber: inv.invoiceNumber ?? inv.originalInvoiceNumber ?? inv.id,
          originalInvoiceNumber: inv.originalInvoiceNumber,
          sourceType: inv.sourceType,
          issuedAt: inv.issuedAt,
          dueAt: inv.dueAt,
          grandTotal: inv.grandTotal.toFixed(2),
          paidTotal: inv.paidTotal.toFixed(2),
          activeAllocatedTotal: activeAllocSum.toFixed(2),
        };
      }),
      payments: payments.map((pay) => ({
        id: pay.id,
        branchId: pay.branchId,
        branchName: pay.branch.name,
        paymentNumber: pay.paymentNumber,
        paymentMethod: pay.paymentMethod,
        amount: pay.amount.toFixed(2),
        paidAt: pay.paidAt,
        referenceNo: pay.referenceNo,
        notes: pay.notes,
      })),
      salesReturns: salesReturns.map((ret) => ({
        id: ret.id,
        branchId: ret.branchId,
        branchName: ret.branch.name,
        returnNumber: ret.returnNumber,
        settlementType: ret.settlementType,
        arCreditApplied: ret.arCreditApplied.toFixed(2),
        netSettlementAmount: ret.netSettlementAmount.toFixed(2),
        reason: ret.reason,
        createdAt: ret.createdAt,
      })),
    };
  }
}
