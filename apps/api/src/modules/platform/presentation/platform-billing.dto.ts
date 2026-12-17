import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";

export const BILLING_CYCLE_VALUES = ["MONTHLY", "ANNUAL"] as const;
export const SUBSCRIPTION_INVOICE_STATUS_VALUES = [
  "OPEN",
  "PENDING_VERIFICATION",
  "PAID",
  "OVERDUE",
  "VOID",
] as const;
export const SUBSCRIPTION_PAYMENT_METHOD_VALUES = [
  "KBZPAY",
  "WAVEPAY",
  "MMQR",
  "BANK_TRANSFER",
  "CASH",
  "OTHER",
] as const;
export const SUBSCRIPTION_PAYMENT_STATUS_VALUES = ["SUBMITTED", "CONFIRMED", "REJECTED"] as const;

export class ListPlatformBillingInvoicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly tenantId?: string;

  @ApiPropertyOptional({ enum: SUBSCRIPTION_INVOICE_STATUS_VALUES })
  @IsOptional()
  @IsIn(SUBSCRIPTION_INVOICE_STATUS_VALUES)
  readonly status?: (typeof SUBSCRIPTION_INVOICE_STATUS_VALUES)[number];

  @ApiPropertyOptional({ example: "SUB-202612" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly search?: string;
}

export class IssueSubscriptionInvoiceDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly tenantId!: string;

  @ApiPropertyOptional({ example: "starter" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly planCode?: string;

  @ApiPropertyOptional({ enum: BILLING_CYCLE_VALUES, default: "MONTHLY" })
  @IsOptional()
  @IsIn(BILLING_CYCLE_VALUES)
  readonly billingCycle: (typeof BILLING_CYCLE_VALUES)[number] = "MONTHLY";

  @ApiPropertyOptional({ example: "29000.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly amount?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly periodStart?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly periodEnd?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 90, default: 7, example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  readonly dueDays?: number;

  @ApiPropertyOptional({ maxLength: 500, example: "Monthly Starter renewal invoice" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly notes?: string;
}

export class VoidSubscriptionInvoiceDto {
  @ApiProperty({ minLength: 3, maxLength: 300, example: "Issued duplicate renewal invoice" })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  readonly reason!: string;
}

export class RecordSubscriptionPaymentDto {
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHOD_VALUES, example: "KBZPAY" })
  @IsIn(SUBSCRIPTION_PAYMENT_METHOD_VALUES)
  readonly paymentMethod!: (typeof SUBSCRIPTION_PAYMENT_METHOD_VALUES)[number];

  @ApiProperty({ minLength: 2, maxLength: 120, example: "KBZ-20261217-884920" })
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

  @ApiPropertyOptional({ maxLength: 500, example: "Verified screenshot via Viber" })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly proofNote?: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly paidAt?: string;
}

export class ConfirmSubscriptionPaymentDto {
  @ApiPropertyOptional({ maxLength: 300, example: "Matched in KBZPay merchant settlement" })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  readonly note?: string;
}

export class RejectSubscriptionPaymentDto {
  @ApiProperty({
    minLength: 3,
    maxLength: 500,
    example: "Transaction reference not found in KBZPay statement",
  })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly rejectionReason!: string;
}

export class RunLifecycleSweepDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly dryRun?: boolean;
}

export class PlatformSubscriptionPaymentDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ format: "uuid" }) readonly invoiceId!: string;
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty({ example: "29000.00" }) readonly amount!: string;
  @ApiProperty({ example: "MMK" }) readonly currency!: string;
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_METHOD_VALUES }) readonly paymentMethod!: string;
  @ApiProperty({ example: "KBZ-20261217-884920" }) readonly referenceNumber!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly payerName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly payerPhone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly proofNote!: string | null;
  @ApiProperty({ format: "date-time" }) readonly paidAt!: string;
  @ApiProperty({ enum: SUBSCRIPTION_PAYMENT_STATUS_VALUES }) readonly status!: string;
  @ApiPropertyOptional({ format: "uuid", nullable: true }) readonly submittedByUserId!:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly submittedByEmail!: string | null;
  @ApiPropertyOptional({ format: "uuid", nullable: true }) readonly verifiedByUserId!:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly verifiedByEmail!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly verifiedAt!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly rejectionReason!: string | null;
  @ApiProperty({ format: "date-time" }) readonly createdAt!: string;
}

export class PlatformSubscriptionInvoiceDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ example: "SUB-202612-0001" }) readonly invoiceNumber!: string;
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty({ example: "Duwun Star Electronics" }) readonly tenantName!: string;
  @ApiProperty({ example: "DUWUNSTAR" }) readonly tenantDomainCode!: string;
  @ApiProperty({ example: "ACTIVE" }) readonly tenantStatus!: string;
  @ApiProperty({ format: "uuid" }) readonly subscriptionId!: string;
  @ApiProperty({ format: "uuid" }) readonly planId!: string;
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
  @ApiPropertyOptional({ format: "uuid", nullable: true }) readonly issuedByUserId!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly paidAt!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly voidedAt!: string | null;
  @ApiProperty({ format: "date-time" }) readonly createdAt!: string;
  @ApiProperty({ type: [PlatformSubscriptionPaymentDto] })
  readonly payments!: PlatformSubscriptionPaymentDto[];
}

export class PlatformBillingInvoicesSummaryDto {
  @ApiProperty() readonly pendingVerificationCount!: number;
  @ApiProperty() readonly openCount!: number;
  @ApiProperty() readonly overdueCount!: number;
  @ApiProperty({ example: "116000.00" }) readonly paidLast30DaysAmount!: string;
}

export class PaginatedPlatformBillingInvoicesResponseDto {
  @ApiProperty({ type: [PlatformSubscriptionInvoiceDto] })
  readonly data!: PlatformSubscriptionInvoiceDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;

  @ApiProperty({ type: PlatformBillingInvoicesSummaryDto })
  readonly summary!: PlatformBillingInvoicesSummaryDto;
}

export class LifecycleSweepTransitionDto {
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty() readonly tenantName!: string;
  @ApiProperty() readonly domainCode!: string;
  @ApiProperty({ format: "uuid" }) readonly subscriptionId!: string;
  @ApiProperty() readonly previousStatus!: string;
  @ApiProperty() readonly nextStatus!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly endsAt!: string | null;
  @ApiProperty() readonly gracePeriodDays!: number;
}

export class LifecycleSweepResponseDto {
  @ApiProperty() readonly dryRun!: boolean;
  @ApiProperty({ format: "date-time" }) readonly evaluatedAt!: string;
  @ApiProperty() readonly scannedSubscriptionsCount!: number;
  @ApiProperty() readonly markedPastDueCount!: number;
  @ApiProperty() readonly suspendedCount!: number;
  @ApiProperty() readonly markedOverdueInvoicesCount!: number;
  @ApiProperty({ type: [LifecycleSweepTransitionDto] })
  readonly transitions!: LifecycleSweepTransitionDto[];
}
