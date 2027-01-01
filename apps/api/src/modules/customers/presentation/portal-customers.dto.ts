import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength } from "class-validator";
import { normalizeMyanmarDigits } from "@retail-erp/shared-utils";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

const PORTAL_VISIBLE_INVOICE_STATUSES = ["FINALIZED", "MIGRATED", "VOIDED"] as const;
const PORTAL_THEME_MODES = ["LIGHT", "DARK", "SYSTEM"] as const;
const PORTAL_LOCALES = ["EN", "MY"] as const;

export class PortalPreferencesDto {
  @ApiProperty({ enum: PORTAL_THEME_MODES, example: "LIGHT" })
  readonly themeMode!: (typeof PORTAL_THEME_MODES)[number];

  @ApiProperty({ enum: PORTAL_LOCALES, example: "EN" })
  readonly locale!: (typeof PORTAL_LOCALES)[number];

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class UpdatePortalPreferencesDto {
  @ApiPropertyOptional({ enum: PORTAL_THEME_MODES })
  @IsOptional()
  @IsIn(PORTAL_THEME_MODES)
  readonly themeMode?: (typeof PORTAL_THEME_MODES)[number];

  @ApiPropertyOptional({ enum: PORTAL_LOCALES })
  @IsOptional()
  @IsIn(PORTAL_LOCALES)
  readonly locale?: (typeof PORTAL_LOCALES)[number];
}

export class PortalProfileResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly customerId!: string;

  @ApiProperty({ format: "uuid" })
  readonly customerUserId!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty()
  readonly tenantSlug!: string;

  @ApiProperty()
  readonly tenantName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly tenantNameSecondary?: string | null;

  @ApiProperty()
  readonly defaultCurrency!: string;

  @ApiProperty()
  readonly currencyScale!: number;

  @ApiProperty()
  readonly code!: string;

  @ApiProperty()
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary?: string | null;

  @ApiProperty()
  readonly phone!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly email!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly address!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly creditLimit!: string | null;

  @ApiProperty()
  readonly outstandingArBalance!: string;

  @ApiProperty({ example: "0.0000" })
  readonly loyaltyBalance!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly lastLoginAt!: string | null;

  @ApiProperty({ type: PortalPreferencesDto })
  readonly preferences!: PortalPreferencesDto;
}

export class PortalListInvoicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PORTAL_VISIBLE_INVOICE_STATUSES })
  @IsOptional()
  @IsIn(PORTAL_VISIBLE_INVOICE_STATUSES)
  readonly status?: "FINALIZED" | "MIGRATED" | "VOIDED";

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly unpaidOnly: boolean = false;

  @ApiPropertyOptional({
    example: "INV-2026",
    maxLength: 120,
    description:
      "Optional case-insensitive search across invoice number, original invoice number, and notes.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class PortalListReceiptsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: "RCP-2026",
    maxLength: 120,
    description:
      "Optional case-insensitive search across receipt number, payment number, reference number, and notes.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class PortalInvoiceSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly originalInvoiceNumber!: string | null;

  @ApiProperty()
  readonly sourceType!: string;

  @ApiProperty({ enum: PORTAL_VISIBLE_INVOICE_STATUSES })
  readonly status!: string;

  @ApiProperty({ format: "date-time" })
  readonly issuedAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly dueAt!: string | null;

  @ApiProperty()
  readonly subtotal!: string;

  @ApiProperty()
  readonly discountTotal!: string;

  @ApiProperty()
  readonly taxTotal!: string;

  @ApiProperty()
  readonly grandTotal!: string;

  @ApiProperty()
  readonly paidTotal!: string;

  @ApiProperty()
  readonly creditedTotal!: string;

  @ApiProperty()
  readonly returnedTotal!: string;

  @ApiProperty()
  readonly outstandingAmount!: string;
}

export class PortalInvoiceItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly descriptionSnapshot!: string;

  @ApiProperty()
  readonly quantity!: string;

  @ApiProperty()
  readonly unitPrice!: string;

  @ApiPropertyOptional({ enum: ["FIXED", "PERCENTAGE"], nullable: true })
  readonly discountType!: "FIXED" | "PERCENTAGE" | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly discountValue!: string | null;

  @ApiProperty()
  readonly itemDiscountAmount!: string;

  @ApiProperty()
  readonly discountAmount!: string;

  @ApiProperty()
  readonly taxRate!: string;

  @ApiProperty()
  readonly taxAmount!: string;

  @ApiProperty()
  readonly lineTotal!: string;
}

export class PortalInvoiceDiscountDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly discountType!: string;

  @ApiProperty()
  readonly discountValue!: string;

  @ApiProperty()
  readonly computedAmount!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly reason!: string | null;
}

export class PortalInvoicePaymentAllocationDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly paymentId!: string;

  @ApiProperty()
  readonly paymentNumber!: string;

  @ApiProperty()
  readonly paymentMethod!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly paymentMethodLabel?: string | null;

  @ApiProperty()
  readonly allocatedAmount!: string;

  @ApiProperty({ format: "date-time" })
  readonly paidAt!: string;
}

export class PortalInvoiceDetailDto extends PortalInvoiceSummaryDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ type: [PortalInvoiceItemDto] })
  readonly items!: PortalInvoiceItemDto[];

  @ApiProperty({ type: [PortalInvoiceDiscountDto] })
  readonly discounts!: PortalInvoiceDiscountDto[];

  @ApiProperty({ type: [PortalInvoicePaymentAllocationDto] })
  readonly allocations!: PortalInvoicePaymentAllocationDto[];
}

export class PaginatedPortalInvoicesResponseDto {
  @ApiProperty({ type: [PortalInvoiceSummaryDto] })
  readonly data!: PortalInvoiceSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class PortalReceiptSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly paymentId!: string;

  @ApiProperty()
  readonly receiptNumber!: string;

  @ApiProperty()
  readonly paymentNumber!: string;

  @ApiProperty()
  readonly paymentMethod!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly paymentMethodLabel?: string | null;

  @ApiProperty()
  readonly paymentStatus!: string;

  @ApiProperty()
  readonly amount!: string;

  @ApiProperty({ format: "date-time" })
  readonly issuedAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;
}

export class PortalReceiptAllocationDto {
  @ApiProperty({ format: "uuid" })
  readonly invoiceId!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly originalInvoiceNumber!: string | null;

  @ApiProperty()
  readonly allocatedAmount!: string;

  @ApiProperty()
  readonly invoiceGrandTotal!: string;
}

export class PortalReceiptDetailDto extends PortalReceiptSummaryDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly referenceNo!: string | null;

  @ApiProperty()
  readonly unallocatedAmount!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly tenantName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly tenantNameSecondary?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly shopTagline?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly shopPhone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly shopAddress?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly receiptHeaderNote?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly footerNote?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly kbzPayPhone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly kbzPayName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly wavePayPhone?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly wavePayName?: string | null;

  @ApiProperty({ type: [PortalReceiptAllocationDto] })
  readonly allocations!: PortalReceiptAllocationDto[];
}

export class PaginatedPortalReceiptsResponseDto {
  @ApiProperty({ type: [PortalReceiptSummaryDto] })
  readonly data!: PortalReceiptSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class PortalLoyaltyTransactionDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly txType!: string;

  @ApiProperty()
  readonly pointsDelta!: string;

  @ApiProperty()
  readonly balanceAfter!: string;

  @ApiProperty()
  readonly referenceType!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly referenceId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PortalLoyaltyResponseDto {
  @ApiProperty()
  readonly currentBalance!: string;

  @ApiProperty()
  readonly lifetimeEarned!: string;

  @ApiProperty()
  readonly lifetimeRedeemed!: string;

  @ApiProperty({ type: [PortalLoyaltyTransactionDto] })
  readonly transactions!: PortalLoyaltyTransactionDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class DeactivatePortalAccessDto {
  @ApiProperty({
    example: "123456",
    description: "Current 6–12 digit customer portal passcode required to confirm deactivation.",
  })
  @Transform(({ value }) =>
    typeof value === "string" ? normalizeMyanmarDigits(value).trim() : value,
  )
  @IsString()
  @Matches(/^\d{6,12}$/, { message: "Passcode must be between 6 and 12 digits." })
  readonly passcode!: string;

  @ApiPropertyOptional({
    example: "No longer need mobile access",
    maxLength: 250,
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(250)
  readonly reason?: string;
}

export class DeactivatePortalAccessResponseDto {
  @ApiProperty({ example: true })
  readonly deactivated!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly deactivatedAt!: string;
}
