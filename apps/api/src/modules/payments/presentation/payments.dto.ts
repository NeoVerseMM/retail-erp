import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Type } from "class-transformer";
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
import type {
  CustomerPaymentMethodValue,
  PaymentStatusValue,
} from "../domain/payment-allocator.js";

const DECIMAL_PATTERN = MONEY_INPUT_PATTERN;

export const CUSTOMER_PAYMENT_METHODS: readonly CustomerPaymentMethodValue[] = [
  "CASH",
  "MMQR",
  "KPAY",
  "BANK_TRANSFER",
  "CARD",
  "CREDIT_NOTE",
  "LOYALTY",
  "OTHER",
];

const PAYMENT_STATUSES: readonly PaymentStatusValue[] = ["POSTED", "REVERSED"];

export class ListPaymentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly customerId?: string;

  @ApiPropertyOptional({ enum: PAYMENT_STATUSES })
  @IsOptional()
  @IsIn(PAYMENT_STATUSES)
  readonly status?: PaymentStatusValue;

  @ApiPropertyOptional({ example: "PAY-2026" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class PaymentAllocationRequestDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly invoiceId!: string;

  @ApiProperty({ example: "50000.00" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "amount must be a positive decimal with up to 2 fractional digits.",
  })
  readonly amount!: string;
}

export class CreatePaymentDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly customerId!: string;

  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS, example: "CASH" })
  @IsIn(CUSTOMER_PAYMENT_METHODS)
  readonly paymentMethod!: CustomerPaymentMethodValue;

  @ApiProperty({ example: "50000.00" })
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "amount must be a positive decimal with up to 2 fractional digits.",
  })
  readonly amount!: string;

  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsDateString()
  readonly paidAt?: string;

  @ApiPropertyOptional({ example: "KBZ-99012", nullable: true })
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
    description: "When true, automatically allocates oldest-due open customer invoices first.",
  })
  @IsOptional()
  @IsBoolean()
  readonly autoAllocate?: boolean;

  @ApiPropertyOptional({ type: [PaymentAllocationRequestDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationRequestDto)
  readonly allocations?: PaymentAllocationRequestDto[];
}

export class AllocatePaymentDto {
  @ApiProperty({ type: [PaymentAllocationRequestDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationRequestDto)
  readonly allocations!: PaymentAllocationRequestDto[];
}

export class ReversePaymentDto {
  @ApiProperty({ example: "Entered duplicate bank transfer receipt." })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export class PaymentAllocationItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly invoiceId!: string;

  @ApiPropertyOptional({ example: "INV-2026-00001", nullable: true })
  readonly invoiceNumber!: string | null;

  @ApiProperty({ example: "50000.00" })
  readonly allocatedAmount!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly reversedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PaymentItemDto {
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

  @ApiProperty({ example: "PAY-2026-00001" })
  readonly paymentNumber!: string;

  @ApiProperty({ enum: CUSTOMER_PAYMENT_METHODS })
  readonly paymentMethod!: CustomerPaymentMethodValue;

  @ApiProperty({ example: "50000.00" })
  readonly amount!: string;

  @ApiProperty({ example: "0.00" })
  readonly unallocatedAmount!: string;

  @ApiProperty({ enum: PAYMENT_STATUSES })
  readonly status!: PaymentStatusValue;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly reversedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly reversedById!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly reversalReason!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly paidAt!: string;

  @ApiPropertyOptional({ nullable: true })
  readonly referenceNo!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly receiptId!: string | null;

  @ApiPropertyOptional({ example: "RCP-2026-00001", nullable: true })
  readonly receiptNumber!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;

  @ApiProperty({ type: [PaymentAllocationItemDto] })
  readonly allocations!: PaymentAllocationItemDto[];
}

export class PaginatedPaymentsResponseDto {
  @ApiProperty({ type: [PaymentItemDto] })
  readonly data!: PaymentItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
