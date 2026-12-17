import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsDateString, IsIn, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import {
  BILLING_CYCLE_VALUES,
  SUBSCRIPTION_INVOICE_STATUS_VALUES,
  SUBSCRIPTION_PAYMENT_METHOD_VALUES,
  SUBSCRIPTION_PAYMENT_STATUS_VALUES,
} from "../../platform/presentation/platform-billing.dto.js";

export class SubmitTenantPaymentProofDto {
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHOD_VALUES, example: "KBZPAY" })
  @IsIn(SUBSCRIPTION_PAYMENT_METHOD_VALUES)
  readonly paymentMethod!: (typeof SUBSCRIPTION_PAYMENT_METHOD_VALUES)[number];

  @ApiProperty({ minLength: 2, maxLength: 120, example: "KBZ-20261217-123456" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly referenceNumber!: string;

  @ApiPropertyOptional({ maxLength: 160, example: "U Aung Kyaw" })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly payerName?: string;

  @ApiPropertyOptional({ maxLength: 32, example: "09250001001" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly payerPhone?: string;

  @ApiPropertyOptional({ maxLength: 500, example: "Paid via KBZPay merchant scan" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly proofNote?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly paidAt?: string;
}

export class TenantBillingPaymentDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ format: "uuid" }) readonly invoiceId!: string;
  @ApiProperty({ example: "29000.00" }) readonly amount!: string;
  @ApiProperty({ example: "MMK" }) readonly currency!: string;
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHOD_VALUES }) readonly paymentMethod!: string;
  @ApiProperty({ example: "KBZ-20261217-123456" }) readonly referenceNumber!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly payerName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly payerPhone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly proofNote!: string | null;
  @ApiProperty({ format: "date-time" }) readonly paidAt!: string;
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_STATUS_VALUES }) readonly status!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly verifiedAt!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly rejectionReason!: string | null;
  @ApiProperty({ format: "date-time" }) readonly createdAt!: string;
}

export class TenantBillingInvoiceDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ example: "SUB-202612-0001" }) readonly invoiceNumber!: string;
  @ApiProperty({ example: "starter" }) readonly planCode!: string;
  @ApiProperty({ example: "Starter Retail Plan" }) readonly planName!: string;
  @ApiProperty({ enum: BILLING_CYCLE_VALUES }) readonly billingCycle!: string;
  @ApiProperty({ example: "MMK" }) readonly currency!: string;
  @ApiProperty({ example: "29000.00" }) readonly amount!: string;
  @ApiProperty({ format: "date-time" }) readonly periodStart!: string;
  @ApiProperty({ format: "date-time" }) readonly periodEnd!: string;
  @ApiProperty({ format: "date-time" }) readonly dueDate!: string;
  @ApiProperty({ enum: SUBSCRIPTION_INVOICE_STATUS_VALUES }) readonly status!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly notes!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly paidAt!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly voidedAt!: string | null;
  @ApiProperty({ format: "date-time" }) readonly createdAt!: string;
  @ApiProperty({ type: [TenantBillingPaymentDto] })
  readonly payments!: TenantBillingPaymentDto[];
}

export class TenantBillingSubscriptionDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ example: "starter" }) readonly planCode!: string;
  @ApiProperty({ example: "Starter Retail Plan" }) readonly planName!: string;
  @ApiProperty({ example: "29000.00" }) readonly monthlyPrice!: string;
  @ApiPropertyOptional({ type: String, nullable: true, example: "290000.00" })
  readonly annualPrice!: string | null;
  @ApiProperty({ enum: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] })
  readonly status!: string;
  @ApiProperty({ enum: BILLING_CYCLE_VALUES }) readonly billingCycle!: string;
  @ApiProperty({ format: "date-time" }) readonly startsAt!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly endsAt!: string | null;
  @ApiProperty({ example: 7 }) readonly gracePeriodDays!: number;
  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly pastDueSince!: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) readonly daysUntilExpiry!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) readonly graceDaysRemaining!:
    number | null;
  @ApiProperty({ enum: ["NONE", "EXPIRING_SOON", "PAST_DUE", "SUSPENDED"] })
  readonly warningLevel!: string;
}

export class TenantBillingUsageDto {
  @ApiProperty() readonly activeUsersCount!: number;
  @ApiProperty() readonly pendingInvitationsCount!: number;
  @ApiPropertyOptional({ type: Number, nullable: true }) readonly maxUsers!: number | null;
  @ApiProperty() readonly activeBranchesCount!: number;
  @ApiPropertyOptional({ type: Number, nullable: true }) readonly maxBranches!: number | null;
}

export class PlatformPaymentInstructionsDto {
  @ApiPropertyOptional({ type: String, nullable: true }) readonly kbzPayPhone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly kbzPayName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly wavePayPhone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly wavePayName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly bankName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly bankAccountNumber!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly bankAccountName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly supportPhone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly note!: string | null;
}

export class TenantBillingOverviewResponseDto {
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty() readonly tenantName!: string;
  @ApiProperty() readonly domainCode!: string;
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiPropertyOptional({ type: TenantBillingSubscriptionDto, nullable: true })
  readonly subscription!: TenantBillingSubscriptionDto | null;
  @ApiProperty({ type: TenantBillingUsageDto })
  readonly usage!: TenantBillingUsageDto;
  @ApiProperty({ type: [TenantBillingInvoiceDto] })
  readonly invoices!: TenantBillingInvoiceDto[];
  @ApiProperty({ type: PlatformPaymentInstructionsDto })
  readonly paymentInstructions!: PlatformPaymentInstructionsDto;
}
