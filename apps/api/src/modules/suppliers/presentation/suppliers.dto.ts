import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { COST_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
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

export class ListSuppliersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "Yangon" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly includeArchived: boolean = false;
}

export class CreateSupplierDto {
  @ApiProperty({ example: "SUP-0001" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Supplier code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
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

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsEmail()
  @MaxLength(255)
  readonly email?: string | null;

  @ApiPropertyOptional({ example: "Mingalar Taungnyunt Township, Yangon", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly address?: string | null;

  @ApiPropertyOptional({ example: 14, default: 0, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly paymentTermsDays?: number;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: "SUP-0001" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "Supplier code may only contain letters, digits, underscores, and hyphens.",
  })
  readonly code?: string;

  @ApiPropertyOptional({ example: "Yangon Electrical Wholesale Co., Ltd." })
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

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly phone?: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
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

  @ApiPropertyOptional({ example: 30, minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly paymentTermsDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class SupplierItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly code!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiPropertyOptional({ example: "+959421000001", nullable: true })
  readonly phone!: string | null;

  @ApiPropertyOptional({ example: "orders@yew.example.com", nullable: true })
  readonly email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly address!: string | null;

  @ApiProperty({ example: 14 })
  readonly paymentTermsDays!: number;

  @ApiProperty({ example: "45000.00" })
  readonly outstandingApBalance!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedSuppliersResponseDto {
  @ApiProperty({ type: [SupplierItemDto] })
  readonly data!: SupplierItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class UpsertSupplierProductDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly productId!: string;

  @ApiPropertyOptional({ example: "YEW-CBL-25", nullable: true, maxLength: 64 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(64)
  readonly supplierProductCode?: string | null;

  @ApiPropertyOptional({ example: "950.0000", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsString()
  @Matches(COST_INPUT_PATTERN, {
    message: "lastPurchasePrice must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly lastPurchasePrice?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isPreferred?: boolean;

  @ApiPropertyOptional({ example: 3, nullable: true, minimum: 0 })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly leadTimeDays?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class UpdateSupplierProductDto {
  @ApiPropertyOptional({ example: "YEW-CBL-25", nullable: true, maxLength: 64 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(64)
  readonly supplierProductCode?: string | null;

  @ApiPropertyOptional({ example: "960.0000", nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined && value !== "")
  @IsString()
  @Matches(COST_INPUT_PATTERN, {
    message: "lastPurchasePrice must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly lastPurchasePrice?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isPreferred?: boolean;

  @ApiPropertyOptional({ example: 5, nullable: true, minimum: 0 })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  readonly leadTimeDays?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class SupplierProductItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly supplierCode!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly supplierName!: string;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary!: string | null;

  @ApiProperty({ example: "MTR" })
  readonly baseUnitCode!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: "YEW-CBL-25" })
  readonly supplierProductCode!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: "950.0000" })
  readonly lastPurchasePrice!: string | null;

  @ApiProperty()
  readonly isPreferred!: boolean;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 3 })
  readonly leadTimeDays!: number | null;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class SupplierStatementQueryDto {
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

export class SupplierStatementEntryDto {
  @ApiProperty({ format: "date-time" }) readonly date!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly dueDate!: string | null;
  @ApiProperty({
    enum: [
      "SUPPLIER_INVOICE",
      "PURCHASE",
      "SUPPLIER_PAYMENT",
      "PURCHASE_PAYMENT",
      "PURCHASE_RETURN",
    ],
  })
  readonly entryType!:
    "SUPPLIER_INVOICE" | "PURCHASE" | "SUPPLIER_PAYMENT" | "PURCHASE_PAYMENT" | "PURCHASE_RETURN";
  @ApiProperty({ format: "uuid" }) readonly documentId!: string;
  @ApiProperty() readonly documentNumber!: string;
  @ApiPropertyOptional({ nullable: true }) readonly referenceNo!: string | null;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly description!: string;
  @ApiProperty({ example: "100000.00" }) readonly debit!: string;
  @ApiProperty({ example: "0.00" }) readonly credit!: string;
  @ApiProperty({ example: "100000.00" }) readonly runningBalance!: string;
}

export class SupplierStatementResponseDto {
  @ApiProperty({ format: "uuid" }) readonly supplierId!: string;
  @ApiProperty() readonly supplierCode!: string;
  @ApiProperty() readonly supplierName!: string;
  @ApiProperty() readonly paymentTermsDays!: number;
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiPropertyOptional({ nullable: true }) readonly fromDate!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly toDate!: string | null;
  @ApiProperty() readonly openingBalance!: string;
  @ApiProperty() readonly totalDebits!: string;
  @ApiProperty() readonly totalCredits!: string;
  @ApiProperty() readonly closingBalance!: string;
  @ApiProperty() readonly currentApBalance!: string;
  @ApiProperty({ type: [SupplierStatementEntryDto] })
  readonly entries!: SupplierStatementEntryDto[];
}
