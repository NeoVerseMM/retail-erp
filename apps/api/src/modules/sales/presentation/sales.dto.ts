import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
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
import {
  CommercialCartLineDto,
  InvoiceDetailDto,
  InvoiceDiscountRequestDto,
  SplitPaymentTenderDto,
} from "../../invoices/presentation/invoices.dto.js";
import { PaymentItemDto } from "../../payments/presentation/payments.dto.js";
import type { DiscountTypeValue } from "../domain/sales-calculator.js";
import type { SaleChannelValue, SaleStatusValue } from "../domain/sale.repository.js";

const SALE_CHANNELS: readonly SaleChannelValue[] = ["POS", "BACKOFFICE"];
const SALE_STATUSES: readonly SaleStatusValue[] = ["DRAFT", "COMPLETED", "VOIDED"];

export class CalculateSalesCartDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly saleId?: string | null;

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

export class RequestDiscountOverrideDto extends CalculateSalesCartDto {
  @ApiProperty({ example: "Long-term electrical contractor bulk order" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;

  @ApiPropertyOptional({ example: "owner@pilot-electronics.local" })
  @IsOptional()
  @TrimString()
  @IsEmail()
  @MaxLength(255)
  readonly approverEmail?: string;

  @ApiPropertyOptional({ minLength: 8, maxLength: 128 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  readonly approverPassword?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly approverMembershipId?: string;

  @ApiPropertyOptional({ minLength: 6, maxLength: 8, example: "258014" })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6,8}$/, { message: "approverPin must be 6 to 8 digits." })
  readonly approverPin?: string;
}

export class CreateDraftSaleDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiPropertyOptional({ enum: SALE_CHANNELS })
  @IsOptional()
  @IsIn(SALE_CHANNELS)
  readonly channel?: SaleChannelValue;

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiProperty({ type: [CommercialCartLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialCartLineDto)
  readonly items!: CommercialCartLineDto[];
}

export class UpdateDraftSaleDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({ type: [CommercialCartLineDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialCartLineDto)
  readonly items?: CommercialCartLineDto[];
}

export class CheckoutSaleDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly saleId?: string | null;

  @ApiPropertyOptional({ enum: SALE_CHANNELS })
  @IsOptional()
  @IsIn(SALE_CHANNELS)
  readonly channel?: SaleChannelValue;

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

  @ApiPropertyOptional({ description: "Single-use bound manager discount override token" })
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

  @ApiProperty({ type: [CommercialCartLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CommercialCartLineDto)
  readonly items!: CommercialCartLineDto[];

  @ApiPropertyOptional({ type: [SplitPaymentTenderDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SplitPaymentTenderDto)
  readonly payments?: SplitPaymentTenderDto[];
}

export class ListSalesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ enum: SALE_STATUSES })
  @IsOptional()
  @IsIn(SALE_STATUSES)
  readonly status?: SaleStatusValue;

  @ApiPropertyOptional({ example: "SAL-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class CalculatedCartLineDto {
  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly unitCode!: string;

  @ApiProperty({ example: "Copper Electrical Wire 2.5mm" })
  readonly descriptionSnapshot!: string;

  @ApiProperty()
  readonly unitAllowsDecimal!: boolean;

  @ApiProperty({ example: "10.0" })
  readonly quantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "10.0" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "650.00" })
  readonly catalogUnitPrice!: string;

  @ApiProperty({ example: "620.00" })
  readonly actualUnitPrice!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxRate!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxAmount!: string;

  @ApiProperty({ example: "6200.00" })
  readonly lineTotal!: string;

  @ApiProperty({ example: "90.0" })
  readonly availableBranchStock!: string;

  @ApiProperty()
  readonly hasSufficientStock!: boolean;
}

export class CalculateSalesCartResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  readonly customerId!: string;

  @ApiProperty()
  readonly customerIsWalkIn!: boolean;

  @ApiPropertyOptional({ nullable: true })
  readonly customerCreditLimit!: string | null;

  @ApiProperty({ example: 15 })
  readonly customerCreditDays!: number;

  @ApiProperty({ example: "0.00" })
  readonly customerOpenArBalance!: string;

  @ApiProperty()
  readonly requireManagerPinForOverride!: boolean;

  @ApiProperty()
  readonly allowNegativeStock!: boolean;

  @ApiProperty({ example: "6500.00" })
  readonly catalogSubtotal!: string;

  @ApiProperty({ example: "6200.00" })
  readonly subtotal!: string;

  @ApiProperty({ example: "300.00" })
  readonly linePriceReductionTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxTotal!: string;

  @ApiProperty({ example: "6200.00" })
  readonly grandTotal!: string;

  @ApiProperty({ example: "300.00" })
  readonly effectiveDiscountAmount!: string;

  @ApiProperty({ example: "4.62" })
  readonly effectiveDiscountPercent!: string;

  @ApiProperty({ example: "5.00" })
  readonly callerMaxDiscountPercent!: string;

  @ApiProperty()
  readonly requiresDiscountOverride!: boolean;

  @ApiProperty()
  readonly cartPayloadHash!: string;

  @ApiProperty({ type: [CalculatedCartLineDto] })
  readonly lines!: CalculatedCartLineDto[];
}

export class DiscountOverrideResponseDto {
  @ApiProperty()
  readonly overrideToken!: string;

  @ApiProperty({ format: "date-time" })
  readonly expiresAt!: string;

  @ApiProperty({ format: "uuid" })
  readonly approvedById!: string;

  @ApiProperty({ example: "Pilot Shop Owner" })
  readonly approvedByName!: string;

  @ApiProperty({ example: "12.00" })
  readonly effectiveDiscountPercent!: string;

  @ApiProperty({ example: "1200.00" })
  readonly approvedDiscountTotal!: string;

  @ApiProperty()
  readonly cartPayloadHash!: string;
}

export class SaleItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "Copper Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly unitCode!: string;

  @ApiProperty({ example: "10.0" })
  readonly quantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "650.00" })
  readonly catalogUnitPrice!: string;

  @ApiProperty({ example: "620.00" })
  readonly actualUnitPrice!: string;

  @ApiProperty({ example: "6200.00" })
  readonly lineTotal!: string;
}

export class SaleRecordDto {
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

  @ApiProperty({ example: "WALK-IN" })
  readonly customerCode!: string;

  @ApiProperty({ example: "Walk-In Customer" })
  readonly customerName!: string;

  @ApiProperty({ example: "SAL-2026-00001" })
  readonly saleNumber!: string;

  @ApiProperty({ enum: SALE_CHANNELS })
  readonly channel!: SaleChannelValue;

  @ApiProperty({ enum: SALE_STATUSES })
  readonly status!: SaleStatusValue;

  @ApiProperty({ format: "date-time" })
  readonly soldAt!: string;

  @ApiProperty({ format: "uuid" })
  readonly cashierId!: string;

  @ApiPropertyOptional({ enum: ["FIXED", "PERCENTAGE"], nullable: true })
  readonly discountType!: DiscountTypeValue | null;

  @ApiPropertyOptional({ nullable: true })
  readonly discountValue!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly discountReason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly invoiceId!: string | null;

  @ApiPropertyOptional({ example: "INV-2026-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;

  @ApiProperty({ type: [SaleItemDto] })
  readonly items!: SaleItemDto[];
}

export class PaginatedSalesResponseDto {
  @ApiProperty({ type: [SaleRecordDto] })
  readonly data!: SaleRecordDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class SaleCheckoutResponseDto {
  @ApiProperty({ type: SaleRecordDto })
  readonly sale!: SaleRecordDto;

  @ApiProperty({ type: InvoiceDetailDto })
  readonly invoice!: InvoiceDetailDto;

  @ApiProperty({ type: [PaymentItemDto] })
  readonly payments!: PaymentItemDto[];
}
