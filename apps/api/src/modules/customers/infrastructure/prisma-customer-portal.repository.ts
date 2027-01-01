import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  CustomerPortalRepositoryPort,
  PortalAccessCredentialRecord,
  PortalCustomerProfileRecord,
  PortalInvoiceDetailRecord,
  PortalInvoiceSummaryRecord,
  PortalLoyaltyLedgerRecord,
  PortalPreferencesRecord,
  PortalReceiptDetailRecord,
  PortalReceiptSummaryRecord,
  UpdatePortalPreferencesInput,
} from "../domain/customer-portal.repository.js";

const PORTAL_VISIBLE_INVOICE_STATUSES = ["FINALIZED", "MIGRATED", "VOIDED"] as const;

@Injectable()
export class PrismaCustomerPortalRepository implements CustomerPortalRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async findOwnProfile(
    customerId: string,
    customerUserId: string,
  ): Promise<PortalCustomerProfileRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Query business DB for customer user + profile, then resolve tenant metadata from Platform DB
    const user = await tx.customerUser.findFirst({
      where: {
        id: customerUserId,
        customerId,
      },
      include: {
        customer: true,
      },
    });
    if (!user) {
      return null;
    }

    const platform = this.unitOfWork.getPlatformClient();
    const tenant = await platform.tenant.findUnique({
      where: { id: user.tenantId },
      select: {
        slug: true,
        name: true,
        nameSecondary: true,
        defaultCurrency: true,
        currencyScale: true,
      },
    });
    if (!tenant) {
      return null;
    }

    const arAgg = await tx.invoice.aggregate({
      where: {
        customerId,
        status: { in: ["FINALIZED", "MIGRATED"] },
      },
      _sum: { outstandingAmount: true },
    });
    const loyaltyAccount = await tx.loyaltyAccount.findFirst({
      where: { customerId },
      select: { currentBalance: true },
    });
    const pref = await tx.customerUserPreference.upsert({
      where: {
        tenantId_customerUserId: {
          tenantId: user.tenantId,
          customerUserId: user.id,
        },
      },
      update: {},
      create: {
        id: uuidv7(),
        tenantId: user.tenantId,
        customerId: user.customerId,
        customerUserId: user.id,
        themeMode: "LIGHT",
        locale: "EN",
      },
    });

    return {
      customerId: user.customer.id,
      customerUserId: user.id,
      tenantId: user.tenantId,
      tenantSlug: tenant.slug,
      tenantName: tenant.name,
      tenantNameSecondary: tenant.nameSecondary,
      defaultCurrency: tenant.defaultCurrency,
      currencyScale: tenant.currencyScale,
      code: user.customer.code,
      name: user.customer.name,
      nameSecondary: user.customer.nameSecondary,
      phone: user.phone,
      email: user.email ?? user.customer.email,
      address: user.customer.address,
      creditLimit: user.customer.creditLimit ? user.customer.creditLimit.toFixed(2) : null,
      outstandingArBalance: (arAgg._sum.outstandingAmount ?? 0).toString(),
      loyaltyBalance: loyaltyAccount ? loyaltyAccount.currentBalance.toFixed(4) : "0.0000",
      isActive: user.isActive && user.customer.isActive && user.customer.archivedAt === null,
      lastLoginAt: user.lastLoginAt,
      preferences: {
        themeMode: pref.themeMode,
        locale: pref.locale,
        updatedAt: pref.updatedAt,
      },
    };
  }

  async updateOwnPreferences(
    input: UpdatePortalPreferencesInput,
  ): Promise<PortalPreferencesRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.customerUserPreference.upsert({
      where: {
        tenantId_customerUserId: {
          tenantId: input.tenantId,
          customerUserId: input.customerUserId,
        },
      },
      update: {
        ...(input.themeMode !== undefined ? { themeMode: input.themeMode } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
      },
      create: {
        id: uuidv7(),
        tenantId: input.tenantId,
        customerId: input.customerId,
        customerUserId: input.customerUserId,
        themeMode: input.themeMode ?? "LIGHT",
        locale: input.locale ?? "EN",
      },
    });

    return {
      themeMode: row.themeMode,
      locale: row.locale,
      updatedAt: row.updatedAt,
    };
  }

  async listOwnInvoices(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly status?: "FINALIZED" | "MIGRATED" | "VOIDED";
    readonly unpaidOnly: boolean;
    readonly search?: string;
  }): Promise<{
    readonly items: readonly PortalInvoiceSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = input.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];
    const where: Prisma.InvoiceWhereInput = {
      customerId: input.customerId,
      status: input.status ? input.status : { in: [...PORTAL_VISIBLE_INVOICE_STATUSES] },
      ...(input.unpaidOnly ? { outstandingAmount: { gt: 0 } } : {}),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { invoiceNumber: { contains: variant, mode: "insensitive" } },
              { originalInvoiceNumber: { contains: variant, mode: "insensitive" } },
              { notes: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.invoice.count({ where });
    const rows = await tx.invoice.findMany({
      where,
      orderBy: [{ issuedAt: input.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        invoiceNumber: row.invoiceNumber,
        originalInvoiceNumber: row.originalInvoiceNumber,
        sourceType: row.sourceType,
        status: row.status,
        issuedAt: row.issuedAt,
        dueAt: row.dueAt,
        subtotal: row.subtotal.toFixed(2),
        discountTotal: row.discountTotal.toFixed(2),
        taxTotal: row.taxTotal.toFixed(2),
        grandTotal: row.grandTotal.toFixed(2),
        paidTotal: row.paidTotal.toFixed(2),
        creditedTotal: row.creditedTotal.toFixed(2),
        returnedTotal: row.returnedTotal.toFixed(2),
        outstandingAmount: row.outstandingAmount.toFixed(2),
      })),
      totalItems,
    };
  }

  async findOwnInvoiceById(
    customerId: string,
    invoiceId: string,
  ): Promise<PortalInvoiceDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Pattern C tables ONLY (invoices, invoice_items, invoice_discounts, payment_allocations, payments)
    const row = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        customerId,
        status: { in: [...PORTAL_VISIBLE_INVOICE_STATUSES] },
      },
      include: {
        items: { orderBy: { id: "asc" } },
        discounts: { orderBy: { createdAt: "asc" } },
        allocations: {
          where: { reversedAt: null },
          include: {
            payment: {
              select: {
                paymentNumber: true,
                paymentMethod: true,
                paidAt: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      invoiceNumber: row.invoiceNumber,
      originalInvoiceNumber: row.originalInvoiceNumber,
      sourceType: row.sourceType,
      status: row.status,
      issuedAt: row.issuedAt,
      dueAt: row.dueAt,
      subtotal: row.subtotal.toFixed(2),
      discountTotal: row.discountTotal.toFixed(2),
      taxTotal: row.taxTotal.toFixed(2),
      grandTotal: row.grandTotal.toFixed(2),
      paidTotal: row.paidTotal.toFixed(2),
      creditedTotal: row.creditedTotal.toFixed(2),
      returnedTotal: row.returnedTotal.toFixed(2),
      outstandingAmount: row.outstandingAmount.toFixed(2),
      notes: row.notes,
      items: row.items.map((item) => ({
        id: item.id,
        descriptionSnapshot: item.descriptionSnapshot,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
        itemDiscountAmount: item.itemDiscountAmount.toFixed(2),
        discountAmount: item.discountAmount.toFixed(2),
        taxRate: item.taxRate.toFixed(2),
        taxAmount: item.taxAmount.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
      })),
      discounts: row.discounts.map((d) => ({
        id: d.id,
        discountType: d.discountType,
        discountValue: d.discountValue.toFixed(2),
        computedAmount: d.computedAmount.toFixed(2),
        reason: d.reason,
      })),
      allocations: row.allocations.map((alloc) => ({
        id: alloc.id,
        paymentId: alloc.paymentId,
        paymentNumber: alloc.payment.paymentNumber,
        paymentMethod: alloc.payment.paymentMethod,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        paidAt: alloc.payment.paidAt,
      })),
    };
  }

  async listOwnReceipts(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly search?: string;
  }): Promise<{
    readonly items: readonly PortalReceiptSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = input.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];
    const where: Prisma.ReceiptWhereInput = {
      customerId: input.customerId,
      ...(searchVariants.length > 0
        ? {
            OR: [
              ...searchVariants.flatMap((variant) => [
                { receiptNumber: { contains: variant, mode: "insensitive" as const } },
                { notes: { contains: variant, mode: "insensitive" as const } },
              ]),
              {
                payment: {
                  OR: searchVariants.flatMap((variant) => [
                    { paymentNumber: { contains: variant, mode: "insensitive" as const } },
                    { referenceNo: { contains: variant, mode: "insensitive" as const } },
                  ]),
                },
              },
            ],
          }
        : {}),
    };

    const totalItems = await tx.receipt.count({ where });
    const rows = await tx.receipt.findMany({
      where,
      include: {
        payment: {
          select: {
            paymentNumber: true,
            paymentMethod: true,
            status: true,
          },
        },
      },
      orderBy: [{ issuedAt: input.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        paymentId: row.paymentId,
        receiptNumber: row.receiptNumber,
        paymentNumber: row.payment.paymentNumber,
        paymentMethod: row.payment.paymentMethod,
        paymentStatus: row.payment.status,
        amount: row.amount.toFixed(2),
        issuedAt: row.issuedAt,
        notes: row.notes,
      })),
      totalItems,
    };
  }

  async findOwnReceiptById(
    customerId: string,
    receiptId: string,
  ): Promise<PortalReceiptDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Pattern C tables ONLY (receipts, payments, payment_allocations, invoices)
    const row = await tx.receipt.findFirst({
      where: {
        id: receiptId,
        customerId,
      },
      include: {
        payment: {
          select: {
            paymentNumber: true,
            paymentMethod: true,
            status: true,
            referenceNo: true,
            unallocatedAmount: true,
            allocations: {
              where: { reversedAt: null },
              include: {
                invoice: {
                  select: {
                    id: true,
                    invoiceNumber: true,
                    originalInvoiceNumber: true,
                    grandTotal: true,
                  },
                },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
    });

    if (!row) {
      return null;
    }

    const platform = this.unitOfWork.getPlatformClient();
    const tenant = await platform.tenant.findUnique({
      where: { id: row.tenantId },
      select: {
        name: true,
        nameSecondary: true,
      },
    });

    const tenantName = tenant?.name ? tenant.name.trim() || null : null;
    const tenantNameSecondary = tenant?.nameSecondary ? tenant.nameSecondary.trim() || null : null;

    return {
      id: row.id,
      paymentId: row.paymentId,
      receiptNumber: row.receiptNumber,
      paymentNumber: row.payment.paymentNumber,
      paymentMethod: row.payment.paymentMethod,
      paymentStatus: row.payment.status,
      amount: row.amount.toFixed(2),
      issuedAt: row.issuedAt,
      notes: row.notes,
      referenceNo: row.payment.referenceNo,
      unallocatedAmount: row.payment.unallocatedAmount.toFixed(2),
      tenantName,
      tenantNameSecondary,
      allocations: row.payment.allocations.map((alloc) => ({
        invoiceId: alloc.invoiceId,
        invoiceNumber: alloc.invoice.invoiceNumber,
        originalInvoiceNumber: alloc.invoice.originalInvoiceNumber,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        invoiceGrandTotal: alloc.invoice.grandTotal.toFixed(2),
      })),
    };
  }

  async findOwnLoyaltyLedger(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<PortalLoyaltyLedgerRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Pattern C tables ONLY (loyalty_accounts, loyalty_transactions)
    const account = await tx.loyaltyAccount.findFirst({
      where: { customerId: input.customerId },
    });
    const totalItems = await tx.loyaltyTransaction.count({
      where: { customerId: input.customerId },
    });
    const transactions = await tx.loyaltyTransaction.findMany({
      where: { customerId: input.customerId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    });

    return {
      currentBalance: account ? account.currentBalance.toFixed(4) : "0.0000",
      lifetimeEarned: account ? account.lifetimeEarned.toFixed(4) : "0.0000",
      lifetimeRedeemed: account ? account.lifetimeRedeemed.toFixed(4) : "0.0000",
      transactions: transactions.map((t) => ({
        id: t.id,
        txType: t.txType,
        pointsDelta: t.pointsDelta.toFixed(4),
        balanceAfter: t.balanceAfter.toFixed(4),
        referenceType: t.referenceType,
        referenceId: t.referenceId,
        notes: t.notes,
        createdAt: t.createdAt,
      })),
      totalItems,
    };
  }

  async findOwnAccessCredentials(
    customerId: string,
    customerUserId: string,
  ): Promise<PortalAccessCredentialRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const user = await tx.customerUser.findFirst({
      where: {
        id: customerUserId,
        customerId,
      },
      select: {
        id: true,
        customerId: true,
        phone: true,
        passcodeHash: true,
        isActive: true,
      },
    });
    if (!user) {
      return null;
    }
    return {
      customerUserId: user.id,
      customerId: user.customerId,
      phone: user.phone,
      passcodeHash: user.passcodeHash,
      isActive: user.isActive,
    };
  }

  async deactivateOwnPortalAccess(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly customerUserId: string;
    readonly now: Date;
  }): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.customerUser.updateMany({
      where: {
        id: input.customerUserId,
        tenantId: input.tenantId,
        customerId: input.customerId,
      },
      data: {
        isActive: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await tx.customerRefreshToken.updateMany({
      where: {
        tenantId: input.tenantId,
        customerUserId: input.customerUserId,
        revokedAt: null,
      },
      data: {
        revokedAt: input.now,
      },
    });
    return updated.count > 0;
  }
}
