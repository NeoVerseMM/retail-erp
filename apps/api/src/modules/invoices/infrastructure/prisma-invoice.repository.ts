import { Injectable, Optional } from "@nestjs/common";
import {
  compareDecimal,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  formatBaseQuantity,
  formatInvoiceDescriptionSnapshot,
  roundMoney,
  roundMoneyForCurrency,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { CustomerPaymentMethodValue } from "../../payments/domain/payment-allocator.js";
import type {
  CartResolutionContext,
  CartResolvedLineMeta,
  HistoricalInvoiceContext,
  InvoiceDetailRecord,
  InvoicePrintDataRecord,
  InvoiceRepositoryPort,
  InvoiceSummaryRecord,
  ListInvoicesFilter,
  ListSalesReturnsFilter,
  LockedDiscountOverrideRow,
  LockedDraftInvoiceState,
  LockedInvoiceVoidState,
  PlatformApproverCandidate,
  SalesReturnRecord,
} from "../domain/invoice.repository.js";
import type {
  ReturnSettlementTypeValue,
  ReturnableInvoiceSnapshot,
} from "../domain/sales-return-calculator.js";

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
export class PrismaInvoiceRepository implements InvoiceRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  private async resolveTenantCurrencyScale(tenantId: string): Promise<number> {
    if (this.tenantCalendar) {
      const calendar = await this.tenantCalendar.getTenantCalendar(tenantId);
      return calendar.currencyScale;
    }
    const tenant = await this.unitOfWork.getPlatformClient().tenant.findUnique({
      where: { id: tenantId },
      select: { currencyScale: true },
    });
    return tenant?.currencyScale ?? 2;
  }

  async list(filter: ListInvoicesFilter): Promise<{
    readonly items: readonly InvoiceSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.InvoiceWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.sourceType ? { sourceType: filter.sourceType } : {}),
      ...(filter.unpaidOnly
        ? { status: { in: ["FINALIZED", "MIGRATED"] }, outstandingAmount: { gt: 0 } }
        : {}),
      ...(filter.from || filter.to
        ? {
            issuedAt: {
              ...(filter.from ? { gte: filter.from } : {}),
              ...(filter.to ? { lte: filter.to } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: "insensitive" } },
              { originalInvoiceNumber: { contains: search, mode: "insensitive" } },
              { customer: { name: { contains: search, mode: "insensitive" } } },
              { customer: { code: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.invoice.count({ where });
    const rows = await tx.invoice.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
      },
      orderBy: [{ issuedAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapSummary(row)),
      totalItems,
    };
  }

  async findDetailById(id: string): Promise<InvoiceDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.invoice.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        items: {
          include: { unit: { select: { code: true, allowsDecimal: true } } },
          orderBy: { id: "asc" },
        },
        discounts: { orderBy: { createdAt: "asc" } },
        allocations: {
          include: {
            payment: { select: { paymentNumber: true, paymentMethod: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        returns: {
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!row) {
      return null;
    }

    const platform = this.unitOfWork.getPlatformClient();
    const userIds = [
      ...new Set([row.createdById, row.voidedById].filter((v): v is string => Boolean(v))),
    ];
    const users =
      userIds.length > 0
        ? await platform.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true },
          })
        : [];
    const userMap = new Map(users.map((u) => [u.id, u.fullName]));

    return {
      ...this.mapSummary(row),
      cashierName: userMap.get(row.createdById) ?? null,
      voidedById: row.voidedById,
      voidedByName: row.voidedById ? (userMap.get(row.voidedById) ?? null) : null,
      voidReason: row.voidReason,
      notes: row.notes,
      version: row.version,
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        descriptionSnapshot: item.descriptionSnapshot,
        unitId: item.unitId,
        unitCode: item.unit.code,
        unitAllowsDecimal: item.unit.allowsDecimal,
        quantity: item.quantity.toFixed(4),
        conversionFactor: item.conversionFactor.toFixed(6),
        baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
        catalogUnitPrice: item.catalogUnitPrice.toFixed(2),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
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
        appliedById: d.appliedById,
        approvedById: d.approvedById,
        createdAt: d.createdAt,
      })),
      paymentAllocations: row.allocations.map((alloc) => ({
        id: alloc.id,
        paymentId: alloc.paymentId,
        paymentNumber: alloc.payment.paymentNumber,
        paymentMethod: alloc.payment.paymentMethod,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        reversedAt: alloc.reversedAt,
        createdAt: alloc.createdAt,
      })),
      returns: row.returns.map((ret) => ({
        id: ret.id,
        returnNumber: ret.returnNumber,
        totalRefundAmount: ret.totalRefundAmount.toFixed(2),
        settlementType: ret.settlementType,
        createdAt: ret.createdAt,
      })),
    };
  }

  async findPrintDataById(
    tenantId: string,
    invoiceId: string,
  ): Promise<InvoicePrintDataRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        branch: { select: { code: true, name: true, address: true, phone: true } },
        customer: {
          select: {
            code: true,
            name: true,
            nameSecondary: true,
            phone: true,
            address: true,
            isWalkIn: true,
            creditDays: true,
          },
        },
        items: {
          include: {
            product: { select: { sku: true } },
            unit: { select: { code: true } },
          },
          orderBy: { id: "asc" },
        },
        allocations: {
          where: { reversedAt: null },
          include: {
            payment: {
              select: {
                id: true,
                paymentNumber: true,
                paymentMethod: true,
                referenceNo: true,
                paidAt: true,
                createdById: true,
                receipts: {
                  orderBy: { createdAt: "desc" },
                  take: 1,
                  select: { id: true, receiptNumber: true },
                },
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

    const platform = this.unitOfWork.getPlatformClient();
    const staffIds = [
      ...new Set([row.createdById, ...row.allocations.map((alloc) => alloc.payment.createdById)]),
    ];

    const settings = await tx.setting.findMany({
      where: { key: { in: ["receipt.footer_note", "shop.profile", "inventory.quantity_scale"] } },
      select: { key: true, value: true },
    });
    const openArAgg = await tx.invoice.aggregate({
      where: {
        customerId: row.customerId,
        status: { in: ["FINALIZED", "MIGRATED"] },
      },
      _sum: { outstandingAmount: true },
    });
    const printAgg = await tx.documentPrintLog.aggregate({
      where: {
        tenantId,
        documentType: "INVOICE",
        documentId: row.id,
      },
      _count: { _all: true },
      _max: { printedAt: true },
    });
    const tenant = await platform.tenant.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        nameSecondary: true,
        defaultCurrency: true,
        currencyScale: true,
      },
    });
    const users =
      staffIds.length > 0
        ? await platform.user.findMany({
            where: { id: { in: staffIds } },
            select: { id: true, fullName: true },
          })
        : [];

    if (!tenant) {
      return null;
    }

    const userMap = new Map(users.map((u) => [u.id, u.fullName]));
    const footerObj = asJsonObject(settings.find((s) => s.key === "receipt.footer_note")?.value);
    const shopProfileObj = asJsonObject(settings.find((s) => s.key === "shop.profile")?.value);
    const qtyScaleObj = asJsonObject(
      settings.find((s) => s.key === "inventory.quantity_scale")?.value,
    );
    const rawQtyScale = qtyScaleObj["scale"];
    const quantityScale =
      typeof rawQtyScale === "number" && Number.isInteger(rawQtyScale) && rawQtyScale >= 0
        ? Math.min(rawQtyScale, 4)
        : DEFAULT_QUANTITY_DISPLAY_SCALE;

    const lineDiscountTotal = roundMoneyForCurrency(
      sumMoney(
        row.items.map((item) => item.itemDiscountAmount.toFixed(2)),
        2,
      ),
      tenant.currencyScale,
    );
    const invoiceDiscountAmount = roundMoneyForCurrency(
      subtractMoney(row.discountTotal.toFixed(2), lineDiscountTotal, 2),
      tenant.currencyScale,
    );

    return {
      tenantId: row.tenantId,
      tenantName: tenant.name,
      tenantNameSecondary: tenant.nameSecondary ?? null,
      defaultCurrency: tenant.defaultCurrency,
      currencyScale: tenant.currencyScale,
      quantityScale,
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
      footerNote: readOptionalTrimmedString(footerObj, "text"),
      invoiceId: row.id,
      invoiceNumber: row.invoiceNumber,
      originalInvoiceNumber: row.originalInvoiceNumber,
      sourceType: row.sourceType,
      status: row.status,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      branchAddress: row.branch.address,
      branchPhone: row.branch.phone,
      customerId: row.customerId,
      customerCode: row.customer.code,
      customerName: row.customer.name,
      customerNameSecondary: row.customer.nameSecondary,
      customerPhone: row.customer.phone,
      customerAddress: row.customer.address,
      customerIsWalkIn: row.customer.isWalkIn,
      customerCreditDays: row.customer.creditDays,
      customerOpenArBalance: (openArAgg._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
      issuedAt: row.issuedAt,
      dueAt: row.dueAt,
      finalizedAt: row.finalizedAt,
      cashierId: row.createdById,
      cashierName: userMap.get(row.createdById) ?? null,
      notes: row.notes,
      subtotal: row.subtotal.toFixed(2),
      lineDiscountTotal,
      invoiceDiscountAmount,
      discountTotal: row.discountTotal.toFixed(2),
      taxTotal: row.taxTotal.toFixed(2),
      grandTotal: row.grandTotal.toFixed(2),
      paidTotal: row.paidTotal.toFixed(2),
      creditedTotal: row.creditedTotal.toFixed(2),
      returnedTotal: row.returnedTotal.toFixed(2),
      outstandingAmount: row.outstandingAmount.toFixed(2),
      printCount: printAgg._count._all,
      lastPrintedAt: printAgg._max.printedAt ?? null,
      items: row.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.product?.sku ?? null,
        descriptionSnapshot: item.descriptionSnapshot,
        unitCode: item.unit.code,
        quantity: item.quantity.toFixed(4),
        catalogUnitPrice: item.catalogUnitPrice.toFixed(2),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
        itemDiscountAmount: item.itemDiscountAmount.toFixed(2),
        discountAmount: item.discountAmount.toFixed(2),
        taxAmount: item.taxAmount.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
      })),
      payments: row.allocations.map((alloc) => ({
        paymentId: alloc.payment.id,
        paymentNumber: alloc.payment.paymentNumber,
        receiptId: alloc.payment.receipts[0]?.id ?? null,
        receiptNumber: alloc.payment.receipts[0]?.receiptNumber ?? null,
        paymentMethod: alloc.payment.paymentMethod,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        referenceNo: alloc.payment.referenceNo,
        paidAt: alloc.payment.paidAt,
        receivedByName: userMap.get(alloc.payment.createdById) ?? null,
      })),
    };
  }

  async findBranchIdById(invoiceId: string): Promise<string | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.invoice.findUnique({
      where: { id: invoiceId },
      select: { branchId: true },
    });
    return row?.branchId ?? null;
  }

  async findPreCheckById(invoiceId: string): Promise<{
    readonly branchId: string;
    readonly customerId: string;
    readonly issuedAt: Date;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.invoice.findUnique({
      where: { id: invoiceId },
      select: { branchId: true, customerId: true, issuedAt: true },
    });
    return row;
  }

  async findDraftSaleBranchAndStatus(
    saleId: string,
  ): Promise<{ readonly branchId: string; readonly status: string } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.sale.findUnique({
      where: { id: saleId },
      select: { branchId: true, status: true },
    });
    return row;
  }

  async resolveCartContext(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly items: ReadonlyArray<{ readonly productId: string; readonly unitId?: string }>;
  }): Promise<CartResolutionContext> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyScale = await this.resolveTenantCurrencyScale(input.tenantId);

    const branch = await tx.branch.findUnique({
      where: { id: input.branchId },
      select: { id: true, code: true, name: true, isActive: true, archivedAt: true },
    });
    if (!branch || !branch.isActive || branch.archivedAt !== null) {
      throw new ValidationDomainError(
        `Branch "${input.branchId}" does not exist or is inactive.`,
        "INVALID_BRANCH",
      );
    }

    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
      select: {
        id: true,
        code: true,
        name: true,
        isWalkIn: true,
        creditLimit: true,
        creditDays: true,
        isActive: true,
        archivedAt: true,
      },
    });
    if (!customer) {
      throw new NotFoundDomainError(
        `Customer "${input.customerId}" not found.`,
        "CUSTOMER_NOT_FOUND",
      );
    }
    if (!customer.isActive || customer.archivedAt !== null) {
      throw new ValidationDomainError(
        `Customer "${input.customerId}" is inactive or archived.`,
        "INACTIVE_CUSTOMER",
      );
    }

    const openArAgg = await tx.invoice.aggregate({
      where: {
        customerId: customer.id,
        status: { in: ["FINALIZED", "MIGRATED"] },
      },
      _sum: { outstandingAmount: true },
    });
    const customerOpenArBalance = (
      openArAgg._sum.outstandingAmount ?? new Prisma.Decimal(0)
    ).toFixed(2);

    const cartSettings = await tx.setting.findMany({
      where: {
        key: {
          in: [
            "tax.default_rate_percent",
            "pos.require_manager_pin_for_override",
            "inventory.allow_negative_stock",
          ],
        },
      },
      select: { key: true, value: true },
    });
    const settingByKey = new Map(cartSettings.map((s) => [s.key, s.value]));

    const taxSettingVal = settingByKey.get("tax.default_rate_percent");
    const tenantDefaultTaxRate =
      typeof taxSettingVal === "object" &&
      taxSettingVal !== null &&
      !Array.isArray(taxSettingVal) &&
      typeof (taxSettingVal as Record<string, unknown>)["ratePercent"] === "string"
        ? ((taxSettingVal as Record<string, unknown>)["ratePercent"] as string)
        : "0.00";

    const pinSettingVal = settingByKey.get("pos.require_manager_pin_for_override");
    const requireManagerPinForOverride =
      typeof pinSettingVal === "object" &&
      pinSettingVal !== null &&
      !Array.isArray(pinSettingVal) &&
      (pinSettingVal as Record<string, unknown>)["enabled"] === true;

    const negSettingVal = settingByKey.get("inventory.allow_negative_stock");
    const allowNegativeStock =
      typeof negSettingVal === "object" &&
      negSettingVal !== null &&
      !Array.isArray(negSettingVal) &&
      (negSettingVal as Record<string, unknown>)["enabled"] === true;

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      include: {
        baseUnit: { select: { id: true, code: true, allowsDecimal: true } },
        unitConversions: {
          include: { unit: { select: { id: true, code: true, allowsDecimal: true } } },
        },
        inventoryBalances: {
          where: { branchId: input.branchId },
          select: { quantityOnHand: true, reservedQuantity: true },
        },
      },
    });
    const productById = new Map(products.map((p) => [p.id, p]));

    const lines: CartResolvedLineMeta[] = input.items.map((item) => {
      const product = productById.get(item.productId);
      if (!product) {
        throw new NotFoundDomainError(
          `Product "${item.productId}" not found.`,
          "PRODUCT_NOT_FOUND",
        );
      }
      if (!product.isActive || product.archivedAt !== null) {
        throw new ValidationDomainError(
          `Product "${product.sku}" is archived or inactive.`,
          "INACTIVE_PRODUCT",
        );
      }

      const invRow = product.inventoryBalances[0];
      const availableBranchStock = invRow
        ? formatBaseQuantity(invRow.quantityOnHand.minus(invRow.reservedQuantity).toString())
        : "0.0000";

      const bilingualSnapshot = formatInvoiceDescriptionSnapshot(
        product.name,
        product.nameSecondary,
      );

      if (!item.unitId || item.unitId === product.baseUnitId) {
        return {
          productId: product.id,
          sku: product.sku,
          unitId: product.baseUnit.id,
          unitCode: product.baseUnit.code,
          descriptionSnapshot: bilingualSnapshot,
          unitAllowsDecimal: product.baseUnit.allowsDecimal,
          conversionFactor: "1.000000",
          catalogUnitPrice: roundMoneyForCurrency(
            product.defaultSellingPrice.toFixed(2),
            currencyScale,
          ),
          productTaxRate: product.taxRate.toFixed(2),
          isTaxExempt: product.isTaxExempt,
          availableBranchStock,
        };
      }

      const conversion = product.unitConversions.find((c) => c.unitId === item.unitId);
      if (!conversion) {
        throw new ValidationDomainError(
          `Unit "${item.unitId}" is not configured for product "${product.sku}".`,
          "INVALID_PRODUCT_UNIT",
        );
      }

      const factor = conversion.factorToBase.toFixed(6);
      const catalogUnitPrice = conversion.defaultUnitPrice
        ? roundMoneyForCurrency(conversion.defaultUnitPrice.toFixed(2), currencyScale)
        : roundMoneyForCurrency(
            toDecimal(product.defaultSellingPrice.toFixed(2)).times(factor),
            currencyScale,
          );

      return {
        productId: product.id,
        sku: product.sku,
        unitId: conversion.unit.id,
        unitCode: conversion.unit.code,
        descriptionSnapshot: bilingualSnapshot,
        unitAllowsDecimal: conversion.unit.allowsDecimal,
        conversionFactor: factor,
        catalogUnitPrice,
        productTaxRate: product.taxRate.toFixed(2),
        isTaxExempt: product.isTaxExempt,
        availableBranchStock,
      };
    });

    return {
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      customerIsWalkIn: customer.isWalkIn,
      customerCreditLimit: customer.creditLimit ? customer.creditLimit.toFixed(2) : null,
      customerCreditDays: customer.creditDays,
      customerOpenArBalance,
      tenantDefaultTaxRate,
      currencyScale,
      requireManagerPinForOverride,
      allowNegativeStock,
      lines,
    };
  }

  async getStaffBranchAuthz(
    tenantId: string,
    membershipId: string,
    branchId: string,
  ): Promise<{
    readonly hasBranchAccess: boolean;
    readonly permissions: readonly string[];
    readonly maxDiscountPercent: string;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const assignments = await tx.membershipRoleAssignment.findMany({
      where: {
        tenantId,
        membershipId,
        OR: [{ branchId: null }, { branchId }],
      },
      include: {
        role: {
          include: {
            rolePermissions: { include: { permission: { select: { code: true } } } },
          },
        },
      },
    });

    if (assignments.length === 0) {
      return { hasBranchAccess: false, permissions: [], maxDiscountPercent: "0.00" };
    }

    const perms = new Set<string>();
    let maxDiscount = toDecimal("0.00");
    for (const assignment of assignments) {
      const cap = toDecimal(assignment.role.maxDiscountPercent.toFixed(2));
      if (cap.gt(maxDiscount)) {
        maxDiscount = cap;
      }
      for (const rp of assignment.role.rolePermissions) {
        perms.add(rp.permission.code);
      }
    }

    return {
      hasBranchAccess: true,
      permissions: [...perms].sort(),
      maxDiscountPercent: maxDiscount.toFixed(2),
    };
  }

  async findApproverCandidateByEmail(
    email: string,
    tenantId: string,
  ): Promise<PlatformApproverCandidate | null> {
    const client = this.unitOfWork.getPlatformClient();
    const user = await client.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { tenantId },
          take: 1,
        },
      },
    });
    if (!user) {
      return null;
    }
    const membership = user.memberships[0] ?? null;
    return {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      passwordHash: user.passwordHash,
      isUserActive: user.isActive,
      lockedUntil: user.lockedUntil,
      membershipId: membership?.id ?? null,
      membershipStatus: membership?.status ?? null,
    };
  }

  async recordApproverFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const rows = await tx.$queryRaw<Array<{ is_locked: boolean }>>`
        UPDATE "platform"."users"
        SET
          "failed_login_attempts" = CASE
            WHEN "locked_until" IS NOT NULL AND "locked_until" <= now() THEN 1
            ELSE "failed_login_attempts" + 1
          END,
          "locked_until" = CASE
            WHEN (
              CASE
                WHEN "locked_until" IS NOT NULL AND "locked_until" <= now() THEN 1
                ELSE "failed_login_attempts" + 1
              END
            ) >= ${maxAttempts}::int
              THEN now() + (${lockMinutes}::int * interval '1 minute')
            ELSE NULL
          END,
          "updated_at" = now()
        WHERE "id" = ${userId}::uuid
        RETURNING ("locked_until" IS NOT NULL) AS is_locked
      `;
      return Boolean(rows[0]?.is_locked);
    });
  }

  async resetApproverFailedLogin(userId: string): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.user.update({
        where: { id: userId },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    });
  }

  async createDiscountOverrideApproval(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly saleId: string | null;
    readonly tokenHash: string;
    readonly cartPayloadHash: string;
    readonly effectiveDiscountPercent: string;
    readonly approvedDiscountTotal: string;
    readonly reason: string;
    readonly requestedById: string;
    readonly approvedById: string;
    readonly expiresAt: Date;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.discountOverrideApproval.create({
      data: input,
    });
  }

  async lockDiscountOverrideByTokenHash(
    tenantId: string,
    tokenHash: string,
  ): Promise<LockedDiscountOverrideRow | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        sale_id: string | null;
        cart_payload_hash: string;
        effective_discount_percent: Prisma.Decimal;
        approved_discount_total: Prisma.Decimal;
        requested_by_id: string;
        approved_by_id: string;
        expires_at: Date;
        consumed_at: Date | null;
      }>
    >`
      SELECT
        id,
        branch_id,
        sale_id,
        cart_payload_hash,
        effective_discount_percent,
        approved_discount_total,
        requested_by_id,
        approved_by_id,
        expires_at,
        consumed_at
      FROM business.discount_override_approvals
      WHERE tenant_id = ${tenantId}::uuid
        AND token_hash = ${tokenHash}
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      branchId: row.branch_id,
      saleId: row.sale_id,
      cartPayloadHash: row.cart_payload_hash,
      effectiveDiscountPercent: new Prisma.Decimal(row.effective_discount_percent).toFixed(2),
      approvedDiscountTotal: new Prisma.Decimal(row.approved_discount_total).toFixed(2),
      requestedById: row.requested_by_id,
      approvedById: row.approved_by_id,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
    };
  }

  async markDiscountOverrideConsumed(
    overrideId: string,
    consumedByInvoiceId: string,
  ): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.discountOverrideApproval.update({
      where: { id: overrideId },
      data: {
        consumedAt: new Date(),
        consumedByInvoiceId,
      },
    });
  }

  async lockCustomerCreditSnapshot(
    tenantId: string,
    customerId: string,
  ): Promise<{
    readonly id: string;
    readonly isWalkIn: boolean;
    readonly creditLimit: string | null;
    readonly creditDays: number;
    readonly openArBalance: string;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const custRows = await tx.$queryRaw<
      Array<{
        id: string;
        is_walk_in: boolean;
        credit_limit: Prisma.Decimal | null;
        credit_days: number;
        is_active: boolean;
        archived_at: Date | null;
      }>
    >`
      SELECT id, is_walk_in, credit_limit, credit_days, is_active, archived_at
      FROM business.customers
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${customerId}::uuid
      FOR UPDATE
    `;
    const customer = custRows[0];
    if (!customer) {
      throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
    }
    if (!customer.is_active || customer.archived_at !== null) {
      throw new ValidationDomainError(
        `Customer "${customerId}" is inactive or archived.`,
        "INACTIVE_CUSTOMER",
      );
    }

    const arRows = await tx.$queryRaw<Array<{ open_ar: Prisma.Decimal }>>`
      SELECT COALESCE(SUM(outstanding_amount), 0) AS open_ar
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND customer_id = ${customerId}::uuid
        AND status IN ('FINALIZED'::"business"."InvoiceStatus", 'MIGRATED'::"business"."InvoiceStatus")
    `;

    return {
      id: customer.id,
      isWalkIn: customer.is_walk_in,
      creditLimit: customer.credit_limit
        ? new Prisma.Decimal(customer.credit_limit).toFixed(2)
        : null,
      creditDays: customer.credit_days,
      openArBalance: new Prisma.Decimal(arRows[0]?.open_ar ?? 0).toFixed(2),
    };
  }

  async createDraftInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
    } | null;
  }): Promise<InvoiceDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.invoice.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        invoiceNumber: null,
        sourceType: "LIVE_SALE",
        status: "DRAFT",
        issuedAt: input.issuedAt,
        dueAt: input.dueAt,
        subtotal: input.subtotal,
        discountTotal: input.discountTotal,
        taxTotal: input.taxTotal,
        grandTotal: input.grandTotal,
        paidTotal: "0.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: input.grandTotal,
        notes: input.notes,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.invoiceItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          invoiceId: input.id,
          productId: item.productId,
          descriptionSnapshot: item.descriptionSnapshot,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType ?? null,
          discountValue: item.discountValue ?? null,
          itemDiscountAmount: item.itemDiscountAmount ?? "0.00",
          discountAmount: item.discountAmount,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    if (input.invoiceDiscount) {
      await tx.invoiceDiscount.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          invoiceId: input.id,
          discountType: input.invoiceDiscount.discountType,
          discountValue: input.invoiceDiscount.discountValue,
          computedAmount: input.invoiceDiscount.computedAmount,
          reason: input.invoiceDiscount.reason,
          appliedById: input.invoiceDiscount.appliedById,
        },
      });
    }

    const reloaded = await this.findDetailById(input.id);
    if (!reloaded) {
      throw new Error("Created draft invoice could not be reloaded.");
    }
    return reloaded;
  }

  async lockDraftInvoiceForUpdate(
    tenantId: string,
    invoiceId: string,
  ): Promise<LockedDraftInvoiceState | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        customer_id: string;
        sale_id: string | null;
        status: LockedDraftInvoiceState["status"];
        issued_at: Date;
        due_at: Date | null;
        notes: string | null;
      }>
    >`
      SELECT id, branch_id, customer_id, sale_id, status, issued_at, due_at, notes
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }

    const items = await tx.invoiceItem.findMany({
      where: { invoiceId },
      orderBy: { id: "asc" },
    });
    const discount = await tx.invoiceDiscount.findFirst({
      where: { invoiceId },
      orderBy: { createdAt: "asc" },
    });

    return {
      id: row.id,
      branchId: row.branch_id,
      customerId: row.customer_id,
      saleId: row.sale_id,
      status: row.status,
      issuedAt: row.issued_at,
      dueAt: row.due_at,
      notes: row.notes,
      items: items.map((item) => ({
        productId: item.productId,
        unitId: item.unitId,
        descriptionSnapshot: item.descriptionSnapshot,
        quantity: item.quantity.toFixed(4),
        actualUnitPrice: item.actualUnitPrice.toFixed(2),
        discountType: item.discountType,
        discountValue: item.discountValue ? item.discountValue.toFixed(2) : null,
      })),
      discount: discount
        ? {
            discountType: discount.discountType,
            discountValue: discount.discountValue.toFixed(2),
            reason: discount.reason,
            appliedById: discount.appliedById,
          }
        : null,
    };
  }

  async replaceDraftInvoice(input: {
    readonly tenantId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly skipReload: true;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord | null>;
  async replaceDraftInvoice(input: {
    readonly tenantId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly skipReload?: false;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord>;
  async replaceDraftInvoice(input: {
    readonly tenantId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly skipReload?: boolean;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.invoiceItem.deleteMany({ where: { invoiceId: input.invoiceId } });
    await tx.invoiceDiscount.deleteMany({ where: { invoiceId: input.invoiceId } });

    await tx.invoice.update({
      where: { id: input.invoiceId },
      data: {
        customerId: input.customerId,
        dueAt: input.dueAt,
        subtotal: input.subtotal,
        discountTotal: input.discountTotal,
        taxTotal: input.taxTotal,
        grandTotal: input.grandTotal,
        outstandingAmount: input.grandTotal,
        notes: input.notes,
      },
    });

    if (input.items.length > 0) {
      await tx.invoiceItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          invoiceId: input.invoiceId,
          productId: item.productId,
          descriptionSnapshot: item.descriptionSnapshot,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType ?? null,
          discountValue: item.discountValue ?? null,
          itemDiscountAmount: item.itemDiscountAmount ?? "0.00",
          discountAmount: item.discountAmount,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
          priceOverrideApprovedById: item.priceOverrideApprovedById ?? null,
        })),
      });
    }

    if (input.invoiceDiscount) {
      await tx.invoiceDiscount.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          invoiceId: input.invoiceId,
          discountType: input.invoiceDiscount.discountType,
          discountValue: input.invoiceDiscount.discountValue,
          computedAmount: input.invoiceDiscount.computedAmount,
          reason: input.invoiceDiscount.reason,
          appliedById: input.invoiceDiscount.appliedById,
          approvedById: input.invoiceDiscount.approvedById ?? null,
        },
      });
    }

    if (input.skipReload) {
      return null;
    }

    const reloaded = await this.findDetailById(input.invoiceId);
    if (!reloaded) {
      throw new Error("Updated draft invoice could not be reloaded.");
    }
    return reloaded;
  }

  async createAndFinalizeInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly saleId: string | null;
    readonly invoiceNumber: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly finalizedAt: Date;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly createdById: string;
    readonly overrideApprovedById: string | null;
    readonly cashierSessionId?: string | null;
    readonly skipReload?: boolean;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Create as DRAFT first so invoice_items / invoice_discounts triggers permit child inserts, then transition DRAFT -> FINALIZED.
    await tx.invoice.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: input.saleId,
        cashierSessionId: input.cashierSessionId ?? null,
        invoiceNumber: null,
        sourceType: "LIVE_SALE",
        status: "DRAFT",
        issuedAt: input.issuedAt,
        dueAt: input.dueAt,
        subtotal: input.subtotal,
        discountTotal: input.discountTotal,
        taxTotal: input.taxTotal,
        grandTotal: input.grandTotal,
        paidTotal: "0.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: input.grandTotal,
        notes: input.notes,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.invoiceItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          invoiceId: input.id,
          productId: item.productId,
          descriptionSnapshot: item.descriptionSnapshot,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType ?? null,
          discountValue: item.discountValue ?? null,
          itemDiscountAmount: item.itemDiscountAmount ?? "0.00",
          discountAmount: item.discountAmount,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
          priceOverrideApprovedById:
            compareDecimal(item.actualUnitPrice, item.catalogUnitPrice) < 0 ||
            compareDecimal(item.itemDiscountAmount ?? "0.00", "0") > 0
              ? input.overrideApprovedById
              : null,
        })),
      });
    }

    if (input.invoiceDiscount) {
      await tx.invoiceDiscount.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          invoiceId: input.id,
          discountType: input.invoiceDiscount.discountType,
          discountValue: input.invoiceDiscount.discountValue,
          computedAmount: input.invoiceDiscount.computedAmount,
          reason: input.invoiceDiscount.reason,
          appliedById: input.invoiceDiscount.appliedById,
          approvedById: input.invoiceDiscount.approvedById,
        },
      });
    }

    await tx.invoice.update({
      where: { id: input.id },
      data: {
        invoiceNumber: input.invoiceNumber,
        status: "FINALIZED",
        finalizedAt: input.finalizedAt,
      },
    });

    if (input.skipReload) {
      return null;
    }

    const reloaded = await this.findDetailById(input.id);
    if (!reloaded) {
      throw new Error("Finalized invoice could not be reloaded.");
    }
    return reloaded;
  }

  async markDraftInvoiceFinalized(input: {
    readonly invoiceId: string;
    readonly invoiceNumber: string;
    readonly issuedAt: Date;
    readonly finalizedAt: Date;
    readonly cashierSessionId?: string | null;
    readonly skipReload?: boolean;
  }): Promise<InvoiceDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.invoice.update({
      where: { id: input.invoiceId },
      data: {
        invoiceNumber: input.invoiceNumber,
        status: "FINALIZED",
        issuedAt: input.issuedAt,
        finalizedAt: input.finalizedAt,
        ...(input.cashierSessionId !== undefined
          ? { cashierSessionId: input.cashierSessionId }
          : {}),
        version: { increment: 1 },
      },
    });

    if (input.skipReload) {
      return null;
    }

    const reloaded = await this.findDetailById(input.invoiceId);
    if (!reloaded) {
      throw new Error("Finalized invoice could not be reloaded.");
    }
    return reloaded;
  }

  async deleteDraftInvoice(tenantId: string, invoiceId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.invoiceItem.deleteMany({
      where: { tenantId, invoiceId },
    });
    await tx.invoiceDiscount.deleteMany({
      where: { tenantId, invoiceId },
    });
    await tx.invoice.deleteMany({
      where: { tenantId, id: invoiceId, status: "DRAFT" },
    });
  }

  async lockInvoiceForVoid(
    tenantId: string,
    invoiceId: string,
  ): Promise<LockedInvoiceVoidState | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        customer_id: string;
        sale_id: string | null;
        source_type: LockedInvoiceVoidState["sourceType"];
        status: LockedInvoiceVoidState["status"];
        finalized_at: Date | null;
        paid_total: Prisma.Decimal;
        returned_total: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        branch_id,
        customer_id,
        sale_id,
        source_type,
        status,
        finalized_at,
        paid_total,
        returned_total
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }

    const voidSetting = await tx.setting.findFirst({
      where: { key: "invoices.void_window_hours" },
      select: { value: true },
    });
    const rawHours =
      typeof voidSetting?.value === "object" &&
      voidSetting.value !== null &&
      !Array.isArray(voidSetting.value) &&
      typeof (voidSetting.value as Record<string, unknown>)["hours"] === "number"
        ? ((voidSetting.value as Record<string, unknown>)["hours"] as number)
        : 24;

    const itemRows = await tx.invoiceItem.findMany({
      where: { invoiceId },
      select: { productId: true, baseQuantity: true },
    });

    const qtyByProduct = new Map<string, string>();
    for (const item of itemRows) {
      if (!item.productId) continue;
      const prev = qtyByProduct.get(item.productId) ?? "0.0000";
      qtyByProduct.set(
        item.productId,
        formatBaseQuantity(toDecimal(prev).plus(toDecimal(item.baseQuantity.toString()))),
      );
    }

    const restockItems = [...qtyByProduct.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([productId, baseQuantity]) => ({ productId, baseQuantity }));

    return {
      id: row.id,
      branchId: row.branch_id,
      customerId: row.customer_id,
      saleId: row.sale_id,
      sourceType: row.source_type,
      status: row.status,
      finalizedAt: row.finalized_at,
      paidTotal: new Prisma.Decimal(row.paid_total).toFixed(2),
      returnedTotal: new Prisma.Decimal(row.returned_total).toFixed(2),
      voidWindowHours: rawHours,
      restockItems,
    };
  }

  async markInvoiceVoided(input: {
    readonly invoiceId: string;
    readonly saleId: string | null;
    readonly voidedAt: Date;
    readonly voidedById: string;
    readonly voidReason: string;
  }): Promise<InvoiceDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.invoice.update({
      where: { id: input.invoiceId },
      data: {
        status: "VOIDED",
        outstandingAmount: "0.00",
        voidedAt: input.voidedAt,
        voidedById: input.voidedById,
        voidReason: input.voidReason,
        version: { increment: 1 },
      },
    });

    if (input.saleId) {
      await tx.sale.update({
        where: { id: input.saleId },
        data: { status: "VOIDED" },
      });
    }

    const reloaded = await this.findDetailById(input.invoiceId);
    if (!reloaded) {
      throw new Error("Voided invoice could not be reloaded.");
    }
    return reloaded;
  }

  async listSalesReturns(filter: ListSalesReturnsFilter): Promise<{
    readonly items: readonly SalesReturnRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);

    const where: Prisma.SalesReturnWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.invoiceId ? { invoiceId: filter.invoiceId } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
    };

    const totalItems = await tx.salesReturn.count({ where });
    const rows = await tx.salesReturn.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        invoice: { select: { invoiceNumber: true } },
        cashierSession: { select: { sessionNumber: true } },
        items: {
          include: {
            unit: { select: { code: true } },
            invoiceItem: { select: { descriptionSnapshot: true, quantity: true } },
            product: {
              select: {
                sku: true,
                baseUnit: { select: { code: true } },
              },
            },
          },
          orderBy: { id: "asc" },
        },
      },
      orderBy: [{ createdAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapSalesReturn(row)),
      totalItems,
    };
  }

  async findSalesReturnById(id: string): Promise<SalesReturnRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.salesReturn.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        invoice: { select: { invoiceNumber: true } },
        cashierSession: { select: { sessionNumber: true } },
        items: {
          include: {
            unit: { select: { code: true } },
            invoiceItem: { select: { descriptionSnapshot: true, quantity: true } },
            product: {
              select: {
                sku: true,
                baseUnit: { select: { code: true } },
              },
            },
          },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!row) {
      return null;
    }

    const productIds = [
      ...new Set(
        row.items.map((item) => item.productId).filter((pid): pid is string => Boolean(pid)),
      ),
    ];
    const [stockRows, creatorUser] = await Promise.all([
      productIds.length > 0
        ? tx.inventory.findMany({
            where: { branchId: row.branchId, productId: { in: productIds } },
            select: { productId: true, quantityOnHand: true },
          })
        : Promise.resolve([]),
      this.unitOfWork
        .getPlatformClient()
        .user.findUnique({
          where: { id: row.createdById },
          select: { fullName: true },
        })
        .catch(() => null),
    ]);
    const stockByProductId = new Map(
      stockRows.map((sl) => [sl.productId, formatBaseQuantity(sl.quantityOnHand.toString())]),
    );

    return this.mapSalesReturn(row, {
      createdByName: creatorUser?.fullName ?? null,
      stockByProductId,
    });
  }

  async lockInvoiceForReturn(
    tenantId: string,
    invoiceId: string,
  ): Promise<ReturnableInvoiceSnapshot | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const headerRows = await tx.$queryRaw<
      Array<{
        id: string;
        branch_id: string;
        customer_id: string;
        source_type: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
        status: ReturnableInvoiceSnapshot["status"];
        grand_total: Prisma.Decimal;
        paid_total: Prisma.Decimal;
        credited_total: Prisma.Decimal;
        returned_total: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        branch_id,
        customer_id,
        source_type,
        status,
        grand_total,
        paid_total,
        credited_total,
        returned_total,
        outstanding_amount
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${invoiceId}::uuid
      FOR UPDATE
    `;
    const header = headerRows[0];
    if (!header) {
      return null;
    }

    const currencyScale = await this.resolveTenantCurrencyScale(tenantId);

    const customer = await tx.customer.findUniqueOrThrow({
      where: { id: header.customer_id },
      select: { isWalkIn: true },
    });

    const items = await tx.invoiceItem.findMany({
      where: { invoiceId },
      include: { unit: { select: { allowsDecimal: true } } },
      orderBy: { id: "asc" },
    });

    const returnedAgg = await tx.salesReturnItem.groupBy({
      by: ["invoiceItemId"],
      where: { invoiceItemId: { in: items.map((item) => item.id) } },
      _sum: {
        quantity: true,
        baseQuantity: true,
        discountRefundAmount: true,
        taxRefundAmount: true,
        lineTotal: true,
      },
    });
    const returnedByItem = new Map(returnedAgg.map((entry) => [entry.invoiceItemId, entry._sum]));

    return {
      id: header.id,
      branchId: header.branch_id,
      customerId: header.customer_id,
      customerIsWalkIn: customer.isWalkIn,
      sourceType: header.source_type,
      currencyScale,
      status: header.status,
      grandTotal: new Prisma.Decimal(header.grand_total).toFixed(2),
      paidTotal: new Prisma.Decimal(header.paid_total).toFixed(2),
      creditedTotal: new Prisma.Decimal(header.credited_total).toFixed(2),
      returnedTotal: new Prisma.Decimal(header.returned_total).toFixed(2),
      outstandingAmount: new Prisma.Decimal(header.outstanding_amount).toFixed(2),
      items: items.map((item) => {
        const ret = returnedByItem.get(item.id);
        return {
          id: item.id,
          productId: item.productId,
          descriptionSnapshot: item.descriptionSnapshot,
          unitId: item.unitId,
          unitAllowsDecimal: item.unit.allowsDecimal,
          quantity: item.quantity.toFixed(4),
          conversionFactor: item.conversionFactor.toFixed(6),
          baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
          actualUnitPrice: item.actualUnitPrice.toFixed(2),
          discountAmount: item.discountAmount.toFixed(2),
          taxAmount: item.taxAmount.toFixed(2),
          lineTotal: item.lineTotal.toFixed(2),
          alreadyReturnedQuantity: (ret?.quantity ?? new Prisma.Decimal(0)).toFixed(4),
          alreadyReturnedBaseQuantity: formatBaseQuantity(
            (ret?.baseQuantity ?? new Prisma.Decimal(0)).toString(),
          ),
          alreadyReturnedDiscount: (ret?.discountRefundAmount ?? new Prisma.Decimal(0)).toFixed(2),
          alreadyReturnedTax: (ret?.taxRefundAmount ?? new Prisma.Decimal(0)).toFixed(2),
          alreadyReturnedLineTotal: (ret?.lineTotal ?? new Prisma.Decimal(0)).toFixed(2),
        };
      }),
    };
  }

  async createSalesReturn(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly returnNumber: string;
    readonly reason: string;
    readonly totalRefundAmount: string;
    readonly arCreditApplied: string;
    readonly netSettlementAmount: string;
    readonly loyaltyRefundDeduction: string;
    readonly settlementType: ReturnSettlementTypeValue;
    readonly refundPaymentMethod: CustomerPaymentMethodValue | null;
    readonly cashierSessionId: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly invoiceItemId: string;
      readonly productId: string | null;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly unitPrice: string;
      readonly discountRefundAmount: string;
      readonly taxRefundAmount: string;
      readonly lineTotal: string;
    }>;
    readonly nextReturnedTotal: string;
    readonly nextCreditedTotal: string;
    readonly nextOutstandingAmount: string;
    readonly customerCreditId: string | null;
  }): Promise<SalesReturnRecord> {
    const tx = this.unitOfWork.getActiveTransaction();

    await tx.salesReturn.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        invoiceId: input.invoiceId,
        customerId: input.customerId,
        returnNumber: input.returnNumber,
        reason: input.reason,
        totalRefundAmount: input.totalRefundAmount,
        arCreditApplied: input.arCreditApplied,
        netSettlementAmount: input.netSettlementAmount,
        loyaltyRefundDeduction: input.loyaltyRefundDeduction,
        settlementType: input.settlementType,
        refundPaymentMethod: input.refundPaymentMethod,
        cashierSessionId: input.cashierSessionId,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.salesReturnItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          salesReturnId: input.id,
          invoiceItemId: item.invoiceItemId,
          productId: item.productId,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          unitPrice: item.unitPrice,
          discountRefundAmount: item.discountRefundAmount,
          taxRefundAmount: item.taxRefundAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    await tx.invoice.update({
      where: { id: input.invoiceId },
      data: {
        returnedTotal: input.nextReturnedTotal,
        creditedTotal: input.nextCreditedTotal,
        outstandingAmount: input.nextOutstandingAmount,
        version: { increment: 1 },
      },
    });

    const netCreditAmount = subtractMoney(
      input.netSettlementAmount,
      input.loyaltyRefundDeduction,
      4,
    );
    if (
      input.customerCreditId &&
      input.settlementType === "CREDIT_NOTE" &&
      toDecimal(netCreditAmount).gt(0)
    ) {
      await tx.customerCredit.create({
        data: {
          id: input.customerCreditId,
          tenantId: input.tenantId,
          customerId: input.customerId,
          sourceType: "SALES_RETURN",
          sourceId: input.id,
          originalAmount: netCreditAmount,
          remainingAmount: netCreditAmount,
        },
      });
    }

    const reloaded = await this.findSalesReturnById(input.id);
    if (!reloaded) {
      throw new Error("Created sales return could not be reloaded.");
    }
    return reloaded;
  }

  async resolveHistoricalInvoiceContext(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly originalInvoiceNumber: string;
    readonly items: ReadonlyArray<{
      readonly productId: string | null;
      readonly unitId: string;
    }>;
  }): Promise<HistoricalInvoiceContext> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyScale = await this.resolveTenantCurrencyScale(input.tenantId);

    const branch = await tx.branch.findUnique({
      where: { id: input.branchId },
      select: { id: true, isActive: true },
    });
    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, isWalkIn: true, isActive: true, archivedAt: true },
    });
    const existingDup = await tx.invoice.findFirst({
      where: {
        tenantId: input.tenantId,
        originalInvoiceNumber: input.originalInvoiceNumber,
      },
      select: { id: true },
    });
    const defaultTaxSetting = await tx.setting.findUnique({
      where: { tenantId_key: { tenantId: input.tenantId, key: "tax.default_rate_percent" } },
      select: { value: true },
    });

    if (!branch || !branch.isActive) {
      throw new NotFoundDomainError(
        `Active branch "${input.branchId}" not found.`,
        "BRANCH_NOT_FOUND",
      );
    }
    if (!customer || !customer.isActive || customer.archivedAt !== null) {
      throw new NotFoundDomainError(
        `Active customer "${input.customerId}" not found.`,
        "CUSTOMER_NOT_FOUND",
      );
    }
    if (existingDup) {
      throw new ConflictDomainError(
        `Original paper invoice number "${input.originalInvoiceNumber}" has already been migrated.`,
        "DUPLICATE_ORIGINAL_INVOICE_NUMBER",
      );
    }

    const rawTax =
      defaultTaxSetting &&
      typeof defaultTaxSetting.value === "object" &&
      defaultTaxSetting.value !== null &&
      !Array.isArray(defaultTaxSetting.value)
        ? (defaultTaxSetting.value as Record<string, unknown>)["ratePercent"]
        : defaultTaxSetting?.value;
    const tenantDefaultTaxRate =
      typeof rawTax === "string" || typeof rawTax === "number"
        ? roundMoney(String(rawTax), 2)
        : "0.00";

    const unitIds = [...new Set(input.items.map((item) => item.unitId))];
    const productIds = [
      ...new Set(input.items.map((item) => item.productId).filter((v): v is string => v !== null)),
    ];

    const units = await tx.unit.findMany({
      where: { tenantId: input.tenantId, id: { in: unitIds } },
      select: { id: true, allowsDecimal: true },
    });
    const products =
      productIds.length > 0
        ? await tx.product.findMany({
            where: { tenantId: input.tenantId, id: { in: productIds } },
            select: { id: true, name: true, nameSecondary: true, baseUnitId: true },
          })
        : [];
    const conversions =
      productIds.length > 0
        ? await tx.productUnitConversion.findMany({
            where: { tenantId: input.tenantId, productId: { in: productIds } },
            select: { productId: true, unitId: true, factorToBase: true },
          })
        : [];

    const unitById = new Map(units.map((u) => [u.id, u]));
    const productById = new Map(products.map((p) => [p.id, p]));
    const convByKey = new Map(
      conversions.map((c) => [`${c.productId}:${c.unitId}`, c.factorToBase.toFixed(6)]),
    );

    const resolvedLines = input.items.map((item, idx) => {
      const unit = unitById.get(item.unitId);
      if (!unit) {
        throw new ValidationDomainError(
          `items[${idx}].unitId "${item.unitId}" was not found in this tenant.`,
          "UNIT_NOT_FOUND",
        );
      }

      if (item.productId === null) {
        return {
          productId: null,
          productName: null,
          unitId: unit.id,
          unitAllowsDecimal: unit.allowsDecimal,
          conversionFactor: "1.000000",
        };
      }

      const product = productById.get(item.productId);
      if (!product) {
        throw new ValidationDomainError(
          `items[${idx}].productId "${item.productId}" was not found in this tenant.`,
          "PRODUCT_NOT_FOUND",
        );
      }

      const conversionFactor =
        item.unitId === product.baseUnitId
          ? "1.000000"
          : (convByKey.get(`${product.id}:${item.unitId}`) ?? "1.000000");

      return {
        productId: product.id,
        productName: formatInvoiceDescriptionSnapshot(product.name, product.nameSecondary),
        unitId: unit.id,
        unitAllowsDecimal: unit.allowsDecimal,
        conversionFactor,
      };
    });

    return {
      currencyScale,
      tenantDefaultTaxRate,
      customerIsWalkIn: customer.isWalkIn,
      resolvedLines,
    };
  }

  async createHistoricalInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly invoiceNumber: string;
    readonly originalInvoiceNumber: string;
    readonly sourceType: "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly finalizedAt: Date;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly paidTotal: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly importBatchId: string | null;
    readonly importSource: string | null;
    readonly importedById: string;
    readonly attachmentId: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string | null;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
    } | null;
  }): Promise<InvoiceDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();

    // Insert as DRAFT while adding immutable children, then atomically transition to MIGRATED
    await tx.invoice.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: null,
        invoiceNumber: null,
        originalInvoiceNumber: input.originalInvoiceNumber,
        sourceType: input.sourceType,
        status: "DRAFT",
        issuedAt: input.issuedAt,
        dueAt: input.dueAt,
        subtotal: input.subtotal,
        discountTotal: input.discountTotal,
        taxTotal: input.taxTotal,
        grandTotal: input.grandTotal,
        paidTotal: "0.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: input.grandTotal,
        notes: input.notes,
        importBatchId: input.importBatchId,
        importSource: input.importSource,
        importedById: input.importedById,
        attachmentId: input.attachmentId,
        createdById: input.createdById,
      },
    });

    if (input.items.length > 0) {
      await tx.invoiceItem.createMany({
        data: input.items.map((item) => ({
          id: item.id,
          tenantId: input.tenantId,
          invoiceId: input.id,
          productId: item.productId,
          descriptionSnapshot: item.descriptionSnapshot,
          unitId: item.unitId,
          quantity: item.quantity,
          conversionFactor: item.conversionFactor,
          baseQuantity: item.baseQuantity,
          catalogUnitPrice: item.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType ?? null,
          discountValue: item.discountValue ?? null,
          itemDiscountAmount: item.itemDiscountAmount ?? "0.00",
          discountAmount: item.discountAmount,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          lineTotal: item.lineTotal,
        })),
      });
    }

    if (input.invoiceDiscount) {
      await tx.invoiceDiscount.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          invoiceId: input.id,
          discountType: input.invoiceDiscount.discountType,
          discountValue: input.invoiceDiscount.discountValue,
          computedAmount: input.invoiceDiscount.computedAmount,
          reason: input.invoiceDiscount.reason,
          appliedById: input.invoiceDiscount.appliedById,
          approvedById: null,
        },
      });
    }

    await tx.invoice.update({
      where: { id: input.id },
      data: {
        invoiceNumber: input.invoiceNumber,
        status: "MIGRATED",
        finalizedAt: input.finalizedAt,
        paidTotal: input.paidTotal,
        outstandingAmount: input.outstandingAmount,
      },
    });

    const reloaded = await this.findDetailById(input.id);
    if (!reloaded) {
      throw new Error("Migrated historical invoice could not be reloaded.");
    }
    return reloaded;
  }

  private mapSummary(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string };
    customerId: string;
    customer: { code: string; name: string };
    saleId: string | null;
    invoiceNumber: string | null;
    originalInvoiceNumber: string | null;
    sourceType: InvoiceSummaryRecord["sourceType"];
    status: InvoiceSummaryRecord["status"];
    issuedAt: Date;
    dueAt: Date | null;
    finalizedAt: Date | null;
    voidedAt: Date | null;
    subtotal: Prisma.Decimal;
    discountTotal: Prisma.Decimal;
    taxTotal: Prisma.Decimal;
    grandTotal: Prisma.Decimal;
    paidTotal: Prisma.Decimal;
    creditedTotal: Prisma.Decimal;
    returnedTotal: Prisma.Decimal;
    outstandingAmount: Prisma.Decimal;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  }): InvoiceSummaryRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      customerId: row.customerId,
      customerCode: row.customer.code,
      customerName: row.customer.name,
      saleId: row.saleId,
      invoiceNumber: row.invoiceNumber,
      originalInvoiceNumber: row.originalInvoiceNumber,
      sourceType: row.sourceType,
      status: row.status,
      issuedAt: row.issuedAt,
      dueAt: row.dueAt,
      finalizedAt: row.finalizedAt,
      voidedAt: row.voidedAt,
      subtotal: row.subtotal.toFixed(2),
      discountTotal: row.discountTotal.toFixed(2),
      taxTotal: row.taxTotal.toFixed(2),
      grandTotal: row.grandTotal.toFixed(2),
      paidTotal: row.paidTotal.toFixed(2),
      creditedTotal: row.creditedTotal.toFixed(2),
      returnedTotal: row.returnedTotal.toFixed(2),
      outstandingAmount: row.outstandingAmount.toFixed(2),
      createdById: row.createdById,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapSalesReturn(
    row: {
      id: string;
      tenantId: string;
      branchId: string;
      branch: { code: string; name: string };
      invoiceId: string;
      invoice: { invoiceNumber: string | null };
      customerId: string;
      customer: { code: string; name: string };
      returnNumber: string;
      reason: string;
      totalRefundAmount: Prisma.Decimal;
      arCreditApplied: Prisma.Decimal;
      netSettlementAmount: Prisma.Decimal;
      loyaltyRefundDeduction: Prisma.Decimal;
      settlementType: ReturnSettlementTypeValue;
      refundPaymentMethod: CustomerPaymentMethodValue | null;
      cashierSessionId: string | null;
      cashierSession?: { sessionNumber: string } | null;
      createdById: string;
      createdAt: Date;
      items: Array<{
        id: string;
        invoiceItemId: string;
        productId: string | null;
        unitId: string;
        unit: { code: string };
        invoiceItem?: { descriptionSnapshot: string; quantity: Prisma.Decimal } | null;
        product?: { sku: string; baseUnit: { code: string } } | null;
        quantity: Prisma.Decimal;
        conversionFactor: Prisma.Decimal;
        baseQuantity: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
        discountRefundAmount: Prisma.Decimal;
        taxRefundAmount: Prisma.Decimal;
        lineTotal: Prisma.Decimal;
      }>;
    },
    extra?: {
      readonly createdByName?: string | null;
      readonly stockByProductId?: ReadonlyMap<string, string>;
    },
  ): SalesReturnRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoice.invoiceNumber,
      customerId: row.customerId,
      customerCode: row.customer.code,
      customerName: row.customer.name,
      returnNumber: row.returnNumber,
      reason: row.reason,
      totalRefundAmount: row.totalRefundAmount.toFixed(2),
      arCreditApplied: row.arCreditApplied.toFixed(2),
      netSettlementAmount: row.netSettlementAmount.toFixed(2),
      loyaltyRefundDeduction: row.loyaltyRefundDeduction.toFixed(2),
      settlementType: row.settlementType,
      refundPaymentMethod: row.refundPaymentMethod,
      cashierSessionId: row.cashierSessionId,
      cashierSessionNumber: row.cashierSession?.sessionNumber ?? null,
      createdById: row.createdById,
      createdByName: extra?.createdByName ?? null,
      createdAt: row.createdAt,
      items: row.items.map((item) => ({
        id: item.id,
        invoiceItemId: item.invoiceItemId,
        productId: item.productId,
        sku: item.product?.sku ?? null,
        descriptionSnapshot: item.invoiceItem?.descriptionSnapshot ?? "",
        unitId: item.unitId,
        unitCode: item.unit.code,
        baseUnitCode: item.product?.baseUnit.code ?? null,
        soldQuantity: item.invoiceItem
          ? item.invoiceItem.quantity.toFixed(4)
          : item.quantity.toFixed(4),
        quantity: item.quantity.toFixed(4),
        conversionFactor: item.conversionFactor.toFixed(6),
        baseQuantity: formatBaseQuantity(item.baseQuantity.toString()),
        currentBranchStockOnHand: item.productId
          ? (extra?.stockByProductId?.get(item.productId) ?? null)
          : null,
        unitPrice: item.unitPrice.toFixed(2),
        discountRefundAmount: item.discountRefundAmount.toFixed(2),
        taxRefundAmount: item.taxRefundAmount.toFixed(2),
        lineTotal: item.lineTotal.toFixed(2),
      })),
    };
  }
}
