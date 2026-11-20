import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  ListReceiptsFilter,
  ReceiptDetailRecord,
  ReceiptRepositoryPort,
  ReceiptSummaryRecord,
} from "../domain/receipt.repository.js";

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
export class PrismaReceiptRepository implements ReceiptRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListReceiptsFilter): Promise<{
    readonly items: readonly ReceiptSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.ReceiptWhereInput = {
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      payment: {
        ...(branchWhere ? { branchId: branchWhere } : {}),
      },
      ...(search
        ? {
            OR: [
              { receiptNumber: { contains: search, mode: "insensitive" } },
              { payment: { paymentNumber: { contains: search, mode: "insensitive" } } },
              { payment: { customer: { name: { contains: search, mode: "insensitive" } } } },
              { payment: { customer: { code: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.receipt.count({ where });
    const rows = await tx.receipt.findMany({
      where,
      include: {
        payment: {
          include: {
            branch: { select: { code: true, name: true } },
            customer: { select: { code: true, name: true } },
          },
        },
      },
      orderBy: [{ issuedAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        paymentId: row.paymentId,
        paymentNumber: row.payment.paymentNumber,
        paymentMethod: row.payment.paymentMethod,
        paymentStatus: row.payment.status,
        branchId: row.payment.branchId,
        branchCode: row.payment.branch.code,
        branchName: row.payment.branch.name,
        customerId: row.customerId,
        customerCode: row.payment.customer.code,
        customerName: row.payment.customer.name,
        receiptNumber: row.receiptNumber,
        issuedAt: row.issuedAt,
        amount: row.amount.toFixed(4),
        referenceNo: row.payment.referenceNo,
        notes: row.notes,
        issuedById: row.issuedById,
        createdAt: row.createdAt,
      })),
      totalItems,
    };
  }

  async findById(tenantId: string, receiptId: string): Promise<ReceiptDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.receipt.findUnique({
      where: { id: receiptId },
      include: {
        tenant: {
          select: { name: true, defaultCurrency: true, currencyScale: true },
        },
        payment: {
          include: {
            branch: { select: { code: true, name: true, address: true, phone: true } },
            customer: { select: { code: true, name: true, phone: true } },
            allocations: {
              include: { invoice: { select: { invoiceNumber: true } } },
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
    });
    if (!row || row.tenantId !== tenantId) {
      return null;
    }

    const footerSetting = await tx.setting.findFirst({
      where: { key: "receipt.footer_note" },
      select: { value: true },
    });
    const footerNote =
      typeof footerSetting?.value === "object" &&
      footerSetting.value !== null &&
      !Array.isArray(footerSetting.value) &&
      typeof (footerSetting.value as Record<string, unknown>)["text"] === "string"
        ? ((footerSetting.value as Record<string, unknown>)["text"] as string)
        : null;

    return {
      id: row.id,
      tenantId: row.tenantId,
      tenantName: row.tenant.name,
      defaultCurrency: row.tenant.defaultCurrency,
      currencyScale: row.tenant.currencyScale,
      paymentId: row.paymentId,
      paymentNumber: row.payment.paymentNumber,
      paymentMethod: row.payment.paymentMethod,
      paymentStatus: row.payment.status,
      branchId: row.payment.branchId,
      branchCode: row.payment.branch.code,
      branchName: row.payment.branch.name,
      branchAddress: row.payment.branch.address,
      branchPhone: row.payment.branch.phone,
      customerId: row.customerId,
      customerCode: row.payment.customer.code,
      customerName: row.payment.customer.name,
      customerPhone: row.payment.customer.phone,
      receiptNumber: row.receiptNumber,
      issuedAt: row.issuedAt,
      amount: row.amount.toFixed(4),
      referenceNo: row.payment.referenceNo,
      notes: row.notes,
      footerNote,
      issuedById: row.issuedById,
      createdAt: row.createdAt,
      allocatedInvoices: row.payment.allocations.map((alloc) => ({
        invoiceId: alloc.invoiceId,
        invoiceNumber: alloc.invoice.invoiceNumber,
        allocatedAmount: alloc.allocatedAmount.toFixed(4),
        reversedAt: alloc.reversedAt,
      })),
    };
  }
}
