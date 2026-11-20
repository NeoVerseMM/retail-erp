import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID, MaxLength } from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import type {
  CustomerPaymentMethodValue,
  PaymentStatusValue,
} from "../../payments/domain/payment-allocator.js";
import { CUSTOMER_PAYMENT_METHODS } from "../../payments/presentation/payments.dto.js";

export class ListReceiptsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ example: "RCP-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class ReceiptSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly paymentId!: string;

  @ApiProperty({ example: "PAY-2026-00001" })
  readonly paymentNumber!: string;

  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS })
  readonly paymentMethod!: CustomerPaymentMethodValue;

  @ApiProperty({ enum: ["POSTED", "REVERSED"] })
  readonly paymentStatus!: PaymentStatusValue;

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

  @ApiProperty({ example: "RCP-2026-00001" })
  readonly receiptNumber!: string;

  @ApiProperty({ format: "date-time" })
  readonly issuedAt!: string;

  @ApiProperty({ example: "50000.0000" })
  readonly amount!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly referenceNo!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly issuedById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class ReceiptAllocatedInvoiceDto {
  @ApiProperty({ format: "uuid" })
  readonly invoiceId!: string;

  @ApiPropertyOptional({ example: "INV-2026-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiProperty({ example: "50000.0000" })
  readonly allocatedAmount!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly reversedAt!: string | null;
}

export class ReceiptDetailDto extends ReceiptSummaryDto {
  @ApiProperty({ example: "Pilot Electronics & Electrical Shop" })
  readonly tenantName!: string;

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiPropertyOptional({ nullable: true })
  readonly branchAddress!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly branchPhone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly customerPhone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly footerNote!: string | null;

  @ApiProperty({ type: [ReceiptAllocatedInvoiceDto] })
  readonly allocatedInvoices!: ReceiptAllocatedInvoiceDto[];
}

export class PaginatedReceiptsResponseDto {
  @ApiProperty({ type: [ReceiptSummaryDto] })
  readonly data!: ReceiptSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
