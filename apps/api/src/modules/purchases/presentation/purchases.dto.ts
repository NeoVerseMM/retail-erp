import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN, QUANTITY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import {
  REORDER_SUGGESTION_STATUSES,
  type ReorderSuggestionStatus,
} from "../domain/reorder-planner.js";
import { THREE_WAY_MATCH_STATUSES, type ThreeWayMatchStatus } from "../domain/three-way-match.js";
import type {
  PurchaseStatusValue,
  SupplierInvoiceStatusValue,
  SupplierPaymentMethodValue,
} from "../domain/purchase.repository.js";

const MONEY_PATTERN = MONEY_INPUT_PATTERN;
const QUANTITY_PATTERN = QUANTITY_INPUT_PATTERN;

const PURCHASE_STATUSES: readonly PurchaseStatusValue[] = [
  "DRAFT",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

const SUPPLIER_INVOICE_STATUSES: readonly SupplierInvoiceStatusValue[] = [
  "OPEN",
  "PARTIALLY_PAID",
  "PAID",
  "VOIDED",
];

const PAYMENT_METHODS: readonly SupplierPaymentMethodValue[] = [
  "CASH",
  "MMQR",
  "KPAY",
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
  @Matches(QUANTITY_PATTERN, {
    message: "orderedQuantity must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly orderedQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "unitCost must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly unitCost!: string;

  @ApiPropertyOptional({ example: "0.00", default: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "taxAmount must be a non-negative decimal with up to 2 fractional digits.",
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

  @ApiPropertyOptional({ example: "0.00", default: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "discountAmount must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly discountAmount?: string;

  @ApiPropertyOptional({ example: "Monthly wire restock", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      "When true, keeps the purchase order unapproved until a manager with purchases.approve approves it.",
  })
  @IsOptional()
  @IsBoolean()
  readonly submitForApproval?: boolean;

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
  @Matches(QUANTITY_PATTERN, {
    message: "quantityToReceive must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly quantityToReceive!: string;
}

export class ReceivePurchaseDto {
  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly receivedAt?: string;

  @ApiPropertyOptional({ example: "Delivered in 2 cartons by truck", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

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
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly supplierInvoiceId?: string | null;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiProperty({ example: "50000.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "amount must be a non-negative decimal with up to 2 fractional digits.",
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

  @ApiProperty({ example: "2.0" })
  readonly orderedQuantity!: string;

  @ApiProperty({ example: "1.0" })
  readonly receivedQuantity!: string;

  @ApiProperty({ example: "0.0" })
  readonly returnedQuantity!: string;

  @ApiProperty({ example: "90.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "180.0" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  readonly unitCost!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxAmount!: string;

  @ApiProperty({ example: "99000.00" })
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

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly supplierInvoiceId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly supplierPaymentId!: string | null;

  @ApiProperty({ enum: PAYMENT_METHODS })
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly cashierSessionId!: string | null;

  @ApiProperty({ example: "50000.00" })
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

  @ApiProperty({ example: "99000.00" })
  readonly subtotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxTotal!: string;

  @ApiProperty({ example: "99000.00" })
  readonly totalAmount!: string;

  @ApiProperty({ example: "50000.00" })
  readonly paidAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly returnedAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly creditedAmount!: string;

  @ApiProperty({ example: "49000.00" })
  readonly outstandingAmount!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly approvedById!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly approvedAt!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ListGoodsReceiptsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly supplierId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly purchaseId?: string;

  @ApiPropertyOptional({ example: "GRN-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class GoodsReceiptItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly purchaseItemId!: string;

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

  @ApiProperty({ example: "1.0" })
  readonly receivedQuantity!: string;

  @ApiProperty({ example: "90.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "90.0" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  readonly unitCost!: string;

  @ApiProperty({ example: "550.0000" })
  readonly baseUnitCost!: string;

  @ApiProperty({ example: "49500.00" })
  readonly lineTotal!: string;
}

export class GoodsReceiptDto {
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
  readonly purchaseId!: string;

  @ApiProperty({ example: "PO-2026-00001" })
  readonly purchaseNumber!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly supplierCode!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly supplierName!: string;

  @ApiProperty({ example: "GRN-2026-00001" })
  readonly receiptNumber!: string;

  @ApiProperty({ format: "date-time" })
  readonly receivedAt!: string;

  @ApiProperty({ format: "uuid" })
  readonly receivedById!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ type: [GoodsReceiptItemDto] })
  readonly items!: GoodsReceiptItemDto[];
}

export class PaginatedGoodsReceiptsResponseDto {
  @ApiProperty({ type: [GoodsReceiptDto] })
  readonly data!: GoodsReceiptDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class ListSupplierInvoicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly supplierId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly purchaseId?: string;

  @ApiPropertyOptional({ enum: SUPPLIER_INVOICE_STATUSES })
  @IsOptional()
  @IsIn(SUPPLIER_INVOICE_STATUSES)
  readonly status?: SupplierInvoiceStatusValue;

  @ApiPropertyOptional({ example: "SINV-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class CreateSupplierInvoiceDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly goodsReceiptId?: string | null;

  @ApiPropertyOptional({ example: "BILL-YEW-8821", nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly supplierReferenceNo?: string | null;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly invoiceDate?: string;

  @ApiPropertyOptional({
    example: 30,
    nullable: true,
    description: "Optional override for supplier credit term days (defaults to supplier terms).",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  readonly creditTermDays?: number | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly dueDate?: string | null;

  @ApiProperty({ example: "49500.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "subtotal must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly subtotal!: string;

  @ApiPropertyOptional({ example: "0.00", default: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "discountAmount must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly discountAmount?: string;

  @ApiPropertyOptional({ example: "0.00", default: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "taxTotal must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly taxTotal?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    maxLength: 256,
    description:
      "Optional single-use manager PIN approval token (THREE_WAY_MATCH_OVERRIDE) when supplier bill exceeds received GRN tolerance.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  readonly approvalToken?: string | null;
}

export class SupplierInvoiceDto {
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

  @ApiProperty({ format: "uuid" })
  readonly purchaseId!: string;

  @ApiProperty({ example: "PO-2026-00001" })
  readonly purchaseNumber!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly goodsReceiptId!: string | null;

  @ApiProperty({ example: "SINV-2026-00001" })
  readonly invoiceNumber!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly supplierReferenceNo!: string | null;

  @ApiProperty({ enum: SUPPLIER_INVOICE_STATUSES })
  readonly status!: SupplierInvoiceStatusValue;

  @ApiProperty({ format: "date-time" })
  readonly invoiceDate!: string;

  @ApiPropertyOptional({ example: 30, nullable: true })
  readonly creditTermDays!: number | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly dueDate!: string | null;

  @ApiProperty({ example: "49500.00" })
  readonly subtotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly discountAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxTotal!: string;

  @ApiProperty({ example: "49500.00" })
  readonly totalAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly paidAmount!: string;

  @ApiProperty({ example: "0.00" })
  readonly creditedAmount!: string;

  @ApiProperty({ example: "49500.00" })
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

export class PaginatedSupplierInvoicesResponseDto {
  @ApiProperty({ type: [SupplierInvoiceDto] })
  readonly data!: SupplierInvoiceDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class CreatePurchaseReturnLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly purchaseItemId!: string;

  @ApiProperty({ example: "1.0000" })
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "quantityToReturn must be a positive decimal with up to 4 fractional digits.",
  })
  readonly quantityToReturn!: string;
}

export class CreatePurchaseReturnDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly supplierInvoiceId?: string | null;

  @ApiProperty({ example: "Damaged wire insulation returned to vendor" })
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  readonly reason!: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly returnedAt?: string;

  @ApiProperty({ type: [CreatePurchaseReturnLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseReturnLineDto)
  readonly items!: CreatePurchaseReturnLineDto[];
}

export class PurchaseReturnItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly purchaseItemId!: string;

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

  @ApiProperty({ example: "1.0" })
  readonly quantity!: string;

  @ApiProperty({ example: "90.0" })
  readonly conversionFactor!: string;

  @ApiProperty({ example: "90.0" })
  readonly baseQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  readonly unitCost!: string;

  @ApiProperty({ example: "550.0000" })
  readonly baseUnitCost!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxRefundAmount!: string;

  @ApiProperty({ example: "49500.00" })
  readonly lineTotal!: string;
}

export class PurchaseReturnDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  readonly purchaseId!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly supplierInvoiceId!: string | null;

  @ApiProperty({ example: "PRET-2026-00001" })
  readonly returnNumber!: string;

  @ApiProperty({ example: "Damaged wire insulation returned to vendor" })
  readonly reason!: string;

  @ApiProperty({ format: "date-time" })
  readonly returnedAt!: string;

  @ApiProperty({ example: "49500.00" })
  readonly totalReturnAmount!: string;

  @ApiProperty({ example: "49500.00" })
  readonly apCreditApplied!: string;

  @ApiProperty({ example: "0.00" })
  readonly refundDueAmount!: string;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ type: [PurchaseReturnItemDto] })
  readonly items!: PurchaseReturnItemDto[];
}

export class ThreeWayMatchSummaryDto {
  @ApiProperty({ enum: THREE_WAY_MATCH_STATUSES })
  readonly status!: ThreeWayMatchStatus;

  @ApiProperty({ example: "99000.00" })
  readonly orderedTotal!: string;

  @ApiProperty({ example: "49500.00" })
  readonly receivedValue!: string;

  @ApiProperty({ example: "49500.00" })
  readonly invoicedTotal!: string;

  @ApiProperty({ example: "0.00" })
  readonly unbilledReceivedValue!: string;

  @ApiProperty({ example: "0.00" })
  readonly varianceAmount!: string;

  @ApiPropertyOptional({ type: String, example: "0.00", nullable: true })
  readonly variancePercent!: string | null;

  @ApiProperty()
  readonly withinTolerance!: boolean;

  @ApiProperty()
  readonly requireGrnBeforeBill!: boolean;

  @ApiProperty({ example: "0.00" })
  readonly tolerancePercent!: string;

  @ApiProperty({ example: "0.00" })
  readonly toleranceAmount!: string;
}

export class PurchaseApprovalPolicyDto {
  @ApiProperty()
  readonly makerCheckerEnabled!: boolean;

  @ApiProperty()
  readonly requiresIndependentApproval!: boolean;

  @ApiProperty()
  readonly selfApprovalBlocked!: boolean;

  @ApiProperty({ example: "0.00" })
  readonly thresholdAmount!: string;
}

export class PurchaseDetailDto extends PurchaseSummaryDto {
  @ApiProperty({ type: [PurchaseItemDto] })
  readonly items!: PurchaseItemDto[];

  @ApiProperty({ type: [GoodsReceiptDto] })
  readonly goodsReceipts!: GoodsReceiptDto[];

  @ApiProperty({ type: [SupplierInvoiceDto] })
  readonly supplierInvoices!: SupplierInvoiceDto[];

  @ApiProperty({ type: [PurchasePaymentDto] })
  readonly payments!: PurchasePaymentDto[];

  @ApiProperty({ type: [PurchaseReturnDto] })
  readonly returns!: PurchaseReturnDto[];

  @ApiProperty({ type: ThreeWayMatchSummaryDto })
  readonly threeWayMatch!: ThreeWayMatchSummaryDto;

  @ApiProperty({ type: PurchaseApprovalPolicyDto })
  readonly approvalPolicy!: PurchaseApprovalPolicyDto;
}

export class PaginatedPurchasesResponseDto {
  @ApiProperty({ type: [PurchaseSummaryDto] })
  readonly data!: PurchaseSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class ListSupplierPaymentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly supplierId?: string;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  readonly paymentMethod?: SupplierPaymentMethodValue;

  @ApiPropertyOptional({ example: "SPAY-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class SupplierPaymentAllocationRequestDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly supplierInvoiceId!: string;

  @ApiProperty({ example: "50000.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "amount must be a positive decimal with up to 2 fractional digits.",
  })
  readonly amount!: string;
}

export class CreateSupplierPaymentDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly supplierId!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiProperty({ example: "100000.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "totalAmount must be a positive decimal with up to 2 fractional digits.",
  })
  readonly totalAmount!: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly paidAt?: string;

  @ApiPropertyOptional({ example: "KBZ-TX-99412", nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  readonly referenceNo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      "When true, automatically allocates oldest-due open supplier invoices first for this supplier.",
  })
  @IsOptional()
  @IsBoolean()
  readonly autoAllocate?: boolean;

  @ApiPropertyOptional({ type: [SupplierPaymentAllocationRequestDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierPaymentAllocationRequestDto)
  readonly allocations?: SupplierPaymentAllocationRequestDto[];
}

export class SupplierPaymentAllocationDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly purchaseId!: string;

  @ApiProperty({ example: "PO-2026-00001" })
  readonly purchaseNumber!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly supplierInvoiceId!: string | null;

  @ApiPropertyOptional({ example: "SINV-2026-00001", nullable: true })
  readonly supplierInvoiceNumber!: string | null;

  @ApiPropertyOptional({ example: "BILL-YEW-8821", nullable: true })
  readonly supplierReferenceNo!: string | null;

  @ApiProperty({ example: "50000.00" })
  readonly amount!: string;
}

export class SupplierPaymentDto {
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

  @ApiProperty({ example: "SPAY-2026-00001" })
  readonly paymentNumber!: string;

  @ApiProperty({ enum: PAYMENT_METHODS })
  readonly paymentMethod!: SupplierPaymentMethodValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly cashierSessionId!: string | null;

  @ApiProperty({ example: "100000.00" })
  readonly totalAmount!: string;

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

  @ApiProperty({ type: [SupplierPaymentAllocationDto] })
  readonly allocations!: SupplierPaymentAllocationDto[];
}

export class PaginatedSupplierPaymentsResponseDto {
  @ApiProperty({ type: [SupplierPaymentDto] })
  readonly data!: SupplierPaymentDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class ListReorderSuggestionsQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly supplierId?: string;

  @ApiPropertyOptional({ example: "WIRE" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly includeCovered?: boolean;
}

export class ReorderSuggestionItemDto {
  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Shop" })
  readonly branchName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly baseUnitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly baseUnitCode!: string;

  @ApiProperty({ example: "40.0000" })
  readonly quantityOnHand!: string;

  @ApiProperty({ example: "10.0000" })
  readonly reservedQuantity!: string;

  @ApiProperty({ example: "30.0000" })
  readonly availableQuantity!: string;

  @ApiProperty({ example: "0.0000" })
  readonly openOnOrderQuantity!: string;

  @ApiProperty({ example: "30.0000" })
  readonly projectedQuantity!: string;

  @ApiProperty({ example: "100.0000" })
  readonly reorderLevel!: string;

  @ApiProperty({ example: "70.0000" })
  readonly shortfallQuantity!: string;

  @ApiProperty({ format: "uuid" })
  readonly suggestedUnitId!: string;

  @ApiProperty({ example: "ROLL" })
  readonly suggestedUnitCode!: string;

  @ApiProperty()
  readonly suggestedUnitAllowsDecimal!: boolean;

  @ApiProperty({ example: "90.000000" })
  readonly suggestedConversionFactor!: string;

  @ApiProperty({ example: "2.0000" })
  readonly suggestedOrderQuantity!: string;

  @ApiProperty({ example: "180.0000000000" })
  readonly suggestedBaseQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  readonly suggestedUnitCost!: string;

  @ApiProperty({ example: "99000.00" })
  readonly estimatedLineTotal!: string;

  @ApiProperty({ enum: REORDER_SUGGESTION_STATUSES })
  readonly status!: ReorderSuggestionStatus;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly supplierId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly supplierCode!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly supplierName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly supplierProductCode!: string | null;

  @ApiProperty()
  readonly isPreferredSupplier!: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly leadTimeDays!: number | null;
}

export class ReorderSupplierGroupDto {
  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Shop" })
  readonly branchName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly supplierCode!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly supplierName!: string;

  @ApiProperty()
  readonly itemCount!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly maxLeadTimeDays!: number | null;

  @ApiProperty({ example: "99000.00" })
  readonly estimatedTotalAmount!: string;

  @ApiProperty({ type: [ReorderSuggestionItemDto] })
  readonly items!: ReorderSuggestionItemDto[];
}

export class ReorderQueueSummaryDto {
  @ApiProperty()
  readonly totalLowStockItems!: number;

  @ApiProperty()
  readonly readyToOrderItems!: number;

  @ApiProperty()
  readonly missingSupplierItems!: number;

  @ApiProperty()
  readonly coveredByOpenPoItems!: number;

  @ApiProperty()
  readonly supplierGroupCount!: number;

  @ApiProperty({ example: "99000.00" })
  readonly estimatedTotalAmount!: string;
}

export class ReorderQueueResponseDto {
  @ApiProperty({ type: ReorderQueueSummaryDto })
  readonly summary!: ReorderQueueSummaryDto;

  @ApiProperty({ type: [ReorderSupplierGroupDto] })
  readonly groups!: ReorderSupplierGroupDto[];

  @ApiProperty({ type: [ReorderSuggestionItemDto] })
  readonly unassignedItems!: ReorderSuggestionItemDto[];

  @ApiProperty({ type: [ReorderSuggestionItemDto] })
  readonly coveredItems!: ReorderSuggestionItemDto[];
}

export class CreateReorderDraftLineDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly productId!: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly unitId?: string;

  @ApiProperty({ example: "2.0000" })
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "orderedQuantity must be a positive decimal with up to 4 fractional digits.",
  })
  readonly orderedQuantity!: string;

  @ApiProperty({ example: "49500.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "unitCost must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly unitCost!: string;
}

export class CreateReorderDraftGroupDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly supplierId!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiProperty({ type: [CreateReorderDraftLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateReorderDraftLineDto)
  readonly items!: CreateReorderDraftLineDto[];
}

export class CreateReorderDraftsDto {
  @ApiProperty({ type: [CreateReorderDraftGroupDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CreateReorderDraftGroupDto)
  readonly drafts!: CreateReorderDraftGroupDto[];
}

export class CreateReorderDraftsResponseDto {
  @ApiProperty()
  readonly createdCount!: number;

  @ApiProperty({ type: [PurchaseDetailDto] })
  readonly createdPurchases!: PurchaseDetailDto[];
}
