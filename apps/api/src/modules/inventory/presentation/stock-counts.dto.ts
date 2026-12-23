import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { QUANTITY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import type { PriorityReasonCode } from "../domain/stock-count-calculator.js";
import type {
  StockCountLineStatusValue,
  StockCountStatusValue,
  StockCountTypeValue,
} from "../domain/stock-count.repository.js";

const STOCK_COUNT_TYPES: readonly StockCountTypeValue[] = ["FULL", "CYCLE", "CATEGORY", "SPOT"];
const STOCK_COUNT_STATUSES: readonly StockCountStatusValue[] = [
  "IN_PROGRESS",
  "SUBMITTED",
  "APPROVED",
  "CANCELLED",
];
const STOCK_COUNT_LINE_STATUSES: readonly StockCountLineStatusValue[] = [
  "PENDING",
  "COUNTED",
  "RECOUNT_REQUIRED",
  "SKIPPED",
  "ADJUSTED",
];
const PRIORITY_REASONS: readonly PriorityReasonCode[] = [
  "HIGH_VALUE",
  "FAST_MOVING",
  "FREQUENT_MISMATCH",
  "OVERDUE_COUNT",
];

export class StockCountSuggestionsQueryDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  readonly limit: number = 50;
}

export class CycleCountCandidateDto {
  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty()
  readonly sku!: string;

  @ApiProperty()
  readonly name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly nameSecondary!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly categoryName!: string | null;

  @ApiProperty()
  readonly baseUnitCode!: string;

  @ApiProperty()
  readonly quantityOnHand!: string;

  @ApiProperty()
  readonly averageCost!: string;

  @ApiProperty()
  readonly stockValue!: string;

  @ApiProperty()
  readonly movementCount30d!: number;

  @ApiProperty()
  readonly mismatchCount90d!: number;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly lastCountedAt!: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly daysSinceLastCount!: number | null;

  @ApiProperty()
  readonly priorityScore!: number;

  @ApiProperty({ enum: PRIORITY_REASONS, isArray: true })
  readonly priorityReasons!: readonly PriorityReasonCode[];
}

export class ListStockCountsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ enum: STOCK_COUNT_STATUSES })
  @IsOptional()
  @IsIn(STOCK_COUNT_STATUSES)
  readonly status?: StockCountStatusValue;

  @ApiPropertyOptional({ enum: STOCK_COUNT_TYPES })
  @IsOptional()
  @IsIn(STOCK_COUNT_TYPES)
  readonly countType?: StockCountTypeValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;
}

export class CreateStockCountDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ enum: STOCK_COUNT_TYPES })
  @IsIn(STOCK_COUNT_TYPES)
  readonly countType!: StockCountTypeValue;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  readonly isBlind?: boolean;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;

  @ApiPropertyOptional({ type: [String], format: "uuid" })
  @IsOptional()
  @IsArray()
  @IsUUID("all", { each: true })
  @ArrayMaxSize(500)
  readonly productIds?: string[];

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  readonly cycleLimit?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  readonly title?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;
}

export class ListStockCountLinesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ enum: STOCK_COUNT_LINE_STATUSES })
  @IsOptional()
  @IsIn(STOCK_COUNT_LINE_STATUSES)
  readonly status?: StockCountLineStatusValue;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly onlyWithVariance: boolean = false;
}

export class RecordStockCountLineDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly unitId?: string;

  @ApiProperty({ example: "3.2500", description: "Non-negative counted quantity (max 4 decimals)" })
  @IsString()
  @Matches(QUANTITY_INPUT_PATTERN, {
    message: "enteredQuantity must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly enteredQuantity!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;
}

export class SubmitStockCountDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  readonly skipUncounted?: boolean;
}

export class RequestStockCountRecountDto {
  @ApiProperty({ type: [String], format: "uuid" })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  readonly lineIds!: string[];

  @ApiProperty({ example: "Large variance on wire rolls; recount shelf A2" })
  @IsString()
  @MaxLength(1000)
  readonly reason!: string;
}

export class ApproveStockCountDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({ type: [String], format: "uuid" })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  readonly skipLineIds?: string[];
}

export class CancelStockCountDto {
  @ApiProperty({ example: "Count cancelled before shift end" })
  @IsString()
  @MaxLength(1000)
  readonly reason!: string;
}

export class StockCountSummaryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly branchId!: string;

  @ApiProperty()
  readonly branchCode!: string;

  @ApiProperty()
  readonly branchName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary!: string | null;

  @ApiProperty({ example: "SC-2026-00001" })
  readonly countNumber!: string;

  @ApiProperty({ enum: STOCK_COUNT_TYPES })
  readonly countType!: StockCountTypeValue;

  @ApiProperty({ enum: STOCK_COUNT_STATUSES })
  readonly status!: StockCountStatusValue;

  @ApiProperty()
  readonly isBlind!: boolean;

  @ApiProperty()
  readonly blindMasked!: boolean;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly categoryId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly categoryName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly title!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly createdByName!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly submittedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly submittedByName!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly submittedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly approvedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly approvedByName!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly approvedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly approvalNotes!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly cancelledById!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly cancelledAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly cancelReason!: string | null;

  @ApiProperty()
  readonly totalLines!: number;

  @ApiProperty()
  readonly pendingLines!: number;

  @ApiProperty()
  readonly countedLines!: number;

  @ApiProperty()
  readonly recountLines!: number;

  @ApiProperty()
  readonly skippedLines!: number;

  @ApiProperty()
  readonly adjustedLines!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  readonly varianceLines!: number | null;

  @ApiProperty({
    description:
      "Server-evaluated maker-checker flag: true when current user created or submitted this stock count and tenant policy forbids self-approval.",
  })
  readonly makerCheckerBlocked!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedStockCountsResponseDto {
  @ApiProperty({ type: [StockCountSummaryDto] })
  readonly data!: StockCountSummaryDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class StockCountUnitOptionDto {
  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty()
  readonly unitCode!: string;

  @ApiProperty()
  readonly unitName!: string;

  @ApiProperty()
  readonly allowsDecimal!: boolean;

  @ApiProperty()
  readonly factorToBase!: string;

  @ApiProperty()
  readonly isBaseUnit!: boolean;
}

export class StockCountEntryDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty()
  readonly attemptNumber!: number;

  @ApiProperty({ format: "uuid" })
  readonly unitId!: string;

  @ApiProperty()
  readonly unitCode!: string;

  @ApiProperty()
  readonly enteredQuantity!: string;

  @ApiProperty()
  readonly conversionFactor!: string;

  @ApiProperty()
  readonly countedBaseQuantity!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly systemQuantityAtCount!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly varianceBaseQuantity!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly countedById!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly countedByName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class StockCountLineItemDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly stockCountId!: string;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty()
  readonly sku!: string;

  @ApiProperty()
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly categoryName!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly baseUnitId!: string;

  @ApiProperty()
  readonly baseUnitCode!: string;

  @ApiProperty()
  readonly baseUnitAllowsDecimal!: boolean;

  @ApiProperty({ enum: STOCK_COUNT_LINE_STATUSES })
  readonly status!: StockCountLineStatusValue;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly systemQuantitySnapshot!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly liveQuantityOnHand!: string | null;

  @ApiProperty()
  readonly hasStockChangedSinceCount!: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly unitCostSnapshot!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly countedUnitId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly countedUnitCode!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly enteredQuantity!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly conversionFactor!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly countedBaseQuantity!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly varianceBaseQuantity!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly varianceValue!: string | null;

  @ApiProperty()
  readonly recountCount!: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly recountReason!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly countedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly countedByName!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly countedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly notes!: string | null;

  @ApiProperty({ type: [StockCountUnitOptionDto] })
  readonly availableUnits!: StockCountUnitOptionDto[];

  @ApiProperty({ type: [StockCountEntryDto] })
  readonly entries!: StockCountEntryDto[];
}

export class PaginatedStockCountLinesResponseDto {
  @ApiProperty({ type: [StockCountLineItemDto] })
  readonly data!: StockCountLineItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
