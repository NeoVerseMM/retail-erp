import { Inject, Injectable, Optional } from "@nestjs/common";
import { roundMoney } from "@retail-erp/shared-utils";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  NotFoundDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { CustomerTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING,
  type PublicReceiptShopBranding,
  SettingsFacade,
} from "../../settings/application/settings.facade.js";
import {
  CUSTOMER_PORTAL_REPOSITORY_PORT,
  type CustomerPortalRepositoryPort,
  type PortalInvoiceDetailRecord,
  type PortalInvoiceSummaryRecord,
  type PortalLoyaltyLedgerRecord,
  type PortalReceiptDetailRecord,
  type PortalReceiptSummaryRecord,
} from "../domain/customer-portal.repository.js";

@Injectable()
export class PortalCustomersService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CUSTOMER_PORTAL_REPOSITORY_PORT)
    private readonly portalRepo: CustomerPortalRepositoryPort,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly passwordHasher?: PasswordHasherService,
    @Optional() private readonly auditLogsFacade?: AuditLogsFacade,
  ) {}

  async getMe(principal: CustomerTenantContext) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const profile = await this.portalRepo.findOwnProfile(principal.customerId, principal.actorId);
      if (!profile) {
        throw new NotFoundDomainError("Customer portal profile not found.", "CUSTOMER_NOT_FOUND");
      }

      return {
        customerId: profile.customerId,
        customerUserId: profile.customerUserId,
        tenantId: profile.tenantId,
        tenantSlug: profile.tenantSlug,
        tenantName: profile.tenantName,
        tenantNameSecondary: profile.tenantNameSecondary,
        defaultCurrency: profile.defaultCurrency,
        currencyScale: profile.currencyScale,
        code: profile.code,
        name: profile.name,
        nameSecondary: profile.nameSecondary,
        phone: profile.phone,
        email: profile.email,
        address: profile.address,
        creditLimit: profile.creditLimit ? roundMoney(profile.creditLimit, 2) : null,
        outstandingArBalance: roundMoney(profile.outstandingArBalance, 2),
        loyaltyBalance: profile.loyaltyBalance,
        isActive: profile.isActive,
        lastLoginAt: profile.lastLoginAt?.toISOString() ?? null,
        preferences: {
          themeMode: profile.preferences.themeMode,
          locale: profile.preferences.locale,
          updatedAt: profile.preferences.updatedAt.toISOString(),
        },
      };
    });
  }

  async updatePreferences(
    principal: CustomerTenantContext,
    patch: {
      readonly themeMode?: "LIGHT" | "DARK" | "SYSTEM";
      readonly locale?: "EN" | "MY";
    },
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const updated = await this.portalRepo.updateOwnPreferences({
        tenantId: principal.tenantId,
        customerId: principal.customerId,
        customerUserId: principal.actorId,
        themeMode: patch.themeMode,
        locale: patch.locale,
      });

      return {
        themeMode: updated.themeMode,
        locale: updated.locale,
        updatedAt: updated.updatedAt.toISOString(),
      };
    });
  }

  async listInvoices(
    principal: CustomerTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly status?: "FINALIZED" | "MIGRATED" | "VOIDED";
      readonly unpaidOnly: boolean;
      readonly search?: string;
    },
  ) {
    const search = query.search?.trim() || undefined;
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.portalRepo.listOwnInvoices({
        customerId: principal.customerId,
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        status: query.status,
        unpaidOnly: query.unpaidOnly,
        search,
      });

      return {
        data: result.items.map((item) => this.serializeInvoiceSummary(item)),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getInvoice(principal: CustomerTenantContext, invoiceId: string) {
    const detail = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const found = await this.portalRepo.findOwnInvoiceById(principal.customerId, invoiceId);
      if (!found) {
        throw new NotFoundDomainError(
          `Invoice "${invoiceId}" not found.`,
          "PORTAL_INVOICE_NOT_FOUND",
        );
      }
      return found;
    });
    const customLabels =
      detail.allocations.length > 0
        ? await this.loadCustomPaymentMethodLabels(principal)
        : new Map<string, string>();
    return this.serializeInvoiceDetail(detail, customLabels);
  }

  async listReceipts(
    principal: CustomerTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly search?: string;
    },
  ) {
    const search = query.search?.trim() || undefined;
    const result = await this.unitOfWork.runInTenantTransaction(principal, async () =>
      this.portalRepo.listOwnReceipts({
        customerId: principal.customerId,
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        search,
      }),
    );
    const customLabels =
      result.items.length > 0
        ? await this.loadCustomPaymentMethodLabels(principal)
        : new Map<string, string>();

    return {
      data: result.items.map((item) => this.serializeReceiptSummary(item, customLabels)),
      meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
    };
  }

  async getReceipt(principal: CustomerTenantContext, receiptId: string) {
    const detail = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const found = await this.portalRepo.findOwnReceiptById(principal.customerId, receiptId);
      if (!found) {
        throw new NotFoundDomainError(
          `Receipt "${receiptId}" not found.`,
          "PORTAL_RECEIPT_NOT_FOUND",
        );
      }
      return found;
    });
    const { customLabels, branding } = await this.loadReceiptDisplaySettings(principal);
    return this.serializeReceiptDetail(detail, customLabels, branding);
  }

  async getLoyalty(
    principal: CustomerTenantContext,
    query: { readonly page: number; readonly limit: number },
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const ledger: PortalLoyaltyLedgerRecord = await this.portalRepo.findOwnLoyaltyLedger({
        customerId: principal.customerId,
        page: query.page,
        limit: query.limit,
      });

      return {
        currentBalance: ledger.currentBalance,
        lifetimeEarned: ledger.lifetimeEarned,
        lifetimeRedeemed: ledger.lifetimeRedeemed,
        transactions: ledger.transactions.map((tx) => ({
          ...tx,
          createdAt: tx.createdAt.toISOString(),
        })),
        meta: buildPaginationMeta(query.page, query.limit, ledger.totalItems),
      };
    });
  }

  async deactivateOwnAccess(
    principal: CustomerTenantContext,
    input: { readonly passcode: string; readonly reason?: string },
  ) {
    // 1. Read own credentials under strict CUSTOMER dual RLS (tenant_id + customer_id)
    const credentials = await this.unitOfWork.runInTenantTransaction(principal, () =>
      this.portalRepo.findOwnAccessCredentials(principal.customerId, principal.actorId),
    );
    if (!credentials) {
      throw new NotFoundDomainError("Customer portal account not found.", "CUSTOMER_NOT_FOUND");
    }

    // 2. Verify argon2id passcode OUTSIDE the database transaction to avoid holding connections
    const hasher = this.passwordHasher ?? new PasswordHasherService();
    const isValid = await hasher.verifySecret(credentials.passcodeHash, input.passcode.trim());
    if (!isValid) {
      throw new UnauthorizedDomainError("Invalid passcode.", "INVALID_CREDENTIALS");
    }

    // 3. Deactivate portal login, revoke all refresh tokens, and append immutable audit log
    //    (historical invoices, payments, receipts, and loyalty ledger remain immutable).
    const now = new Date();
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      async () => {
        const deactivated = await this.portalRepo.deactivateOwnPortalAccess({
          tenantId: principal.tenantId,
          customerId: principal.customerId,
          customerUserId: principal.actorId,
          now,
        });
        if (!deactivated) {
          throw new NotFoundDomainError("Customer portal account not found.", "CUSTOMER_NOT_FOUND");
        }
        await this.auditLogsFacade?.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "CUSTOMER",
          action: "CUSTOMER_PORTAL_SELF_DEACTIVATED",
          entityType: "customer_user",
          entityId: principal.actorId,
          oldValues: { isActive: credentials.isActive },
          newValues: {
            isActive: false,
            ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
          },
          requestId: principal.requestId,
        });
      },
    );

    return {
      deactivated: true,
      deactivatedAt: now.toISOString(),
    };
  }

  private buildCustomPaymentMethodLabelMap(
    methods: ReadonlyArray<{ readonly method: string; readonly label: string }>,
  ): ReadonlyMap<string, string> {
    return new Map(
      methods.filter((m) => m.label.trim().length > 0).map((m) => [m.method, m.label.trim()]),
    );
  }

  private async loadCustomPaymentMethodLabels(
    principal: CustomerTenantContext,
  ): Promise<ReadonlyMap<string, string>> {
    if (!this.settingsFacade) {
      return new Map();
    }
    const methods = await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      () => this.settingsFacade!.getPaymentMethodsInCurrentTx(),
    );
    return this.buildCustomPaymentMethodLabelMap(methods);
  }

  private async loadReceiptDisplaySettings(principal: CustomerTenantContext): Promise<{
    readonly customLabels: ReadonlyMap<string, string>;
    readonly branding: PublicReceiptShopBranding;
  }> {
    if (!this.settingsFacade) {
      return {
        customLabels: new Map(),
        branding: EMPTY_PUBLIC_RECEIPT_SHOP_BRANDING,
      };
    }

    const { methods, branding } = await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      async () => {
        const paymentMethods = await this.settingsFacade!.getPaymentMethodsInCurrentTx();
        const receiptBranding = await this.settingsFacade!.getReceiptShopBrandingInCurrentTx();
        return { methods: paymentMethods, branding: receiptBranding };
      },
    );

    return {
      customLabels: this.buildCustomPaymentMethodLabelMap(methods),
      branding,
    };
  }

  private serializeInvoiceSummary(item: PortalInvoiceSummaryRecord) {
    return {
      ...item,
      issuedAt: item.issuedAt.toISOString(),
      dueAt: item.dueAt?.toISOString() ?? null,
    };
  }

  private serializeInvoiceDetail(
    detail: PortalInvoiceDetailRecord,
    customLabels: ReadonlyMap<string, string>,
  ) {
    return {
      ...this.serializeInvoiceSummary(detail),
      notes: detail.notes,
      items: detail.items.map((item) => ({ ...item })),
      discounts: detail.discounts.map((d) => ({ ...d })),
      allocations: detail.allocations.map((alloc) => ({
        ...alloc,
        paymentMethodLabel: customLabels.get(alloc.paymentMethod) ?? null,
        paidAt: alloc.paidAt.toISOString(),
      })),
    };
  }

  private serializeReceiptSummary(
    item: PortalReceiptSummaryRecord,
    customLabels: ReadonlyMap<string, string>,
  ) {
    return {
      ...item,
      paymentMethodLabel: customLabels.get(item.paymentMethod) ?? null,
      issuedAt: item.issuedAt.toISOString(),
    };
  }

  private serializeReceiptDetail(
    detail: PortalReceiptDetailRecord,
    customLabels: ReadonlyMap<string, string>,
    branding: PublicReceiptShopBranding,
  ) {
    return {
      ...this.serializeReceiptSummary(detail, customLabels),
      referenceNo: detail.referenceNo,
      unallocatedAmount: detail.unallocatedAmount,
      tenantName: detail.tenantName ?? null,
      tenantNameSecondary: detail.tenantNameSecondary ?? null,
      shopTagline: branding.shopTagline ?? null,
      shopPhone: branding.shopPhone ?? null,
      shopAddress: branding.shopAddress ?? null,
      receiptHeaderNote: branding.receiptHeaderNote ?? null,
      footerNote: branding.footerNote ?? null,
      kbzPayPhone: branding.kbzPayPhone ?? null,
      kbzPayName: branding.kbzPayName ?? null,
      wavePayPhone: branding.wavePayPhone ?? null,
      wavePayName: branding.wavePayName ?? null,
      allocations: detail.allocations.map((alloc) => ({ ...alloc })),
    };
  }
}
