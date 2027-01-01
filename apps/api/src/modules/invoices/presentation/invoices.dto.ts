import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  MONEY_INPUT_PATTERN,
  PERCENT_INPUT_PATTERN,
  QUANTITY_INPUT_PATTERN,
} from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import type { CustomerPaymentMethodValue } from "../../payments/domain/payment-allocator.js";
import { CUSTOMER_PAYMENT_METHODS } from "../../payments/presentation/payments.dto.js";
import type { DiscountTypeValue } from "../../sales/domain/sales-calculator.js";
import type { InvoiceSourceTypeValue, InvoiceStatusValue } from "../domain/invoice.repository.js";
import type { ReturnSettlementTypeValue } from "../domain/sales-return-calculator.js";

const MONEY_PATTERN = MONEY_INPUT_PATTERN;
const QUANTITY_PATTERN = QUANTITY_INPUT_PATTERN;
const TAX_RATE_PATTERN = PERCENT_INPUT_PATTERN;

const INVOICE_STATUSES: readonly InvoiceStatusValue[] = [
  "DRAFT",
  "FINALIZED",
  "MIGRATED",
  "VOIDED",
];
const INVOICE_SOURCE_TYPES: readonly InvoiceSourceTypeValue[] = [
  "LIVE_SALE",
  "HISTORICAL_MANUAL",
  "HISTORICAL_IMPORT",
];
const DISCOUNT_TYPES: readonly DiscountTypeValue[] = ["FIXED", "PERCENTAGE"];
const RETURN_SETTLEMENT_TYPES: readonly ReturnSettlementTypeValue[] = [
  "CASH_REFUND",
  "CREDIT_NOTE",
];

export class InvoiceDiscountRequestDto {
  @ApiProperty({ enum: DISCOUNT_TYPES, example: "PERCENTAGE" })
  @IsIn(DISCOUNT_TYPES)
  readonly discountType!: DiscountTypeValue;

  @ApiProperty({ example: "10.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "discountValue must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly discountValue!: string;

  @ApiPropertyOptional({ example: "Contractor bundle discount", nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly reason?: string | null;
}

export class CommercialCartLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly productId!: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly unitId?: string;

  @ApiProperty({ example: "5.0000" })
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "quantity must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly quantity!: string;

  @ApiPropertyOptional({ example: "620.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "actualUnitPrice must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly actualUnitPrice?: string;

  @ApiPropertyOptional({ enum: DISCOUNT_TYPES, nullable: true, example: "PERCENTAGE" })
  @IsOptional()
  @IsIn(DISCOUNT_TYPES)
  readonly discountType?: DiscountTypeValue | null;

  @ApiPropertyOptional({ example: "10.00", nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "discountValue must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly discountValue?: string | null;
}

export class SplitPaymentTenderDto {
  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS, example: "CASH" })
  @IsIn(CUSTOMER_PAYMENT_METHODS)
  readonly paymentMethod!: CustomerPaymentMethodValue;

  @ApiProperty({ example: "50000.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "amount must be a positive decimal with up to 2 fractional digits.",
  })
  readonly amount!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  readonly referenceNo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly notes?: string | null;
}

export class ListInvoicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ enum: INVOICE_STATUSES })
  @IsOptional()
  @IsIn(INVOICE_STATUSES)
  readonly status?: InvoiceStatusValue;

  @ApiPropertyOptional({ enum: INVOICE_SOURCE_TYPES })
  @IsOptional()
  @IsIn(INVOICE_SOURCE_TYPES)
  readonly sourceType?: InvoiceSourceTypeValue;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly unpaidOnly: boolean = false;

  @ApiPropertyOptional({ example: "2026-12-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "fromDate must be YYYY-MM-DD." })
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-12-31" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "toDate must be YYYY-MM-DD." })
  readonly toDate?: string;

  @ApiPropertyOptional({ example: "INV-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class CreateHistoricalInvoiceItemDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly productId?: string | null;

  @ApiPropertyOptional({ example: "Old Led Light Tube 18W", maxLength: 255 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(255)
  readonly descriptionSnapshot?: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly unitId!: string;

  @ApiProperty({ example: "5.0000" })
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "quantity must be a positive decimal with up to 4 fractional digits.",
  })
  readonly quantity!: string;

  @ApiProperty({ example: "4500.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "unitPrice must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly unitPrice!: string;

  @ApiPropertyOptional({ example: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(TAX_RATE_PATTERN, { message: "taxRate must be a decimal percentage 0..100." })
  readonly taxRate?: string;
}

export class CreateHistoricalInvoiceDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiProperty({ example: "PAPER-1998-042", maxLength: 64 })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  readonly originalInvoiceNumber!: string;

  @ApiProperty({ format: "date-time", example: "2026-01-15T10:30:00Z" })
  @IsDateString()
  readonly issuedAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly dueAt?: string | null;

  @ApiPropertyOptional({ example: "10000.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "paidTotal must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly paidTotal?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly attachmentId?: string | null;

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiProperty({ type: [CreateHistoricalInvoiceItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateHistoricalInvoiceItemDto)
  readonly items!: CreateHistoricalInvoiceItemDto[];
}

export class CreateDraftInvoiceDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly dueAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiProperty({ type: [CommercialCartLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialCartLineDto)
  readonly items!: CommercialCartLineDto[];
}

export class UpdateDraftInvoiceDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly dueAt?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiPropertyOptional({ type: [CommercialCartLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialCartLineDto)
  readonly items?: CommercialCartLineDto[];
}

export class FinalizeInvoiceDto {
  @ApiPropertyOptional({ description: "Single-use manager discount override token" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(256)
  readonly discountOverrideToken?: string;

  @ApiPropertyOptional({
    description: "Single-use manager PIN approval token for credit limit override",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(256)
  readonly creditLimitApprovalToken?: string;

  @ApiPropertyOptional({ type: [SplitPaymentTenderDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SplitPaymentTenderDto)
  readonly payments?: SplitPaymentTenderDto[];
}

export class VoidInvoiceDto {
  @ApiProperty({ example: "Customer cancelled order before pickup" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export class ListSalesReturnsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly invoiceId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;
}

export class CreateSalesReturnLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly invoiceItemId!: string;

  @ApiProperty({ example: "2.0000" })
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "quantity must be a positive decimal with up to 4 fractional digits.",
  })
  readonly quantity!: string;
}

export class CreateSalesReturnDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly invoiceId!: string;

  @ApiProperty({ example: "Damaged LED drivers returned by contractor" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;

  @ApiProperty({ enum: RETURN_SETTLEMENT_TYPES, example: "CREDIT_NOTE" })
  @IsIn(RETURN_SETTLEMENT_TYPES)
  readonly settlementType!: ReturnSettlementTypeValue;

  @ApiPropertyOptional({ enum: CUSTOMER_PAYMENT_METHODS, example: "CASH", nullable: true })
  @IsOptional()
  @IsIn(CUSTOMER_PAYMENT_METHODS)
  readonly refundPaymentMethod?: CustomerPaymentMethodValue | null;

  @ApiProperty({ type: [CreateSalesReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateSalesReturnLineDto)
  readonly items!: CreateSalesReturnLineDto[];
}

export class InvoiceItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly productId!: string | null;

  @ApiProperty({ example: "Copper Electrical Wire 2.5mm" })
  readonly descriptionSnapshot!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly unitCode!: string;

  @ApiProperty()
  readonly unitAllowsDecimal!: boolean;

  @ApiProperty({ example: "5.0" })
  readonly quantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "5.0" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "650.00" })
  readonly catalogUnitPrice!: string;

  @ApiProperty({ example: "600.00" })
  readonly actualUnitPrice!: string;

  @ApiPropertyOptional({ enum: DISCOUNT_TYPES, nullable: true })
  readonly discountType!: DiscountTypeValue | null;

  @ApiPropertyOptional({ example: "10.00", nullable: true })
  readonly discountValue!: string | null;

  @ApiProperty({ example: "0.00" })
  readonly itemDiscountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxRate!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxAmount!: string;

  @ApiProperty({ example: "3000.00" })
  readonly lineTotal!: string;
}

export class InvoiceDiscountDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ enum: DISCOUNT_TYPES })
  readonly discountType!: DiscountTypeValue;

  @ApiProperty({ example: "10.00" })
  readonly discountValue!: string;

  @ApiProperty({ example: "500.00" })
  readonly computedAmount!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly reason!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly appliedById!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly approvedById!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class InvoiceAllocationSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly paymentId!: string;

  @ApiProperty({ example: "PAY-2026-00001" })
  readonly paymentNumber!: string;

  @ApiProperty({ example: "CASH" })
  readonly paymentMethod!: string;

  @ApiProperty({ example: "3000.00" })
  readonly allocatedAmount!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly reversedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class InvoiceReturnSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "SR-2026-00001" })
  readonly returnNumber!: string;

  @ApiProperty({ example: "1500.00" })
  readonly totalRefundAmount!: string;

  @ApiProperty({ enum: RETURN_SETTLEMENT_TYPES })
  readonly settlementType!: ReturnSettlementTypeValue;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class InvoiceSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Electrical Shop" })
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly customerId!: string;

  @ApiProperty({ example: "CUST-0001" })
  readonly customerCode!: string;

  @ApiProperty({ example: "U Kyaw Contractor" })
  readonly customerName!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly saleId!: string | null;

  @ApiPropertyOptional({ example: "INV-2026-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly originalInvoiceNumber!: string | null;

  @ApiProperty({ enum: INVOICE_SOURCE_TYPES })
  readonly sourceType!: InvoiceSourceTypeValue;

  @ApiProperty({ enum: INVOICE_STATUSES })
  readonly status!: InvoiceStatusValue;

  @ApiProperty({ format: "date-time" })
  readonly issuedAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly dueAt!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly finalizedAt!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly voidedAt!: string | null;

  @ApiProperty({ example: "5000.00" })
  readonly subtotal!: string;

  @ApiProperty({ example: "500.00" })
  readonly discountTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxTotal!: string;

  @ApiProperty({ example: "4500.00" })
  readonly grandTotal!: string;

  @ApiProperty({ example: "4500.00" })
  readonly paidTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly creditedTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly returnedTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly outstandingAmount!: string;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class InvoiceDetailDto extends InvoiceSummaryDto {
  @ApiPropertyOptional({ example: "Aung Kyaw", nullable: true })
  readonly cashierName!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly voidedById!: string | null;

  @ApiPropertyOptional({ example: "Manager Name", nullable: true })
  readonly voidedByName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly voidReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty()
  readonly version!: number;

  @ApiProperty({ type: [InvoiceItemDto] })
  readonly items!: InvoiceItemDto[];

  @ApiProperty({ type: [InvoiceDiscountDto] })
  readonly discounts!: InvoiceDiscountDto[];

  @ApiProperty({ type: [InvoiceAllocationSummaryDto] })
  readonly paymentAllocations!: InvoiceAllocationSummaryDto[];

  @ApiProperty({ type: [InvoiceReturnSummaryDto] })
  readonly returns!: InvoiceReturnSummaryDto[];
}

export class PaginatedInvoicesResponseDto {
  @ApiProperty({ type: [InvoiceSummaryDto] })
  readonly data!: InvoiceSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class SalesReturnItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly invoiceItemId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly productId!: string | null;

  @ApiPropertyOptional({ example: "DW-LED-12W", nullable: true })
  readonly sku!: string | null;

  @ApiProperty({ example: "12W Lotus LED Bulb (Multi-Color)" })
  readonly descriptionSnapshot!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "PCS" })
  readonly unitCode!: string;

  @ApiPropertyOptional({ example: "PCS", nullable: true })
  readonly baseUnitCode!: string | null;

  @ApiProperty({ example: "2.0" })
  readonly soldQuantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly quantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "1.0" })
  readonly baseQuantity!: string;

  @ApiPropertyOptional({ example: "45.0", nullable: true })
  readonly currentBranchStockOnHand!: string | null;

  @ApiProperty({ example: "4500.00" })
  readonly unitPrice!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountRefundAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxRefundAmount!: string;

  @ApiProperty({ example: "4500.00" })
  readonly lineTotal!: string;
}

export class SalesReturnDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Electrical Shop" })
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly invoiceId!: string;

  @ApiPropertyOptional({ example: "INV-2026-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly customerId!: string;

  @ApiProperty({ example: "CUST-0001" })
  readonly customerCode!: string;

  @ApiProperty({ example: "U Kyaw Contractor" })
  readonly customerName!: string;

  @ApiProperty({ example: "SR-2026-00001" })
  readonly returnNumber!: string;

  @ApiProperty()
  readonly reason!: string;

  @ApiProperty({ example: "4500.00" })
  readonly totalRefundAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly arCreditApplied!: string;

  @ApiProperty({ example: "4500.00" })
  readonly netSettlementAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly loyaltyRefundDeduction!: string;

  @ApiProperty({ enum: RETURN_SETTLEMENT_TYPES })
  readonly settlementType!: ReturnSettlementTypeValue;

  @ApiPropertyOptional({ enum: CUSTOMER_PAYMENT_METHODS, nullable: true })
  readonly refundPaymentMethod!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly cashierSessionId!: string | null;

  @ApiPropertyOptional({ example: "CS-2026-00001", nullable: true })
  readonly cashierSessionNumber!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiPropertyOptional({ example: "Aung Hein Htet", nullable: true })
  readonly createdByName!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ type: [SalesReturnItemDto] })
  readonly items!: SalesReturnItemDto[];
}

export class PaginatedSalesReturnsResponseDto {
  @ApiProperty({ type: [SalesReturnDto] })
  readonly data!: SalesReturnDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class InvoicePrintLineDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiPropertyOptional({ format: "uuid", nullable: true }) readonly productId!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly sku!: string | null;
  @ApiProperty() readonly descriptionSnapshot!: string;
  @ApiProperty() readonly unitCode!: string;
  @ApiProperty() readonly quantity!: string;
  @ApiProperty() readonly catalogUnitPrice!: string;
  @ApiProperty() readonly actualUnitPrice!: string;
  @ApiPropertyOptional({ enum: DISCOUNT_TYPES, nullable: true })
  readonly discountType!: DiscountTypeValue | null;
  @ApiPropertyOptional({ nullable: true }) readonly discountValue!: string | null;
  @ApiProperty() readonly itemDiscountAmount!: string;
  @ApiProperty() readonly discountAmount!: string;
  @ApiProperty() readonly taxAmount!: string;
  @ApiProperty() readonly lineTotal!: string;
}

export class InvoicePrintPaymentDto {
  @ApiProperty({ format: "uuid" }) readonly paymentId!: string;
  @ApiProperty() readonly paymentNumber!: string;
  @ApiPropertyOptional({ format: "uuid", nullable: true }) readonly receiptId!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly receiptNumber!: string | null;
  @ApiProperty() readonly paymentMethod!: string;
  @ApiProperty() readonly allocatedAmount!: string;
  @ApiPropertyOptional({ nullable: true }) readonly referenceNo!: string | null;
  @ApiProperty({ format: "date-time" }) readonly paidAt!: string;
  @ApiPropertyOptional({ nullable: true }) readonly receivedByName!: string | null;
}

export class InvoicePrintDataDto {
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty() readonly tenantName!: string;
  @ApiPropertyOptional({ nullable: true }) readonly tenantNameSecondary!: string | null;
  @ApiProperty() readonly defaultCurrency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly quantityScale!: number;
  @ApiPropertyOptional({ nullable: true }) readonly shopTagline!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly shopPhone!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly shopAddress!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly shopTaxId!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly shopFacebookPage!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly kbzPayPhone!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly kbzPayName!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly wavePayPhone!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly wavePayName!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly receiptHeaderNote!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly shopLogoUrl?: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly footerNote!: string | null;
  @ApiProperty({ format: "uuid" }) readonly invoiceId!: string;
  @ApiPropertyOptional({ nullable: true }) readonly invoiceNumber!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly originalInvoiceNumber!: string | null;
  @ApiProperty({ enum: INVOICE_SOURCE_TYPES }) readonly sourceType!: InvoiceSourceTypeValue;
  @ApiProperty({ enum: INVOICE_STATUSES }) readonly status!: InvoiceStatusValue;
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchCode!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiPropertyOptional({ nullable: true }) readonly branchAddress!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly branchPhone!: string | null;
  @ApiProperty({ format: "uuid" }) readonly customerId!: string;
  @ApiProperty() readonly customerCode!: string;
  @ApiProperty() readonly customerName!: string;
  @ApiPropertyOptional({ nullable: true }) readonly customerNameSecondary!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly customerPhone!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly customerAddress!: string | null;
  @ApiProperty() readonly customerIsWalkIn!: boolean;
  @ApiProperty() readonly customerCreditDays!: number;
  @ApiProperty() readonly customerOpenArBalance!: string;
  @ApiProperty({ format: "date-time" }) readonly issuedAt!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly dueAt!: string | null;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly finalizedAt!:
    string | null;
  @ApiProperty({ format: "uuid" }) readonly cashierId!: string;
  @ApiPropertyOptional({ nullable: true }) readonly cashierName!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly notes!: string | null;
  @ApiProperty() readonly subtotal!: string;
  @ApiProperty() readonly lineDiscountTotal!: string;
  @ApiProperty() readonly invoiceDiscountAmount!: string;
  @ApiProperty() readonly discountTotal!: string;
  @ApiProperty() readonly taxTotal!: string;
  @ApiProperty() readonly grandTotal!: string;
  @ApiProperty() readonly paidTotal!: string;
  @ApiProperty() readonly creditedTotal!: string;
  @ApiProperty() readonly returnedTotal!: string;
  @ApiProperty() readonly outstandingAmount!: string;
  @ApiProperty() readonly printCount!: number;
  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly lastPrintedAt!: string | null;
  @ApiProperty({ type: [InvoicePrintLineDto] }) readonly items!: InvoicePrintLineDto[];
  @ApiProperty({ type: [InvoicePrintPaymentDto] }) readonly payments!: InvoicePrintPaymentDto[];
}
