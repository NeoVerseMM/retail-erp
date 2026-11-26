import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import type {
  ExpensePaymentMethodValue,
  ExpenseSortField,
  ExpenseStatusValue,
} from "../domain/expense.repository.js";

export const EXPENSE_PAYMENT_METHODS: readonly ExpensePaymentMethodValue[] = [
  "CASH",
  "MMQR",
  "KPAY",
  "BANK_TRANSFER",
  "OTHER",
];

const EXPENSE_SORT_FIELDS: readonly ExpenseSortField[] = [
  "incurredAt",
  "createdAt",
  "amount",
  "expenseNumber",
];

function parseOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

export class ExpenseCategoryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "Rent & Utilities" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ListExpenseCategoriesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => parseOptionalBoolean(value))
  @IsBoolean()
  readonly includeArchived?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => parseOptionalBoolean(value))
  @IsBoolean()
  readonly isActive?: boolean;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}

export class PaginatedExpenseCategoriesResponseDto {
  @ApiProperty({ type: [ExpenseCategoryDto] })
  readonly data!: ExpenseCategoryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class CreateExpenseCategoryDto {
  @ApiProperty({ maxLength: 120, example: "Packaging & Delivery" })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class UpdateExpenseCategoryDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly archive?: boolean;
}

export class ExpenseDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Electrical Shop" })
  readonly branchName!: string;

  @ApiProperty({ format: "uuid" })
  readonly categoryId!: string;

  @ApiProperty({ example: "Rent & Utilities" })
  readonly categoryName!: string;

  @ApiProperty({ example: "EXP-2026-00001" })
  readonly expenseNumber!: string;

  @ApiProperty({ enum: ["POSTED", "VOIDED"] })
  readonly status!: ExpenseStatusValue;

  @ApiPropertyOptional({ enum: EXPENSE_PAYMENT_METHODS, nullable: true })
  readonly paymentMethod!: ExpensePaymentMethodValue | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly cashierSessionId!: string | null;

  @ApiProperty({ example: "150000.00" })
  readonly amount!: string;

  @ApiProperty({ format: "date-time" })
  readonly incurredAt!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly description!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly attachmentId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly attachmentFilename!: string | null;

  @ApiPropertyOptional({ type: String, format: "date-time", nullable: true })
  readonly voidedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: "uuid", nullable: true })
  readonly voidedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly voidReason!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ListExpensesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EXPENSE_SORT_FIELDS, default: "incurredAt" })
  @IsOptional()
  @IsIn(EXPENSE_SORT_FIELDS)
  readonly sortBy: ExpenseSortField = "incurredAt";

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;

  @ApiPropertyOptional({ enum: ["POSTED", "VOIDED"] })
  @IsOptional()
  @IsIn(["POSTED", "VOIDED"])
  readonly status?: ExpenseStatusValue;

  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}

export class PaginatedExpensesResponseDto {
  @ApiProperty({ type: [ExpenseDto] })
  readonly data!: ExpenseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class CreateExpenseDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly categoryId!: string;

  @ApiProperty({ enum: EXPENSE_PAYMENT_METHODS, example: "CASH" })
  @IsIn(EXPENSE_PAYMENT_METHODS)
  readonly paymentMethod!: ExpensePaymentMethodValue;

  @ApiProperty({ example: "150000.00" })
  @TrimString()
  @IsString()
  @Matches(MONEY_INPUT_PATTERN, {
    message: "amount must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly amount!: string;

  @ApiProperty({ format: "date-time", example: "2026-11-20T10:00:00.000Z" })
  @IsDateString()
  readonly incurredAt!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(500)
  readonly description?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly attachmentId?: string;
}

export class VoidExpenseDto {
  @ApiProperty({ maxLength: 500, example: "Entered against wrong utility bill" })
  @TrimString()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  readonly reason!: string;
}

export class AttachExpenseReceiptDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly attachmentId!: string;
}
