import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import {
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
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { TenantBillingService } from "../application/tenant-billing.service.js";
import type { TenantBillingInvoiceRecord } from "../domain/tenant-billing.repository.js";
import {
  SubmitTenantPaymentProofDto,
  TenantBillingInvoiceDto,
  TenantBillingOverviewResponseDto,
} from "./tenant-billing.dto.js";

function toTenantInvoiceDto(invoice: TenantBillingInvoiceRecord): TenantBillingInvoiceDto {
  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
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
    paidAt: invoice.paidAt?.toISOString() ?? null,
    voidedAt: invoice.voidedAt?.toISOString() ?? null,
    createdAt: invoice.createdAt.toISOString(),
    payments: invoice.payments.map((p) => ({
      id: p.id,
      invoiceId: p.invoiceId,
      amount: p.amount,
      currency: p.currency,
      paymentMethod: p.paymentMethod,
      referenceNumber: p.referenceNumber,
      payerName: p.payerName,
      payerPhone: p.payerPhone,
      proofNote: p.proofNote,
      paidAt: p.paidAt.toISOString(),
      status: p.status,
      verifiedAt: p.verifiedAt?.toISOString() ?? null,
      rejectionReason: p.rejectionReason,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

@ApiTags("Tenant Settings")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("settings/billing")
export class TenantBillingController {
  constructor(private readonly tenantBillingService: TenantBillingService) {}

  @Get()
  @RequirePermissions("settings.read")
  @ApiOperation({
    summary:
      "Get the active shop's subscription plan, expiry/grace status, branch/user quota usage, and SaaS billing invoices",
  })
  @ApiOkResponse({ type: TenantBillingOverviewResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getBillingOverview(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<TenantBillingOverviewResponseDto> {
    const overview = await this.tenantBillingService.getBillingOverview(principal);
    return {
      tenantId: overview.tenantId,
      tenantName: overview.tenantName,
      domainCode: overview.domainCode,
      currency: overview.currency,
      currencyScale: overview.currencyScale,
      subscription: overview.subscription
        ? {
            id: overview.subscription.id,
            planCode: overview.subscription.planCode,
            planName: overview.subscription.planName,
            monthlyPrice: overview.subscription.monthlyPrice,
            annualPrice: overview.subscription.annualPrice,
            status: overview.subscription.status,
            billingCycle: overview.subscription.billingCycle,
            startsAt: overview.subscription.startsAt.toISOString(),
            endsAt: overview.subscription.endsAt?.toISOString() ?? null,
            gracePeriodDays: overview.subscription.gracePeriodDays,
            pastDueSince: overview.subscription.pastDueSince?.toISOString() ?? null,
            daysUntilExpiry: overview.subscription.daysUntilExpiry,
            graceDaysRemaining: overview.subscription.graceDaysRemaining,
            warningLevel: overview.subscription.warningLevel,
          }
        : null,
      usage: { ...overview.usage },
      invoices: overview.invoices.map(toTenantInvoiceDto),
      paymentInstructions: { ...overview.paymentInstructions },
    };
  }

  @Post("invoices/:id/payment-proof")
  @RequirePermissions("settings.write")
  @ApiOperation({
    summary:
      "Submit KBZPay, WavePay, MMQR, or bank transfer payment proof for an open SaaS subscription invoice",
  })
  @ApiCreatedResponse({ type: TenantBillingInvoiceDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async submitPaymentProof(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: SubmitTenantPaymentProofDto,
  ): Promise<TenantBillingInvoiceDto> {
    const updated = await this.tenantBillingService.submitPaymentProof(principal, id, body);
    return toTenantInvoiceDto(updated);
  }
}
