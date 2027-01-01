import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

const DECIMAL_PATTERN = MONEY_INPUT_PATTERN;

export class ListCustomersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "Kyaw" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly includeArchived: boolean = false;

  @ApiPropertyOptional({
    format: "date-time",
    example: "2027-01-01T00:00:00.000Z",
    description:
      "Inclusive ISO-8601 UTC watermark (updatedAt >= updatedSince) for incremental delta sync. Includes archived/inactive tombstones when provided.",
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  readonly updatedSince?: string;
}

export class CreateCustomerDto {
  @ApiPropertyOptional({
    example: "CUST-00001",
    description: "Server auto-generated customer code; any client-supplied value is ignored.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(64)
  readonly code?: string;

  @ApiProperty({ example: "Aung Electrical Contractor" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: "09250000002", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ example: "aung@contractor.local", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional({ example: "Sanchaung Township, Yangon", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly address?: string | null;

  @ApiPropertyOptional({ example: "500000.00", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "creditLimit must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly creditLimit?: string | null;

  @ApiPropertyOptional({ example: 15, default: 0, minimum: 0, maximum: 3650 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  readonly creditDays?: number;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional({
    example: "CUST-00001",
    description: "Immutable customer code (ignored if provided).",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(64)
  readonly code?: string;

  @ApiPropertyOptional({ example: "Aung Electrical Contractor Co." })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 160 })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ example: "09250000002", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly address?: string | null;

  @ApiPropertyOptional({ example: "500000.00", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @Matches(DECIMAL_PATTERN, {
    message: "creditLimit must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly creditLimit?: string | null;

  @ApiPropertyOptional({ example: 30, minimum: 0, maximum: 3650 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  readonly creditDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class ProvisionCustomerPortalDto {
  @ApiProperty({ example: "09250000002" })
  @TrimString()
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  readonly phone!: string;

  @ApiProperty({ example: "246810", minLength: 6, maxLength: 12 })
  @IsString()
  @Matches(/^\d{6,12}$/, { message: "Passcode must be 6 to 12 digits." })
  readonly passcode!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;
}

export class UpdateCustomerPortalDto {
  @ApiPropertyOptional({ example: "09250000002" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  readonly phone?: string;

  @ApiPropertyOptional({ example: "357924", minLength: 6, maxLength: 12 })
  @IsOptional()
  @IsString()
  @Matches(/^\d{6,12}$/, { message: "Passcode must be 6 to 12 digits." })
  readonly passcode?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class CustomerPortalAccountDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "09250000001" })
  readonly phone!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly email!: string | null;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiProperty()
  readonly isLocked!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly lockedUntil!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly lastLoginAt!: string | null;
}

export class CustomerItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "CUST-0001" })
  readonly code!: string;

  @ApiProperty({ example: "U Kyaw Contractor" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly phone!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly email!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly address!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: "500000.0000" })
  readonly creditLimit!: string | null;

  @ApiProperty({ example: 15 })
  readonly creditDays!: number;

  @ApiProperty()
  readonly isWalkIn!: boolean;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ example: "45000.00" })
  readonly outstandingArBalance!: string;

  @ApiProperty({ example: "0.00" })
  readonly availableCreditBalance!: string;

  @ApiPropertyOptional({ type: CustomerPortalAccountDto, nullable: true })
  readonly portalAccount!: CustomerPortalAccountDto | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedCustomersResponseDto {
  @ApiProperty({ type: [CustomerItemDto] })
  readonly data!: CustomerItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class CustomerCreditItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly customerId!: string;

  @ApiProperty({ enum: ["SALES_RETURN", "OVERPAYMENT"] })
  readonly sourceType!: "SALES_RETURN" | "OVERPAYMENT";

  @ApiProperty({ format: "uuid" })
  readonly sourceId!: string;

  @ApiProperty({ example: "15000.00" })
  readonly originalAmount!: string;

  @ApiProperty({ example: "5000.00" })
  readonly remainingAmount!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class CustomerStatementQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;
}

export class CustomerStatementEntryDto {
  @ApiProperty({ format: "date-time" }) readonly date!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly dueDate!: string | null;
  @ApiProperty({
    enum: [
      "INVOICE",
      "HISTORICAL_INVOICE",
      "MIGRATED_PAYMENT",
      "PAYMENT",
      "CREDIT_NOTE_APPLIED",
      "SALES_RETURN_CREDIT",
    ],
  })
  readonly entryType!:
    | "INVOICE"
    | "HISTORICAL_INVOICE"
    | "MIGRATED_PAYMENT"
    | "PAYMENT"
    | "CREDIT_NOTE_APPLIED"
    | "SALES_RETURN_CREDIT";
  @ApiProperty() readonly documentId!: string;
  @ApiProperty() readonly documentNumber!: string;
  @ApiPropertyOptional({ nullable: true }) readonly referenceNo!: string | null;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly description!: string;
  @ApiProperty({ example: "60000.00" }) readonly debit!: string;
  @ApiProperty({ example: "0.00" }) readonly credit!: string;
  @ApiProperty({ example: "60000.00" }) readonly runningBalance!: string;
}

export class CustomerStatementResponseDto {
  @ApiProperty({ format: "uuid" }) readonly customerId!: string;
  @ApiProperty() readonly customerCode!: string;
  @ApiProperty() readonly customerName!: string;
  @ApiPropertyOptional({ nullable: true }) readonly phone!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly creditLimit!: string | null;
  @ApiProperty() readonly creditDays!: number;
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiPropertyOptional({ nullable: true }) readonly fromDate!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly toDate!: string | null;
  @ApiProperty() readonly openingBalance!: string;
  @ApiProperty() readonly totalDebits!: string;
  @ApiProperty() readonly totalCredits!: string;
  @ApiProperty() readonly closingBalance!: string;
  @ApiProperty() readonly currentOutstandingAr!: string;
  @ApiProperty() readonly currentAvailableCredit!: string;
  @ApiProperty({ type: [CustomerStatementEntryDto] })
  readonly entries!: CustomerStatementEntryDto[];
}
