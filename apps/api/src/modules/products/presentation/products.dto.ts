import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  CONVERSION_FACTOR_INPUT_PATTERN,
  MONEY_INPUT_PATTERN,
  PERCENT_INPUT_PATTERN,
  QUANTITY_INPUT_PATTERN,
} from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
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
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

const MONEY_PATTERN = MONEY_INPUT_PATTERN;
const QUANTITY_PATTERN = QUANTITY_INPUT_PATTERN;
const CONVERSION_FACTOR_PATTERN = CONVERSION_FACTOR_INPUT_PATTERN;
const TAX_RATE_PATTERN = PERCENT_INPUT_PATTERN;

export class ListProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: "WIRE" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly brandId?: string;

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

export class CreateProductDto {
  @ApiProperty({ example: "WIRE-2.5MM" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  readonly sku!: string;

  @ApiPropertyOptional({ example: "8851234567890", nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(128)
  readonly barcode?: string | null;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly brandId?: string | null;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly baseUnitId!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly attachmentId?: string | null;

  @ApiProperty({ example: "650.00" })
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "defaultSellingPrice must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly defaultSellingPrice!: string;

  @ApiPropertyOptional({ example: "0.00", default: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(TAX_RATE_PATTERN, {
    message: "taxRate must be a non-negative percentage with up to 2 fractional digits.",
  })
  readonly taxRate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isTaxExempt?: boolean;

  @ApiPropertyOptional({ example: "100.0000", default: "0.0000" })
  @IsOptional()
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "reorderLevel must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly reorderLevel?: string;
}

export class UpdateProductDto {
  @ApiPropertyOptional({ example: "WIRE-2.5MM" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  readonly sku?: string;

  @ApiPropertyOptional({ example: "8851234567890", nullable: true })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(128)
  readonly barcode?: string | null;

  @ApiPropertyOptional({ example: "THW Electrical Wire 2.5mm (Red)" })
  @IsOptional()
  @TrimString()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  readonly name?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  readonly nameSecondary?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly brandId?: string | null;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly baseUnitId?: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  readonly attachmentId?: string | null;

  @ApiPropertyOptional({ example: "700.00" })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "defaultSellingPrice must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly defaultSellingPrice?: string;

  @ApiPropertyOptional({ example: "0.00" })
  @IsOptional()
  @IsString()
  @Matches(TAX_RATE_PATTERN, {
    message: "taxRate must be a non-negative percentage with up to 2 fractional digits.",
  })
  readonly taxRate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isTaxExempt?: boolean;

  @ApiPropertyOptional({ example: "100.0000" })
  @IsOptional()
  @IsString()
  @Matches(QUANTITY_PATTERN, {
    message: "reorderLevel must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly reorderLevel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  readonly isActive?: boolean;
}

export class ProductUnitConversionInputDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly unitId!: string;

  @ApiProperty({ example: "0.914400" })
  @IsString()
  @Matches(CONVERSION_FACTOR_PATTERN, {
    message: "factorToBase must be a positive decimal with up to 6 fractional digits.",
  })
  readonly factorToBase!: string;

  @ApiPropertyOptional({ example: "57000.00", nullable: true })
  @IsOptional()
  @IsString()
  @Matches(MONEY_PATTERN, {
    message: "defaultUnitPrice must be a non-negative decimal with up to 2 fractional digits.",
  })
  readonly defaultUnitPrice?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isDefaultSaleUnit?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly isDefaultPurchaseUnit?: boolean;
}

export class ReplaceProductConversionsDto {
  @ApiProperty({ type: [ProductUnitConversionInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductUnitConversionInputDto)
  readonly conversions!: ProductUnitConversionInputDto[];
}

export class ProductConversionItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty({ example: "ROLL" })
  readonly unitCode!: string;

  @ApiProperty({ example: "Roll" })
  readonly unitName!: string;

  @ApiProperty()
  readonly allowsDecimal!: boolean;

  @ApiProperty({ example: "90.0" })
  readonly factorToBase!: string;

  @ApiPropertyOptional({ example: "57000.00", nullable: true })
  readonly defaultUnitPrice!: string | null;

  @ApiProperty()
  readonly isDefaultSaleUnit!: boolean;

  @ApiProperty()
  readonly isDefaultPurchaseUnit!: boolean;
}

export class ProductBranchBalanceDto {
  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty({ example: "MAIN" })
  readonly branchCode!: string;

  @ApiProperty({ example: "Main Shop" })
  readonly branchName!: string;

  @ApiProperty({ example: "180.0" })
  readonly quantityOnHand!: string;

  @ApiProperty({ example: "0.0" })
  readonly reservedQuantity!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class ProductAttachmentDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "thw-wire-2.5mm.png" })
  readonly filename!: string;

  @ApiProperty({ example: "image/png" })
  readonly mimeType!: string;

  @ApiProperty({ example: 102400 })
  readonly byteSize!: number;
}

export class ProductSupplierLinkDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly supplierId!: string;

  @ApiProperty({ example: "SUP-0001" })
  readonly supplierCode!: string;

  @ApiProperty({ example: "Yangon Electrical Wholesale" })
  readonly supplierName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly supplierNameSecondary!: string | null;

  @ApiProperty()
  readonly supplierIsActive!: boolean;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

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

export class ProductSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiPropertyOptional({ example: "8851234567890", nullable: true })
  readonly barcode!: string | null;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly categoryId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly categoryName!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly brandId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly brandName!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly baseUnitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly baseUnitCode!: string;

  @ApiProperty({ example: "Meter" })
  readonly baseUnitName!: string;

  @ApiProperty()
  readonly baseUnitAllowsDecimal!: boolean;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly attachmentId!: string | null;

  @ApiPropertyOptional({ type: ProductAttachmentDto, nullable: true })
  readonly attachment!: ProductAttachmentDto | null;

  @ApiProperty({ example: "650.00" })
  readonly defaultSellingPrice!: string;

  @ApiProperty({ example: "500.0000" })
  readonly averageCost!: string;

  @ApiProperty({ example: "0.00" })
  readonly taxRate!: string;

  @ApiProperty()
  readonly isTaxExempt!: boolean;

  @ApiProperty({ example: "100.0" })
  readonly reorderLevel!: string;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly archivedAt!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;

  @ApiPropertyOptional({ type: [ProductConversionItemDto] })
  readonly unitConversions?: ProductConversionItemDto[];
}

export class ProductDetailDto extends ProductSummaryDto {
  @ApiProperty({ type: [ProductConversionItemDto] })
  declare readonly unitConversions: ProductConversionItemDto[];

  @ApiProperty({ type: [ProductBranchBalanceDto] })
  readonly branchBalances!: ProductBranchBalanceDto[];
}

export class PaginatedProductsResponseDto {
  @ApiProperty({ type: [ProductSummaryDto] })
  readonly data!: ProductSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class LookupProductsQueryDto {
  @ApiProperty({ example: "8851234567890" })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  readonly code!: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  readonly limit?: number;
}

export class ProductLookupItemDto extends ProductSummaryDto {
  @ApiProperty({ type: [ProductConversionItemDto] })
  declare readonly unitConversions: ProductConversionItemDto[];

  @ApiPropertyOptional({ example: "45.0000", nullable: true })
  readonly branchQuantityOnHand!: string | null;
}

export class ProductLookupResponseDto {
  @ApiProperty({ enum: ["EXACT", "SEARCH"] })
  readonly matchType!: "EXACT" | "SEARCH";

  @ApiProperty({ type: [ProductLookupItemDto] })
  readonly matches!: ProductLookupItemDto[];
}
