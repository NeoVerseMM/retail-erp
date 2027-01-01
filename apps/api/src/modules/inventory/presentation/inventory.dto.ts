import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { COST_INPUT_PATTERN, SIGNED_QUANTITY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsISO8601,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import type {
  InventoryMovementTypeValue,
  StockAdjustmentReasonValue,
  StockAdjustmentStatusValue,
} from "../domain/inventory.repository.js";

const SIGNED_QUANTITY_PATTERN = SIGNED_QUANTITY_INPUT_PATTERN;
const NON_NEGATIVE_COST_PATTERN = COST_INPUT_PATTERN;

const ADJUSTMENT_STATUSES: readonly StockAdjustmentStatusValue[] = [
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
];

const MOVEMENT_TYPES: readonly InventoryMovementTypeValue[] = [
  "PURCHASE_IN",
  "PURCHASE_RETURN",
  "SALE_OUT",
  "RETURN_IN",
  "ADJUSTMENT",
  "OPENING_BALANCE",
  "TRANSFER_OUT",
  "TRANSFER_IN",
];

const ADJUSTMENT_REASONS: readonly StockAdjustmentReasonValue[] = [
  "DAMAGE",
  "SHRINKAGE",
  "COUNT_CORRECTION",
  "OPENING",
];

export class ListInventoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly productId?: string;

  @ApiPropertyOptional({ example: "WIRE" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  readonly search?: string;

  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  readonly lowStockOnly: boolean = false;

  @ApiPropertyOptional({
    format: "date-time",
    example: "2027-01-01T00:00:00.000Z",
    description:
      "Inclusive ISO-8601 UTC watermark (updatedAt >= updatedSince) for incremental delta sync.",
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  readonly updatedSince?: string;
}

export class ListInventoryMovementsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly productId?: string;

  @ApiPropertyOptional({ enum: MOVEMENT_TYPES })
  @IsOptional()
  @IsIn(MOVEMENT_TYPES)
  readonly movementType?: InventoryMovementTypeValue;
}

export class ListStockAdjustmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly productId?: string;

  @ApiPropertyOptional({ enum: ADJUSTMENT_REASONS })
  @IsOptional()
  @IsIn(ADJUSTMENT_REASONS)
  readonly reasonCode?: StockAdjustmentReasonValue;

  @ApiPropertyOptional({ enum: ADJUSTMENT_STATUSES })
  @IsOptional()
  @IsIn(ADJUSTMENT_STATUSES)
  readonly status?: StockAdjustmentStatusValue;
}

export class CreateStockAdjustmentDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly branchId!: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  readonly productId!: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Optional base or conversion unitId. Defaults to product base unit.",
  })
  @IsOptional()
  @IsUUID()
  readonly unitId?: string;

  @ApiProperty({ enum: ADJUSTMENT_REASONS })
  @IsIn(ADJUSTMENT_REASONS)
  readonly reasonCode!: StockAdjustmentReasonValue;

  @ApiProperty({
    example: "100.0000",
    description: "Positive or negative quantity in the selected unit (max 4 decimals)",
  })
  @IsString()
  @Matches(SIGNED_QUANTITY_PATTERN, {
    message: "quantityDelta must be a signed decimal with up to 4 fractional digits.",
  })
  readonly quantityDelta!: string;

  @ApiPropertyOptional({
    example: "500.0000",
    nullable: true,
    description: "Required for positive adjustments and opening balances.",
  })
  @IsOptional()
  @IsString()
  @Matches(NON_NEGATIVE_COST_PATTERN, {
    message: "unitCost must be a non-negative decimal with up to 4 fractional digits.",
  })
  readonly unitCost?: string | null;

  @ApiPropertyOptional({ example: "Opening shelf stock count", nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  readonly notes?: string | null;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: "Force PENDING_APPROVAL even when caller holds inventory.adjust.approve.",
  })
  @IsOptional()
  @IsBoolean()
  readonly submitForApproval?: boolean;
}

export class RejectStockAdjustmentDto {
  @ApiProperty({ example: "Incorrect count unit; please recount shelf B" })
  @IsString()
  @MaxLength(1000)
  readonly reason!: string;
}

export class InventoryBalanceItemDto {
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

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary?: string | null;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary?: string | null;

  @ApiProperty({ format: "uuid" })
  readonly baseUnitId!: string;

  @ApiProperty({ example: "MTR" })
  readonly baseUnitCode!: string;

  @ApiProperty()
  readonly baseUnitAllowsDecimal!: boolean;

  @ApiProperty({ example: "180.0000" })
  readonly quantityOnHand!: string;

  @ApiProperty({ example: "0.0000" })
  readonly reservedQuantity!: string;

  @ApiProperty({ example: "500.0000" })
  readonly averageCost!: string;

  @ApiProperty({ example: "50.0000" })
  readonly reorderLevel!: string;

  @ApiProperty()
  readonly isLowStock!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class PaginatedInventoryResponseDto {
  @ApiProperty({ type: [InventoryBalanceItemDto] })
  readonly data!: InventoryBalanceItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class InventoryMovementItemDto {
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

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary?: string | null;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary?: string | null;

  @ApiProperty({ enum: MOVEMENT_TYPES })
  readonly movementType!: InventoryMovementTypeValue;

  @ApiProperty({ example: "100.0000" })
  readonly quantityDelta!: string;

  @ApiProperty({ example: "100.0000" })
  readonly balanceAfter!: string;

  @ApiProperty({ example: "500.0000" })
  readonly unitCost!: string;

  @ApiProperty({ example: "STOCK_ADJUSTMENT" })
  readonly referenceType!: string;

  @ApiProperty({ format: "uuid" })
  readonly referenceId!: string;

  @ApiProperty({ format: "uuid" })
  readonly actorId!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PaginatedInventoryMovementsResponseDto {
  @ApiProperty({ type: [InventoryMovementItemDto] })
  readonly data!: InventoryMovementItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class StockAdjustmentItemDto {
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

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly branchNameSecondary?: string | null;

  @ApiProperty({ format: "uuid" })
  readonly productId!: string;

  @ApiProperty({ example: "WIRE-2.5MM" })
  readonly sku!: string;

  @ApiProperty({ example: "THW Electrical Wire 2.5mm" })
  readonly productName!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly productNameSecondary?: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly stockCountId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly stockCountLineId!: string | null;

  @ApiProperty({ example: "ADJ-2026-00001" })
  readonly adjustmentNumber!: string;

  @ApiProperty({ enum: ADJUSTMENT_REASONS })
  readonly reasonCode!: StockAdjustmentReasonValue;

  @ApiProperty({ enum: ADJUSTMENT_STATUSES })
  readonly status!: StockAdjustmentStatusValue;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly unitId!: string | null;

  @ApiPropertyOptional({ example: "YRD", nullable: true })
  readonly unitCode!: string | null;

  @ApiPropertyOptional({ example: "3.2500", nullable: true })
  readonly enteredQuantity!: string | null;

  @ApiPropertyOptional({ example: "0.914400", nullable: true })
  readonly conversionFactor!: string | null;

  @ApiProperty({ example: "100.0000" })
  readonly quantityDelta!: string;

  @ApiPropertyOptional({ example: "500.0000", nullable: true })
  readonly unitCost!: string | null;

  @ApiPropertyOptional({ nullable: true })
  readonly notes!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly approvedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly approvedByName!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly approvedAt!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly rejectedById!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly rejectedByName!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly rejectedAt!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly rejectionReason!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly createdById!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly createdByName!: string | null;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({
    description:
      "Server-evaluated maker-checker flag: true when current user created this pending adjustment and tenant policy forbids self-approval.",
  })
  readonly makerCheckerBlocked!: boolean;
}

export class PaginatedStockAdjustmentsResponseDto {
  @ApiProperty({ type: [StockAdjustmentItemDto] })
  readonly data!: StockAdjustmentItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
