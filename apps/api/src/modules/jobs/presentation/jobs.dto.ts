import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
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
  ValidateNested,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";
import {
  BACKGROUND_JOB_STATUSES,
  BACKGROUND_JOB_TYPES,
  type BackgroundJobStatus,
  type BackgroundJobType,
  REPORT_EXPORT_FORMATS,
  REPORT_EXPORT_KINDS,
  type ReportExportFormat,
  type ReportExportKind,
} from "../domain/background-job.entity.js";

export class CreateBackgroundJobPayloadDto {
  @ApiPropertyOptional({
    enum: REPORT_EXPORT_KINDS,
    description: "Required for REPORT_EXPORT jobs.",
    example: "sales-summary",
  })
  @IsOptional()
  @IsIn(REPORT_EXPORT_KINDS)
  readonly reportType?: ReportExportKind;

  @ApiPropertyOptional({
    enum: REPORT_EXPORT_FORMATS,
    default: "JSON",
    description: "Export output format for REPORT_EXPORT jobs.",
  })
  @IsOptional()
  @IsIn(REPORT_EXPORT_FORMATS)
  readonly format?: ReportExportFormat;

  @ApiPropertyOptional({ format: "uuid", description: "Optional branch scope for REPORT_EXPORT." })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Optional category filter for REPORT_EXPORT.",
  })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;

  @ApiPropertyOptional({ example: "2026-11-01", description: "Start date (YYYY-MM-DD)." })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30", description: "End date (YYYY-MM-DD)." })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30", description: "As-of date (YYYY-MM-DD)." })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly asOfDate?: string;

  @ApiPropertyOptional({ default: true, description: "Include historical invoices for ar-aging." })
  @IsOptional()
  @IsBoolean()
  readonly includeHistorical?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  readonly horizonDays?: number;

  @ApiPropertyOptional({ default: false, description: "Low-stock filter for inventory-valuation." })
  @IsOptional()
  @IsBoolean()
  readonly lowStockOnly?: boolean;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  readonly search?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  readonly limit?: number;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Required for IMPORT_COMMIT jobs: previously previewed import batch ID.",
  })
  @IsOptional()
  @IsUUID()
  readonly importBatchId?: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description: "Optional idempotency key forwarded to IMPORT_COMMIT.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(128)
  readonly idempotencyKey?: string;

  @ApiPropertyOptional({
    maxLength: 255,
    description: "Optional operational reason for LOYALTY_EXPIRY_SWEEP.",
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(255)
  readonly reason?: string;
}

export class CreateBackgroundJobDto {
  @ApiProperty({ enum: BACKGROUND_JOB_TYPES, example: "REPORT_EXPORT" })
  @IsIn(BACKGROUND_JOB_TYPES)
  readonly jobType!: BackgroundJobType;

  @ApiPropertyOptional({ type: CreateBackgroundJobPayloadDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateBackgroundJobPayloadDto)
  readonly payload?: CreateBackgroundJobPayloadDto;
}

export class ListBackgroundJobsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BACKGROUND_JOB_STATUSES })
  @IsOptional()
  @IsIn(BACKGROUND_JOB_STATUSES)
  readonly status?: BackgroundJobStatus;

  @ApiPropertyOptional({ enum: BACKGROUND_JOB_TYPES })
  @IsOptional()
  @IsIn(BACKGROUND_JOB_TYPES)
  readonly jobType?: BackgroundJobType;
}

export class BackgroundJobResponseDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ enum: BACKGROUND_JOB_TYPES })
  readonly jobType!: BackgroundJobType;

  @ApiProperty({ enum: BACKGROUND_JOB_STATUSES })
  readonly status!: BackgroundJobStatus;

  @ApiProperty({ type: "object", additionalProperties: true })
  readonly payload!: Readonly<Record<string, unknown>>;

  @ApiPropertyOptional({ type: "object", additionalProperties: true, nullable: true })
  readonly result!: Readonly<Record<string, unknown>> | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly errorCode!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  readonly errorMessage!: string | null;

  @ApiProperty({ format: "uuid" })
  readonly requestedById!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly startedAt!: string | null;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly completedAt!: string | null;
}

export class PaginatedBackgroundJobsResponseDto {
  @ApiProperty({ type: [BackgroundJobResponseDto] })
  readonly data!: readonly BackgroundJobResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}
