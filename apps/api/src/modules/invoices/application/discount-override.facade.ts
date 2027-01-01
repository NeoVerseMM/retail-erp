import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { compareDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  UnauthorizedDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  InvalidPosPinDomainError,
  PosAccessFacade,
} from "../../cash-management/application/pos-access.facade.js";
import {
  type ComputedCartResult,
  type DiscountTypeValue,
  type InvoiceDiscountInput,
  calculateCartTotals,
} from "../../sales/domain/sales-calculator.js";
import {
  INVOICE_REPOSITORY_PORT,
  type InvoiceRepositoryPort,
} from "../domain/invoice.repository.js";

const MAX_APPROVER_FAILED_ATTEMPTS = 5;
const APPROVER_LOCKOUT_MINUTES = 15;
const OVERRIDE_TTL_MS = 10 * 60 * 1000;
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$QGYGLqZqYAtYT4b79p61Cg$PQJ5dsc5k8VTzA16w/ZIbqrUBsGapocbUrSqBxZgK1o";

export interface IssuedDiscountOverrideResult {
  readonly overrideToken: string;
  readonly expiresAt: Date;
  readonly approvedById: string;
  readonly approvedByName: string;
  readonly effectiveDiscountPercent: string;
  readonly approvedDiscountTotal: string;
  readonly cartPayloadHash: string;
}

@Injectable()
export class DiscountOverrideFacade {
  constructor(
    @Inject(INVOICE_REPOSITORY_PORT) private readonly invoiceRepo: InvoiceRepositoryPort,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly posAccessFacade: PosAccessFacade,
    @Optional() @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork?: UnitOfWorkPort,
  ) {}

  private async assertTargetSaleIsDraftInCurrentTx(
    saleId: string | null | undefined,
    branchId: string,
  ): Promise<void> {
    if (!saleId) {
      return;
    }
    const sale = await this.invoiceRepo.findDraftSaleBranchAndStatus(saleId);
    if (!sale) {
      throw new NotFoundDomainError(`Sale "${saleId}" not found.`, "SALE_NOT_FOUND");
    }
    if (sale.branchId !== branchId) {
      throw new ValidationDomainError(
        "Override branchId must match target draft sale branch.",
        "DISCOUNT_OVERRIDE_BRANCH_MISMATCH",
      );
    }
    if (sale.status !== "DRAFT") {
      throw new ConflictDomainError(
        `Cannot issue discount override for a sale with status "${sale.status}".`,
        "SALE_NOT_DRAFT",
      );
    }
  }

  private async persistIssuedOverrideInCurrentTx(input: {
    readonly principal: StaffTenantContext;
    readonly branchId: string;
    readonly saleId: string | null;
    readonly reason: string;
    readonly computed: ComputedCartResult;
    readonly approvedById: string;
    readonly approvedByName: string;
  }): Promise<IssuedDiscountOverrideResult> {
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + OVERRIDE_TTL_MS);
    const approvalId = uuidv7();
    const trimmedReason = input.reason.trim();

    await this.invoiceRepo.createDiscountOverrideApproval({
      id: approvalId,
      tenantId: input.principal.tenantId,
      branchId: input.branchId,
      saleId: input.saleId,
      tokenHash,
      cartPayloadHash: input.computed.cartPayloadHash,
      effectiveDiscountPercent: input.computed.effectiveDiscountPercent,
      approvedDiscountTotal: input.computed.effectiveDiscountAmount,
      reason: trimmedReason,
      requestedById: input.principal.actorId,
      approvedById: input.approvedById,
      expiresAt,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: input.principal.tenantId,
      actorId: input.approvedById,
      actorType: "STAFF",
      action: "DISCOUNT_OVERRIDE_APPROVED",
      entityType: "DISCOUNT_OVERRIDE",
      entityId: approvalId,
      newValues: {
        branchId: input.branchId,
        saleId: input.saleId,
        requestedById: input.principal.actorId,
        effectiveDiscountPercent: input.computed.effectiveDiscountPercent,
        approvedDiscountTotal: input.computed.effectiveDiscountAmount,
        cartPayloadHash: input.computed.cartPayloadHash,
        reason: trimmedReason,
        expiresAt: expiresAt.toISOString(),
      },
      requestId: input.principal.requestId,
    });

    return {
      overrideToken: rawToken,
      expiresAt,
      approvedById: input.approvedById,
      approvedByName: input.approvedByName,
      effectiveDiscountPercent: input.computed.effectiveDiscountPercent,
      approvedDiscountTotal: input.computed.effectiveDiscountAmount,
      cartPayloadHash: input.computed.cartPayloadHash,
    };
  }

  async issueOverrideToken(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly reason: string;
      readonly approverEmail?: string;
      readonly approverPassword?: string;
      readonly approverMembershipId?: string;
      readonly approverPin?: string;
    },
  ): Promise<IssuedDiscountOverrideResult> {
    if (!this.unitOfWork) {
      return this.issueOverrideTokenInCurrentTx(principal, input);
    }

    // Phase 1: fast Business DB read (cart context + caller authz + optional PIN credential)
    const phase1 = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.assertTargetSaleIsDraftInCurrentTx(input.saleId, input.branchId);

      const context = await this.invoiceRepo.resolveCartContext({
        tenantId: principal.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        items: input.items.map((item) => ({ productId: item.productId, unitId: item.unitId })),
      });

      const callerAuthz = await this.invoiceRepo.getStaffBranchAuthz(
        principal.tenantId,
        principal.membershipId,
        input.branchId,
      );

      const computed = calculateCartTotals({
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: input.saleId ?? null,
        items: input.items.map((item, idx) => {
          const meta = context.lines[idx];
          if (!meta) {
            throw new Error("Resolved cart item metadata missing.");
          }
          return {
            productId: meta.productId,
            unitId: meta.unitId,
            descriptionSnapshot: meta.descriptionSnapshot,
            unitAllowsDecimal: meta.unitAllowsDecimal,
            conversionFactor: meta.conversionFactor,
            quantity: item.quantity,
            catalogUnitPrice: meta.catalogUnitPrice,
            actualUnitPrice: item.actualUnitPrice,
            discountType: item.discountType,
            discountValue: item.discountValue,
            productTaxRate: meta.productTaxRate,
            isTaxExempt: meta.isTaxExempt,
          };
        }),
        tenantDefaultTaxRate: context.tenantDefaultTaxRate,
        currencyScale: context.currencyScale,
        invoiceDiscount: input.invoiceDiscount,
        callerMaxDiscountPercent: callerAuthz.maxDiscountPercent,
      });

      const callerCanSelfIssue =
        !context.requireManagerPinForOverride &&
        callerAuthz.permissions.includes("sales.discount.override") &&
        compareDecimal(callerAuthz.maxDiscountPercent, computed.effectiveDiscountPercent) >= 0;

      const hasExplicitApproverInput = Boolean(
        input.approverEmail ||
        input.approverPassword ||
        input.approverMembershipId ||
        input.approverPin,
      );

      if (!hasExplicitApproverInput && callerCanSelfIssue) {
        const selfIssued = await this.persistIssuedOverrideInCurrentTx({
          principal,
          branchId: input.branchId,
          saleId: input.saleId ?? null,
          reason: input.reason,
          computed,
          approvedById: principal.actorId,
          approvedByName: "Self-Authorized Manager",
        });
        return { kind: "COMPLETED" as const, result: selfIssued };
      }

      if (input.approverMembershipId || input.approverPin) {
        if (!input.approverMembershipId || !input.approverPin) {
          throw new ForbiddenDomainError(
            "Manager PIN credentials (approverMembershipId and approverPin) are required to authorize this discount override.",
            "APPROVER_CREDENTIALS_REQUIRED",
          );
        }
        const credential = await this.posAccessFacade.readActiveCredentialForPinCheckInCurrentTx(
          principal.tenantId,
          input.approverMembershipId,
        );
        return { kind: "NEED_PIN_VERIFY" as const, computed, credential };
      }

      if (!input.approverEmail || !input.approverPassword) {
        throw new ForbiddenDomainError(
          "Manager credentials (approverEmail and approverPassword, or approverMembershipId and approverPin) are required to authorize this discount override.",
          "APPROVER_CREDENTIALS_REQUIRED",
        );
      }

      return { kind: "NEED_PASSWORD_VERIFY" as const, computed };
    });

    if (phase1.kind === "COMPLETED") {
      return phase1.result;
    }

    // Phase 2: argon2id + Platform DB lookup/lockout outside Business DB transaction
    let approverUserId: string;
    let approverMembershipId: string;
    let approverFullName: string;
    let shouldResetPinAttempts = false;

    if (phase1.kind === "NEED_PIN_VERIFY") {
      const verified = await this.posAccessFacade.verifyLoadedCredentialAndResolveMember(
        principal.tenantId,
        phase1.credential,
        input.approverPin!,
      );
      approverUserId = verified.userId;
      approverMembershipId = verified.membershipId;
      approverFullName = verified.fullName;
      shouldResetPinAttempts = true;
    } else {
      const approverEmail = input.approverEmail!.trim().toLowerCase();
      const candidate = await this.invoiceRepo.findApproverCandidateByEmail(
        approverEmail,
        principal.tenantId,
      );

      if (
        !candidate ||
        !candidate.isUserActive ||
        !candidate.membershipId ||
        candidate.membershipStatus !== "ACTIVE"
      ) {
        await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.approverPassword!);
        throw new UnauthorizedDomainError(
          "Invalid manager approver credentials.",
          "INVALID_APPROVER_CREDENTIALS",
        );
      }

      if (candidate.lockedUntil && candidate.lockedUntil.getTime() > Date.now()) {
        await this.passwordHasher.verifySecret(DUMMY_PASSWORD_HASH, input.approverPassword!);
        throw new AccountLockedDomainError(
          "Approver account is temporarily locked due to repeated failed attempts.",
        );
      }

      const validSecret = await this.passwordHasher.verifySecret(
        candidate.passwordHash,
        input.approverPassword!,
      );
      if (!validSecret) {
        await this.invoiceRepo.recordApproverFailedLogin(
          candidate.userId,
          MAX_APPROVER_FAILED_ATTEMPTS,
          APPROVER_LOCKOUT_MINUTES,
        );
        throw new UnauthorizedDomainError(
          "Invalid manager approver credentials.",
          "INVALID_APPROVER_CREDENTIALS",
        );
      }

      await this.invoiceRepo.resetApproverFailedLogin(candidate.userId);
      approverUserId = candidate.userId;
      approverMembershipId = candidate.membershipId;
      approverFullName = candidate.fullName;
    }

    // Phase 3: fast Business DB authorization check + token creation + audit
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.assertTargetSaleIsDraftInCurrentTx(input.saleId, input.branchId);

      if (shouldResetPinAttempts) {
        await this.posAccessFacade.resetPinFailedAttemptsInCurrentTx(
          principal.tenantId,
          approverMembershipId,
        );
      }

      const approverAuthz = await this.invoiceRepo.getStaffBranchAuthz(
        principal.tenantId,
        approverMembershipId,
        input.branchId,
      );
      if (!approverAuthz.hasBranchAccess) {
        throw new ForbiddenDomainError(
          "Approver does not have branch access for this shop branch.",
          "APPROVER_BRANCH_SCOPE_DENIED",
        );
      }
      if (!approverAuthz.permissions.includes("sales.discount.override")) {
        throw new ForbiddenDomainError(
          "Approver does not hold sales.discount.override permission.",
          "INSUFFICIENT_APPROVER_PERMISSION",
        );
      }
      if (
        compareDecimal(approverAuthz.maxDiscountPercent, phase1.computed.effectiveDiscountPercent) <
        0
      ) {
        throw new ForbiddenDomainError(
          `Effective discount (${phase1.computed.effectiveDiscountPercent}%) exceeds approver's branch cap (${approverAuthz.maxDiscountPercent}%).`,
          "INSUFFICIENT_OVERRIDE_CEILING",
        );
      }

      return this.persistIssuedOverrideInCurrentTx({
        principal,
        branchId: input.branchId,
        saleId: input.saleId ?? null,
        reason: input.reason,
        computed: phase1.computed,
        approvedById: approverUserId,
        approvedByName: approverFullName,
      });
    });
  }

  async issueOverrideTokenInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly reason: string;
      readonly approverEmail?: string;
      readonly approverPassword?: string;
      readonly approverMembershipId?: string;
      readonly approverPin?: string;
    },
  ): Promise<IssuedDiscountOverrideResult> {
    if (input.saleId) {
      const sale = await this.invoiceRepo.findDraftSaleBranchAndStatus(input.saleId);
      if (!sale) {
        throw new NotFoundDomainError(`Sale "${input.saleId}" not found.`, "SALE_NOT_FOUND");
      }
      if (sale.branchId !== input.branchId) {
        throw new ValidationDomainError(
          "Override branchId must match target draft sale branch.",
          "DISCOUNT_OVERRIDE_BRANCH_MISMATCH",
        );
      }
      if (sale.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Cannot issue discount override for a sale with status "${sale.status}".`,
          "SALE_NOT_DRAFT",
        );
      }
    }

    const context = await this.invoiceRepo.resolveCartContext({
      tenantId: principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      items: input.items.map((item) => ({ productId: item.productId, unitId: item.unitId })),
    });

    const callerAuthz = await this.invoiceRepo.getStaffBranchAuthz(
      principal.tenantId,
      principal.membershipId,
      input.branchId,
    );

    const computed = calculateCartTotals({
      branchId: input.branchId,
      customerId: input.customerId,
      saleId: input.saleId ?? null,
      items: input.items.map((item, idx) => {
        const meta = context.lines[idx];
        if (!meta) {
          throw new Error("Resolved cart item metadata missing.");
        }
        return {
          productId: meta.productId,
          unitId: meta.unitId,
          descriptionSnapshot: meta.descriptionSnapshot,
          unitAllowsDecimal: meta.unitAllowsDecimal,
          conversionFactor: meta.conversionFactor,
          quantity: item.quantity,
          catalogUnitPrice: meta.catalogUnitPrice,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          productTaxRate: meta.productTaxRate,
          isTaxExempt: meta.isTaxExempt,
        };
      }),
      tenantDefaultTaxRate: context.tenantDefaultTaxRate,
      currencyScale: context.currencyScale,
      invoiceDiscount: input.invoiceDiscount,
      callerMaxDiscountPercent: callerAuthz.maxDiscountPercent,
    });

    let approvedById: string;
    let approvedByName: string;

    const callerCanSelfIssue =
      !context.requireManagerPinForOverride &&
      callerAuthz.permissions.includes("sales.discount.override") &&
      compareDecimal(callerAuthz.maxDiscountPercent, computed.effectiveDiscountPercent) >= 0;

    if (
      input.approverEmail ||
      input.approverPassword ||
      input.approverMembershipId ||
      input.approverPin ||
      !callerCanSelfIssue
    ) {
      let approverUserId: string;
      let approverMembershipId: string;
      let approverFullName: string;

      if (input.approverMembershipId || input.approverPin) {
        if (!input.approverMembershipId || !input.approverPin) {
          throw new ForbiddenDomainError(
            "Manager PIN credentials (approverMembershipId and approverPin) are required to authorize this discount override.",
            "APPROVER_CREDENTIALS_REQUIRED",
          );
        }
        const verified = await this.posAccessFacade.verifyPinForMembershipInCurrentTx(
          principal.tenantId,
          input.approverMembershipId,
          input.approverPin,
        );
        approverUserId = verified.userId;
        approverMembershipId = verified.membershipId;
        approverFullName = verified.fullName;
      } else {
        if (!input.approverEmail || !input.approverPassword) {
          throw new ForbiddenDomainError(
            "Manager credentials (approverEmail and approverPassword, or approverMembershipId and approverPin) are required to authorize this discount override.",
            "APPROVER_CREDENTIALS_REQUIRED",
          );
        }

        const approverEmail = input.approverEmail.trim().toLowerCase();
        const candidate = await this.invoiceRepo.findApproverCandidateByEmail(
          approverEmail,
          principal.tenantId,
        );

        if (
          !candidate ||
          !candidate.isUserActive ||
          !candidate.membershipId ||
          candidate.membershipStatus !== "ACTIVE"
        ) {
          throw new UnauthorizedDomainError(
            "Invalid manager approver credentials.",
            "INVALID_APPROVER_CREDENTIALS",
          );
        }

        if (candidate.lockedUntil && candidate.lockedUntil.getTime() > Date.now()) {
          throw new AccountLockedDomainError(
            "Approver account is temporarily locked due to repeated failed attempts.",
          );
        }

        const validSecret = await this.passwordHasher.verifySecret(
          candidate.passwordHash,
          input.approverPassword,
        );
        if (!validSecret) {
          await this.invoiceRepo.recordApproverFailedLogin(
            candidate.userId,
            MAX_APPROVER_FAILED_ATTEMPTS,
            APPROVER_LOCKOUT_MINUTES,
          );
          throw new UnauthorizedDomainError(
            "Invalid manager approver credentials.",
            "INVALID_APPROVER_CREDENTIALS",
          );
        }

        await this.invoiceRepo.resetApproverFailedLogin(candidate.userId);
        approverUserId = candidate.userId;
        approverMembershipId = candidate.membershipId;
        approverFullName = candidate.fullName;
      }

      const approverAuthz = await this.invoiceRepo.getStaffBranchAuthz(
        principal.tenantId,
        approverMembershipId,
        input.branchId,
      );
      if (!approverAuthz.hasBranchAccess) {
        throw new ForbiddenDomainError(
          "Approver does not have branch access for this shop branch.",
          "APPROVER_BRANCH_SCOPE_DENIED",
        );
      }
      if (!approverAuthz.permissions.includes("sales.discount.override")) {
        throw new ForbiddenDomainError(
          "Approver does not hold sales.discount.override permission.",
          "INSUFFICIENT_APPROVER_PERMISSION",
        );
      }
      if (compareDecimal(approverAuthz.maxDiscountPercent, computed.effectiveDiscountPercent) < 0) {
        throw new ForbiddenDomainError(
          `Effective discount (${computed.effectiveDiscountPercent}%) exceeds approver's branch cap (${approverAuthz.maxDiscountPercent}%).`,
          "INSUFFICIENT_OVERRIDE_CEILING",
        );
      }

      approvedById = approverUserId;
      approvedByName = approverFullName;
    } else {
      approvedById = principal.actorId;
      approvedByName = "Self-Authorized Manager";
    }

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(rawToken, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + OVERRIDE_TTL_MS);
    const approvalId = uuidv7();

    await this.invoiceRepo.createDiscountOverrideApproval({
      id: approvalId,
      tenantId: principal.tenantId,
      branchId: input.branchId,
      saleId: input.saleId ?? null,
      tokenHash,
      cartPayloadHash: computed.cartPayloadHash,
      effectiveDiscountPercent: computed.effectiveDiscountPercent,
      approvedDiscountTotal: computed.effectiveDiscountAmount,
      reason: input.reason.trim(),
      requestedById: principal.actorId,
      approvedById,
      expiresAt,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: approvedById,
      actorType: "STAFF",
      action: "DISCOUNT_OVERRIDE_APPROVED",
      entityType: "DISCOUNT_OVERRIDE",
      entityId: approvalId,
      newValues: {
        branchId: input.branchId,
        saleId: input.saleId ?? null,
        requestedById: principal.actorId,
        effectiveDiscountPercent: computed.effectiveDiscountPercent,
        approvedDiscountTotal: computed.effectiveDiscountAmount,
        cartPayloadHash: computed.cartPayloadHash,
        reason: input.reason.trim(),
        expiresAt: expiresAt.toISOString(),
      },
      requestId: principal.requestId,
    });

    return {
      overrideToken: rawToken,
      expiresAt,
      approvedById,
      approvedByName,
      effectiveDiscountPercent: computed.effectiveDiscountPercent,
      approvedDiscountTotal: computed.effectiveDiscountAmount,
      cartPayloadHash: computed.cartPayloadHash,
    };
  }

  async recordPinFailureAfterTxIfNeeded(error: unknown): Promise<void> {
    if (error instanceof InvalidPosPinDomainError) {
      await this.posAccessFacade.recordPinFailedAttempt(error.tenantId, error.membershipId);
    }
  }

  async lockAndVerifyOverrideForCheckoutInCurrentTx(input: {
    readonly principal: StaffTenantContext;
    readonly branchId: string;
    readonly saleId: string | null;
    readonly computedCart: ComputedCartResult;
    readonly discountOverrideToken?: string;
  }): Promise<{ readonly id: string; readonly approvedById: string } | null> {
    if (!input.computedCart.requiresDiscountOverride && !input.discountOverrideToken) {
      return null;
    }

    if (input.computedCart.requiresDiscountOverride && !input.discountOverrideToken) {
      throw new ForbiddenDomainError(
        `Effective discount (${input.computedCart.effectiveDiscountPercent}%) exceeds your role limit (${input.computedCart.callerMaxDiscountPercent}%). A manager override approval is required.`,
        "DISCOUNT_OVERRIDE_REQUIRED",
      );
    }

    const token = input.discountOverrideToken!.trim();
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const locked = await this.invoiceRepo.lockDiscountOverrideByTokenHash(
      input.principal.tenantId,
      tokenHash,
    );

    if (!locked) {
      throw new ForbiddenDomainError(
        "Discount override approval token is invalid.",
        "INVALID_DISCOUNT_OVERRIDE",
      );
    }
    if (locked.consumedAt !== null) {
      throw new ConflictDomainError(
        "Discount override approval token has already been used.",
        "DISCOUNT_OVERRIDE_ALREADY_CONSUMED",
      );
    }
    if (locked.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenDomainError(
        "Discount override approval token has expired.",
        "DISCOUNT_OVERRIDE_EXPIRED",
      );
    }
    if (
      locked.branchId !== input.branchId ||
      (locked.saleId ?? null) !== input.saleId ||
      locked.requestedById !== input.principal.actorId ||
      locked.cartPayloadHash !== input.computedCart.cartPayloadHash ||
      compareDecimal(locked.approvedDiscountTotal, input.computedCart.effectiveDiscountAmount) !== 0
    ) {
      throw new ForbiddenDomainError(
        "Discount override approval does not match this cart, customer, branch, or requesting cashier.",
        "DISCOUNT_OVERRIDE_MISMATCH",
      );
    }

    return { id: locked.id, approvedById: locked.approvedById };
  }

  async markOverrideConsumedInCurrentTx(input: {
    readonly tenantId: string;
    readonly actorId: string;
    readonly requestId: string;
    readonly overrideId: string;
    readonly approvedById: string;
    readonly invoiceId: string;
  }): Promise<void> {
    await this.invoiceRepo.markDiscountOverrideConsumed(input.overrideId, input.invoiceId);
    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: input.tenantId,
      actorId: input.actorId,
      actorType: "STAFF",
      action: "DISCOUNT_OVERRIDE_CONSUMED",
      entityType: "DISCOUNT_OVERRIDE",
      entityId: input.overrideId,
      newValues: {
        invoiceId: input.invoiceId,
        approvedById: input.approvedById,
      },
      requestId: input.requestId,
    });
  }
}
