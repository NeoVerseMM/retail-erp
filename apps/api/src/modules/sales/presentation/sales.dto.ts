import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsISO8601,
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
import type {
  OfflineSyncConflictStatusValue,
  SaleChannelValue,
  SaleReconciliationStatusValue,
  SaleStatusValue,
} from "../domain/sale.repository.js";
import type { OfflineSyncSaleOutcomeStatus } from "../application/sales.service.js";

const SALE_CHANNELS: readonly SaleChannelValue[] = ["POS", "BACKOFFICE"];
const SALE_STATUSES: readonly SaleStatusValue[] = ["DRAFT", "COMPLETED", "VOIDED"];
const SALE_RECONCILIATION_STATUSES: readonly SaleReconciliationStatusValue[] = [
  "NONE",
  "OVERSOLD_OFFLINE",
  "RESOLVED",
];
const OFFLINE_SYNC_CONFLICT_STATUSES: readonly OfflineSyncConflictStatusValue[] = [
  "OPEN",
  "RESOLVED",
];
const OFFLINE_SYNC_OUTCOME_STATUSES: readonly OfflineSyncSaleOutcomeStatus[] = [
  "SYNCED",
  "SYNCED_OVERSOLD",
  "ALREADY_SYNCED",
  "REJECTED",
];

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

  @ApiPropertyOptional({ enum: ["FIXED", "PERCENTAGE"], nullable: true })
  readonly discountType!: DiscountTypeValue | null;

  @ApiPropertyOptional({ example: "10.00", nullable: true })
  readonly discountValue!: string | null;

  @ApiProperty({ example: "0.00" })
  readonly itemDiscountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly allocatedInvoiceDiscountAmount!: string;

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
  readonly lineDiscountTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly invoiceDiscountAmount!: string;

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

  @ApiPropertyOptional({ enum: ["FIXED", "PERCENTAGE"], nullable: true })
  readonly discountType!: DiscountTypeValue | null;

  @ApiPropertyOptional({ example: "10.00", nullable: true })
  readonly discountValue!: string | null;

  @ApiProperty({ example: "0.00" })
  readonly discountAmount!: string;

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

  @ApiPropertyOptional({ example: "OFF-MAIN-20270101-0001", nullable: true })
  readonly offlineReceiptNumber?: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly offlineSoldAt?: string | null;

  @ApiPropertyOptional({ default: false })
  readonly isLateOfflineSync?: boolean;

  @ApiPropertyOptional({ enum: SALE_RECONCILIATION_STATUSES, default: "NONE" })
  readonly reconciliationStatus?: SaleReconciliationStatusValue;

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

export class OfflineSyncSaleItemDto {
  @ApiProperty({
    minLength: 8,
    maxLength: 128,
    example: "pos-off-01942250-7b1c-7000-8000-000000000001",
    description: "Client-generated per-sale idempotency key for safe flaky-network retries.",
  })
  @TrimString()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  readonly idempotencyKey!: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 64,
    example: "OFF-MAIN-20270101-0001",
    description: "Local offline POS receipt number printed at the counter.",
  })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  readonly offlineReceiptNumber!: string;

  @ApiProperty({
    format: "date-time",
    example: "2027-01-01T08:15:30.000Z",
    description: "Original UTC ISO-8601 counter timestamp when the offline sale occurred.",
  })
  @IsISO8601({ strict: true })
  readonly offlineSoldAt!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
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

  @ApiPropertyOptional({ type: InvoiceDiscountRequestDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => InvoiceDiscountRequestDto)
  readonly invoiceDiscount?: InvoiceDiscountRequestDto | null;

  @ApiProperty({
    type: [SplitPaymentTenderDto],
    description:
      "Required split payment tenders covering the full sale grandTotal (offline credit sales are rejected).",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SplitPaymentTenderDto)
  readonly payments!: SplitPaymentTenderDto[];
}

export class OfflineSyncSalesBatchDto {
  @ApiProperty({
    type: [OfflineSyncSaleItemDto],
    minItems: 1,
    maxItems: 50,
    description:
      "1 to 50 queued offline POS sales to reconcile in chronological offlineSoldAt order.",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OfflineSyncSaleItemDto)
  readonly sales!: OfflineSyncSaleItemDto[];
}

export class OfflineSyncOversoldItemDto {
  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "5.0000" })
  readonly requestedBaseQty!: string;

  @ApiProperty({ example: "2.0000" })
  readonly availableBeforeBaseQty!: string;

  @ApiProperty({ example: "-3.0000" })
  readonly balanceAfterBaseQty!: string;

  @ApiProperty({ example: "3.0000" })
  readonly shortfallBaseQty!: string;
}

export class OfflineSyncSaleOutcomeDto {
  @ApiProperty({ enum: OFFLINE_SYNC_OUTCOME_STATUSES })
  readonly status!: OfflineSyncSaleOutcomeStatus;

  @ApiProperty({ example: "pos-off-01942250-7b1c-7000-8000-000000000001" })
  readonly idempotencyKey!: string;

  @ApiProperty({ example: "OFF-MAIN-20270101-0001" })
  readonly offlineReceiptNumber!: string;

  @ApiPropertyOptional({ format: "uuid" })
  readonly saleId?: string;

  @ApiPropertyOptional({ example: "SAL-2027-00001" })
  readonly saleNumber?: string;

  @ApiPropertyOptional({ format: "uuid" })
  readonly invoiceId?: string;

  @ApiPropertyOptional({ example: "INV-2027-00001", nullable: true })
  readonly invoiceNumber?: string | null;

  @ApiPropertyOptional({ enum: SALE_RECONCILIATION_STATUSES })
  readonly reconciliationStatus?: SaleReconciliationStatusValue;

  @ApiPropertyOptional()
  readonly isLateOfflineSync?: boolean;

  @ApiProperty({ type: [OfflineSyncOversoldItemDto] })
  readonly oversoldItems!: OfflineSyncOversoldItemDto[];

  @ApiPropertyOptional({ example: "OFFLINE_CREDIT_SALE_NOT_ALLOWED" })
  readonly errorCode?: string;

  @ApiPropertyOptional()
  readonly errorMessage?: string;
}

export class OfflineSyncSalesBatchResponseDto {
  @ApiProperty({ format: "date-time" })
  readonly serverTime!: string;

  @ApiProperty({ example: 3 })
  readonly totalReceived!: number;

  @ApiProperty({
    example: 1,
    description:
      "Number of newly reconciled sales that completed without stock shortfalls (status=SYNCED).",
  })
  readonly syncedCount!: number;

  @ApiProperty({
    example: 1,
    description:
      "Number of newly reconciled sales finalized with stock shortfalls (status=SYNCED_OVERSOLD).",
  })
  readonly oversoldCount!: number;

  @ApiProperty({
    example: 1,
    description:
      "Number of idempotent replays of already-reconciled offline sales (status=ALREADY_SYNCED).",
  })
  readonly alreadySyncedCount!: number;

  @ApiProperty({
    example: 0,
    description:
      "Number of sales rejected due to business-rule, permission, or validation failures (status=REJECTED).",
  })
  readonly rejectedCount!: number;

  @ApiProperty({ type: [OfflineSyncSaleOutcomeDto] })
  readonly results!: OfflineSyncSaleOutcomeDto[];
}

export class ListOfflineSyncConflictsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ enum: OFFLINE_SYNC_CONFLICT_STATUSES })
  @IsOptional()
  @IsIn(OFFLINE_SYNC_CONFLICT_STATUSES)
  readonly status?: OfflineSyncConflictStatusValue;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly saleId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly productId?: string;
}

export class ResolveOfflineSyncConflictDto {
  @ApiProperty({
    example: "Recounted shelf stock and posted count adjustment ADJ-2027-00014",
    minLength: 3,
    maxLength: 1000,
  })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  readonly resolutionNote!: string;
}

export class OfflineSyncConflictItemDto {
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
  readonly saleId!: string;

  @ApiProperty({ example: "SAL-2027-00001" })
  readonly saleNumber!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly invoiceId!: string | null;

  @ApiPropertyOptional({ example: "INV-2027-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "Copper Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiProperty({ example: "MTR" })
  readonly baseUnitCode!: string;

  @ApiProperty({ example: "OFF-MAIN-20270101-0001" })
  readonly offlineReceiptNumber!: string;

  @ApiProperty({ example: "OVERSOLD_OFFLINE" })
  readonly conflictType!: string;

  @ApiProperty({ enum: OFFLINE_SYNC_CONFLICT_STATUSES })
  readonly status!: OfflineSyncConflictStatusValue;

  @ApiProperty({ example: "5.0000" })
  readonly requestedBaseQty!: string;

  @ApiProperty({ example: "2.0000" })
  readonly availableBeforeBaseQty!: string;

  @ApiProperty({ example: "-3.0000" })
  readonly balanceAfterBaseQty!: string;

  @ApiProperty({ example: "3.0000" })
  readonly shortfallBaseQty!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly resolvedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly resolvedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly resolutionNote!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedOfflineSyncConflictsResponseDto {
  @ApiProperty({ type: [OfflineSyncConflictItemDto] })
  readonly data!: OfflineSyncConflictItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
