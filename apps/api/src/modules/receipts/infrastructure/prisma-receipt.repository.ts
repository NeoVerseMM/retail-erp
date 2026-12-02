import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma-business/client.js";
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

function asJsonObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function readOptionalTrimmedString(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  if (typeof val !== "string") {
    return null;
  }
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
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

    const issuerIds = [...new Set(rows.map((row) => row.issuedById))];
    const userMap = new Map<string, string>();
    if (issuerIds.length > 0) {
      const users = await this.unitOfWork.getPlatformClient().user.findMany({
        where: { id: { in: issuerIds } },
        select: { id: true, fullName: true },
      });
      for (const user of users) {
        userMap.set(user.id, user.fullName);
      }
    }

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
        amount: row.amount.toFixed(2),
        referenceNo: row.payment.referenceNo,
        notes: row.notes,
        issuedById: row.issuedById,
        receivedByName: userMap.get(row.issuedById) ?? null,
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

    const platform = this.unitOfWork.getPlatformClient();
    const [tenant, issuerUser, settings] = await Promise.all([
      platform.tenant.findUnique({
        where: { id: row.tenantId },
        select: {
          name: true,
          nameSecondary: true,
          defaultCurrency: true,
          currencyScale: true,
        },
      }),
      platform.user.findUnique({
        where: { id: row.issuedById },
        select: { fullName: true },
      }),
      tx.setting.findMany({
        where: { key: { in: ["receipt.footer_note", "shop.profile"] } },
        select: { key: true, value: true },
      }),
    ]);
    if (!tenant) {
      return null;
    }

    const footerObj = asJsonObject(settings.find((s) => s.key === "receipt.footer_note")?.value);
    const shopProfileObj = asJsonObject(settings.find((s) => s.key === "shop.profile")?.value);
    const footerNote = readOptionalTrimmedString(footerObj, "text");

    return {
      id: row.id,
      tenantId: row.tenantId,
      tenantName: tenant.name,
      tenantNameSecondary: tenant.nameSecondary ?? null,
      defaultCurrency: tenant.defaultCurrency,
      currencyScale: tenant.currencyScale,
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
      shopTagline: readOptionalTrimmedString(shopProfileObj, "tagline"),
      shopPhone: readOptionalTrimmedString(shopProfileObj, "phone"),
      shopAddress: readOptionalTrimmedString(shopProfileObj, "address"),
      shopTaxId: readOptionalTrimmedString(shopProfileObj, "taxId"),
      shopFacebookPage: readOptionalTrimmedString(shopProfileObj, "facebookPage"),
      kbzPayPhone: readOptionalTrimmedString(shopProfileObj, "kbzPayPhone"),
      kbzPayName: readOptionalTrimmedString(shopProfileObj, "kbzPayName"),
      wavePayPhone: readOptionalTrimmedString(shopProfileObj, "wavePayPhone"),
      wavePayName: readOptionalTrimmedString(shopProfileObj, "wavePayName"),
      receiptHeaderNote: readOptionalTrimmedString(shopProfileObj, "receiptHeaderNote"),
      shopLogoUrl: readOptionalTrimmedString(shopProfileObj, "logoUrl"),
      issuedById: row.issuedById,
      receivedByName: issuerUser?.fullName ?? null,
      createdAt: row.createdAt,
      allocatedInvoices: row.payment.allocations.map((alloc) => ({
        invoiceId: alloc.invoiceId,
        invoiceNumber: alloc.invoice.invoiceNumber,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        reversedAt: alloc.reversedAt,
      })),
    };
  }
}
