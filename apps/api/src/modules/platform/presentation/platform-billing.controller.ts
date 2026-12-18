import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { PlatformBillingService } from "../application/platform-billing.service.js";
import type {
  LifecycleSweepResult,
  PlatformSubscriptionInvoiceRecord,
} from "../domain/platform-billing.repository.js";
import {
  ConfirmSubscriptionPaymentDto,
  IssueSubscriptionInvoiceDto,
  LifecycleSweepResponseDto,
  ListPlatformBillingInvoicesQueryDto,
  PaginatedPlatformBillingInvoicesResponseDto,
  PlatformSubscriptionInvoiceDto,
  RecordSubscriptionPaymentDto,
  RejectSubscriptionPaymentDto,
  RunLifecycleSweepDto,
  VoidSubscriptionInvoiceDto,
} from "./platform-billing.dto.js";

function toInvoiceDto(invoice: PlatformSubscriptionInvoiceRecord): PlatformSubscriptionInvoiceDto {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    tenantId: invoice.tenantId,
    tenantName: invoice.tenantName,
    tenantDomainCode: invoice.tenantDomainCode,
    tenantStatus: invoice.tenantStatus,
    subscriptionId: invoice.subscriptionId,
    planId: invoice.planId,
    planCode: invoice.planCode,
    planName: invoice.planName,
    billingCycle: invoice.billingCycle,
    currency: invoice.currency,
    amount: invoice.amount,
    periodStart: invoice.periodStart.toISOString(),
    periodEnd: invoice.periodEnd.toISOString(),
    dueDate: invoice.dueDate.toISOString(),
    status: invoice.status,
    notes: invoice.notes,
    issuedByUserId: invoice.issuedByUserId,
    paidAt: invoice.paidAt?.toISOString() ?? null,
    voidedAt: invoice.voidedAt?.toISOString() ?? null,
    createdAt: invoice.createdAt.toISOString(),
    payments: invoice.payments.map((payment) => ({
      id: payment.id,
      invoiceId: payment.invoiceId,
      tenantId: payment.tenantId,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.paymentMethod,
      referenceNumber: payment.referenceNumber,
      payerName: payment.payerName,
      payerPhone: payment.payerPhone,
      proofNote: payment.proofNote,
      paidAt: payment.paidAt.toISOString(),
      status: payment.status,
      submittedByUserId: payment.submittedByUserId,
      submittedByEmail: payment.submittedByEmail,
      verifiedByUserId: payment.verifiedByUserId,
      verifiedByEmail: payment.verifiedByEmail,
      verifiedAt: payment.verifiedAt?.toISOString() ?? null,
      rejectionReason: payment.rejectionReason,
      createdAt: payment.createdAt.toISOString(),
    })),
  };
}

export function toLifecycleSweepDto(result: LifecycleSweepResult): LifecycleSweepResponseDto {
  return {
    dryRun: result.dryRun,
    evaluatedAt: result.evaluatedAt.toISOString(),
    scannedSubscriptionsCount: result.scannedSubscriptionsCount,
    markedPastDueCount: result.markedPastDueCount,
    suspendedCount: result.suspendedCount,
    markedOverdueInvoicesCount: result.markedOverdueInvoicesCount,
    transitions: result.transitions.map((item) => ({
      tenantId: item.tenantId,
      tenantName: item.tenantName,
      domainCode: item.domainCode,
      subscriptionId: item.subscriptionId,
      previousStatus: item.previousStatus,
      nextStatus: item.nextStatus,
      endsAt: item.endsAt?.toISOString() ?? null,
      gracePeriodDays: item.gracePeriodDays,
    })),
  };
}

@ApiTags("Platform Billing & Lifecycle")
@ApiBearerAuth()
@RequireAudience("PLATFORM")
@Controller("platform/billing")
export class PlatformBillingController {
  constructor(private readonly billingService: PlatformBillingService) {}

  @Get("invoices")
  @ApiOperation({
    summary:
      "List SaaS subscription invoices and payment proofs across all customer shops (Platform Super-Admin)",
  })
  @ApiOkResponse({ type: PaginatedPlatformBillingInvoicesResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listInvoices(
    @Query() query: ListPlatformBillingInvoicesQueryDto,
  ): Promise<PaginatedPlatformBillingInvoicesResponseDto> {
    const result = await this.billingService.listInvoices({
      ...(query.tenantId ? { tenantId: query.tenantId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search ? { search: query.search } : {}),
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    return {
      data: result.data.map(toInvoiceDto),
      meta: result.meta,
      summary: { ...result.summary },
    };
  }

  @Post("invoices")
  @ApiOperation({
    summary: "Issue a new monthly or annual SaaS subscription invoice for a customer shop",
  })
  @ApiCreatedResponse({ type: PlatformSubscriptionInvoiceDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async issueInvoice(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Body() body: IssueSubscriptionInvoiceDto,
  ): Promise<PlatformSubscriptionInvoiceDto> {
    const created = await this.billingService.issueInvoice(principal, body);
    return toInvoiceDto(created);
  }

  @Post("invoices/:id/void")
  @ApiOperation({ summary: "Void an unpaid SaaS subscription invoice" })
  @ApiOkResponse({ type: PlatformSubscriptionInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async voidInvoice(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: VoidSubscriptionInvoiceDto,
  ): Promise<PlatformSubscriptionInvoiceDto> {
    const updated = await this.billingService.voidInvoice(principal, id, body.reason);
    return toInvoiceDto(updated);
  }

  @Post("invoices/:id/payments")
  @ApiOperation({
    summary:
      "Directly record a verified offline/manual SaaS payment (KBZPay/WavePay/MMQR/Bank/Cash) and activate/extend the shop subscription",
  })
  @ApiCreatedResponse({ type: PlatformSubscriptionInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async recordConfirmedPayment(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RecordSubscriptionPaymentDto,
  ): Promise<PlatformSubscriptionInvoiceDto> {
    const updated = await this.billingService.recordConfirmedPayment(principal, id, body);
    return toInvoiceDto(updated);
  }

  @Post("payments/:id/confirm")
  @ApiOperation({
    summary:
      "Confirm a shop-submitted payment proof, mark invoice PAID, extend subscription period, and reactivate shop if suspended/past-due",
  })
  @ApiOkResponse({ type: PlatformSubscriptionInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async confirmPayment(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ConfirmSubscriptionPaymentDto,
  ): Promise<PlatformSubscriptionInvoiceDto> {
    const updated = await this.billingService.confirmSubmittedPayment(principal, id, body.note);
    return toInvoiceDto(updated);
  }

  @Post("payments/:id/reject")
  @ApiOperation({
    summary: "Reject a shop-submitted payment proof with an explanation and reopen the invoice",
  })
  @ApiOkResponse({ type: PlatformSubscriptionInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async rejectPayment(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RejectSubscriptionPaymentDto,
  ): Promise<PlatformSubscriptionInvoiceDto> {
    const updated = await this.billingService.rejectSubmittedPayment(
      principal,
      id,
      body.rejectionReason,
    );
    return toInvoiceDto(updated);
  }

  @Post("lifecycle/sweep")
  @ApiOperation({
    summary:
      "Evaluate expired trials/subscriptions (dry-run preview or execute TRIAL/ACTIVE -> PAST_DUE -> SUSPENDED transitions with grace period)",
  })
  @ApiOkResponse({ type: LifecycleSweepResponseDto })
  async runLifecycleSweep(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Body() body: RunLifecycleSweepDto,
  ): Promise<LifecycleSweepResponseDto> {
    const result = await this.billingService.runLifecycleSweep(principal, Boolean(body.dryRun));
    return toLifecycleSweepDto(result);
  }
}
