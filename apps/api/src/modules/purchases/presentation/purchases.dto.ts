import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import type {
  PurchaseStatusValue,
  SupplierPaymentMethodValue,
} from "../domain/purchase.repository.js";

const DECIMAL_PATTERN = /^\d+(\.\d{1,4})?$/;

const PURCHASE_STATUSES: readonly PurchaseStatusValue[] = [
  "DRAFT",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

const PAYMENT_METHODS: readonly SupplierPaymentMethodValue[] = [
  "CASH",
  "BANK_TRANSFER",
  "CARD",
  "OTHER",
];

export class ListPurchasesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly supplierId?: string;

  @ApiPropertyOptional({ enum: PURCHASE_STATUSES })
  @IsOptional()
  @IsIn(PURCHASE_STATUSES)
  readonly status?: PurchaseStatusValue;

  @ApiPropertyOptional({ example: "PO-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class CreatePurchaseLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly productId!: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Defaults to product base unit if omitted.",
  })
  @IsOptional()
  @IsUUID()
  readonly unitId?: string;

  @ApiProperty({ example: "2.0000" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "orderedQuantity must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly orderedQuantity!: string;

  @ApiProperty({ example: "49500.0000" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "unitCost must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly unitCost!: string;

  @ApiPropertyOptional({ example: "0.0000", default: "0.0000" })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "taxAmount must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly taxAmount?: string;
}

export class CreatePurchaseDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly supplierId!: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly purchasedAt?: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly dueAt?: string | null;

  @ApiPropertyOptional({ example: "0.0000", default: "0.0000" })
  @IsOptional()
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "discountAmount must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly discountAmount?: string;

  @ApiPropertyOptional({ example: "Monthly wire restock", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiProperty({ type: [CreatePurchaseLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseLineDto)
  readonly items!: CreatePurchaseLineDto[];
}

export class ReceivePurchaseLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly purchaseItemId!: string;

  @ApiProperty({ example: "1.0000" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "quantityToReceive must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly quantityToReceive!: string;
}

export class ReceivePurchaseDto {
  @ApiPropertyOptional({
    type: [ReceivePurchaseLineDto],
    description: "Optional partial receive lines. Omit to receive all remaining quantities.",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceivePurchaseLineDto)
  readonly items?: ReceivePurchaseLineDto[];
}

export class RecordPurchasePaymentDto {
  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiProperty({ example: "50000.0000" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "amount must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly amount!: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly paidAt?: string;

  @ApiPropertyOptional({ example: "KBZ-88412", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly referenceNo?: string | null;

  @ApiPropertyOptional({ example: "First installment", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;
}

export class PurchaseItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "ROLL" })
  readonly unitCode!: string;

  @ApiProperty()
  readonly unitAllowsDecimal!: boolean;

  @ApiProperty({ example: "2.0000" })
  readonly orderedQuantity!: string;

  @ApiProperty({ example: "1.0000" })
  readonly receivedQuantity!: string;

  @ApiProperty({ example: "90.0000" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "180.0000" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "49500.0000" })
  readonly unitCost!: string;

  @ApiProperty({ example: "0.0000" })
  readonly taxAmount!: string;

  @ApiProperty({ example: "99000.0000" })
  readonly lineTotal!: string;
}

export class PurchasePaymentDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly purchaseId!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiProperty({ example: "50000.0000" })
  readonly amount!: string;

  @ApiProperty({ format: "date-time" })
  readonly paidAt!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly referenceNo!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PurchaseSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Shop" })
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly supplierCode!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly supplierName!: string;

  @ApiProperty({ example: "PO-2026-00001" })
  readonly purchaseNumber!: string;

  @ApiProperty({ enum: PURCHASE_STATUSES })
  readonly status!: PurchaseStatusValue;

  @ApiProperty({ format: "date-time" })
  readonly purchasedAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly dueAt!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly receivedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly receivedById!: string | null;

  @ApiProperty({ example: "99000.0000" })
  readonly subtotal!: string;

  @ApiProperty({ example: "0.0000" })
  readonly discountAmount!: string;

  @ApiProperty({ example: "0.0000" })
  readonly taxTotal!: string;

  @ApiProperty({ example: "99000.0000" })
  readonly totalAmount!: string;

  @ApiProperty({ example: "50000.0000" })
  readonly paidAmount!: string;

  @ApiProperty({ example: "49000.0000" })
  readonly outstandingAmount!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PurchaseDetailDto extends PurchaseSummaryDto {
  @ApiProperty({ type: [PurchaseItemDto] })
  readonly items!: PurchaseItemDto[];

  @ApiProperty({ type: [PurchasePaymentDto] })
  readonly payments!: PurchasePaymentDto[];
}

export class PaginatedPurchasesResponseDto {
  @ApiProperty({ type: [PurchaseSummaryDto] })
  readonly data!: PurchaseSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
