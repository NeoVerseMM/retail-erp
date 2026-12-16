import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { MONEY_INPUT_PATTERN } from "@retail-erp/shared-utils";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsEmail,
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
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import {
  VALID_DATABASE_NAME_PATTERN,
  VALID_DB_KEY_PATTERN,
} from "../domain/platform.repository.js";

const TENANT_STATUSES = ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] as const;
const TENANT_DATABASE_STATUSES = ["ACTIVE", "PROVISIONING", "READ_ONLY", "SUSPENDED"] as const;
const SUBSCRIPTION_STATUSES = ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] as const;

export class ListPlatformTenantsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TENANT_STATUSES })
  @IsOptional()
  @IsIn(TENANT_STATUSES)
  readonly status?: (typeof TENANT_STATUSES)[number];

  @ApiPropertyOptional({ example: "pilot" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  readonly search?: string;
}

export class CreatePlatformTenantDto {
  @ApiProperty({ example: "yangon-leds" })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  readonly slug!: string;

  @ApiPropertyOptional({ example: "YANGON_LEDS" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, {
    message: "domainCode may only contain letters, digits, underscores, and hyphens.",
  })
  readonly domainCode?: string;

  @ApiProperty({ example: "Yangon LED & Wire Depot" })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly name!: string;

  @ApiPropertyOptional({ example: "MMK", default: "MMK" })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  readonly defaultCurrency: string = "MMK";

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 4,
    example: 0,
    description:
      "Currency decimal scale (0-4). Defaults to 0 for zero-decimal currencies (MMK, JPY, KRW, VND) and 2 otherwise.",
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(4)
  readonly currencyScale?: number;

  @ApiPropertyOptional({ example: "Asia/Yangon", default: "Asia/Yangon" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly timezone: string = "Asia/Yangon";

  @ApiPropertyOptional({ enum: TENANT_STATUSES, default: "ACTIVE" })
  @IsOptional()
  @IsIn(TENANT_STATUSES)
  readonly status: (typeof TENANT_STATUSES)[number] = "ACTIVE";

  @ApiPropertyOptional({ example: "starter", default: "starter" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly planCode: string = "starter";

  @ApiPropertyOptional({ example: "Main Shop", default: "Main Shop" })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly mainBranchName: string = "Main Shop";

  @ApiProperty({ example: "owner@yangon-leds.local" })
  @IsEmail()
  @MaxLength(255)
  readonly ownerEmail!: string;

  @ApiProperty({ example: "Kyaw Zin" })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  readonly ownerFullName!: string;

  @ApiPropertyOptional({ example: "09250000099" })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  readonly ownerPhone?: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  readonly ownerPassword!: string;
}

export class UpdateTenantStatusDto {
  @ApiProperty({ enum: TENANT_STATUSES })
  @IsIn(TENANT_STATUSES)
  readonly status!: (typeof TENANT_STATUSES)[number];

  @ApiPropertyOptional({ example: "Unpaid renewal past grace period" })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly reason?: string;
}

export class ResetTenantOwnerPasswordDto {
  @ApiPropertyOptional({
    format: "uuid",
    description:
      "Specific active owner userId when a tenant has multiple active owners; optional when the tenant has a single active owner.",
  })
  @IsOptional()
  @IsUUID()
  readonly ownerUserId?: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  readonly newPassword!: string;

  @ApiPropertyOptional({ example: "Verified owner phone identity for lockout recovery" })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly reason?: string;
}

export class ResetTenantOwnerPasswordResponseDto {
  @ApiProperty({ example: true })
  readonly success!: boolean;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly ownerUserId!: string;

  @ApiProperty({ example: 1 })
  readonly revokedSessionsCount!: number;
}

export class UpdateTenantDatabaseDto {
  @ApiPropertyOptional({ enum: TENANT_DATABASE_STATUSES, example: "READ_ONLY" })
  @IsOptional()
  @IsIn(TENANT_DATABASE_STATUSES)
  readonly status?: (typeof TENANT_DATABASE_STATUSES)[number];

  @ApiPropertyOptional({
    example: "shop_acme",
    pattern: "^[a-z][a-z0-9_]{1,63}$",
    description:
      "Backend-controlled Business DB alias matching BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>.",
  })
  @IsOptional()
  @IsString()
  @Matches(VALID_DB_KEY_PATTERN, {
    message: "dbKey must match /^[a-z][a-z0-9_]{1,63}$/.",
  })
  readonly dbKey?: string;

  @ApiPropertyOptional({
    example: "duwunstar_shop_acme",
    description: "Logical PostgreSQL Business database name metadata (no connection strings).",
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  @Matches(VALID_DATABASE_NAME_PATTERN, {
    message: "databaseName may only contain letters, digits, underscores, and hyphens.",
  })
  readonly databaseName?: string;

  @ApiPropertyOptional({
    example: "Promoting tenant from shared shard pool_01 to dedicated DB shop_acme",
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly reason?: string;
}

export class PlatformTenantDatabaseDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ example: "pool_01" })
  readonly dbKey!: string;

  @ApiProperty({ example: "duwunstar_pool_01" })
  readonly databaseName!: string;

  @ApiProperty({ enum: TENANT_DATABASE_STATUSES })
  readonly status!: (typeof TENANT_DATABASE_STATUSES)[number];

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;
}

export class CreatePlatformPlanDto {
  @ApiProperty({ example: "growth" })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  readonly code!: string;

  @ApiProperty({ example: "Growth Multi-Branch Plan" })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  readonly name!: string;

  @ApiProperty({ example: "69000.00" })
  @IsString()
  @Matches(MONEY_INPUT_PATTERN)
  readonly monthlyPrice!: string;

  @ApiProperty({ minimum: 1, example: 10 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly maxBranches!: number;

  @ApiProperty({ minimum: 1, example: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly maxUsers!: number;
}

export class AssignTenantSubscriptionDto {
  @ApiProperty({ example: "starter" })
  @IsString()
  @MaxLength(64)
  readonly planCode!: string;

  @ApiProperty({ enum: SUBSCRIPTION_STATUSES })
  @IsIn(SUBSCRIPTION_STATUSES)
  readonly status!: (typeof SUBSCRIPTION_STATUSES)[number];

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  @IsOptional()
  @IsDateString()
  readonly endsAt?: string | null;
}

export class ListPlatformAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly targetTenantId?: string;
}

export class PlatformSubscriptionDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ format: "uuid" })
  readonly tenantId!: string;

  @ApiProperty({ format: "uuid" })
  readonly planId!: string;

  @ApiProperty({ example: "starter" })
  readonly planCode!: string;

  @ApiProperty({ example: "Starter Retail Plan" })
  readonly planName!: string;

  @ApiProperty({ enum: SUBSCRIPTION_STATUSES })
  readonly status!: string;

  @ApiProperty({ format: "date-time" })
  readonly startsAt!: string;

  @ApiPropertyOptional({ format: "date-time", nullable: true })
  readonly endsAt!: string | null;
}

export class PlatformTenantDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "pilot-electronics" })
  readonly slug!: string;

  @ApiProperty({ example: "PILOT" })
  readonly domainCode!: string;

  @ApiProperty({ example: "Pilot Electronics & Electrical Shop" })
  readonly name!: string;

  @ApiProperty({ enum: TENANT_STATUSES })
  readonly status!: string;

  @ApiProperty({ example: "MMK" })
  readonly defaultCurrency!: string;

  @ApiProperty({ example: 0 })
  readonly currencyScale!: number;

  @ApiProperty({ example: "Asia/Yangon" })
  readonly timezone!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;

  @ApiProperty({ format: "date-time" })
  readonly updatedAt!: string;

  @ApiPropertyOptional({ type: PlatformSubscriptionDto, nullable: true })
  readonly activeSubscription!: PlatformSubscriptionDto | null;
}

export class PaginatedPlatformTenantsResponseDto {
  @ApiProperty({ type: [PlatformTenantDto] })
  readonly data!: PlatformTenantDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class PlatformPlanDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiProperty({ example: "starter" })
  readonly code!: string;

  @ApiProperty({ example: "Starter Retail Plan" })
  readonly name!: string;

  @ApiProperty({ example: "29000.00" })
  readonly monthlyPrice!: string;

  @ApiProperty({ example: 3 })
  readonly maxBranches!: number;

  @ApiProperty({ example: 15 })
  readonly maxUsers!: number;

  @ApiProperty()
  readonly isActive!: boolean;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PlatformAuditLogDto {
  @ApiProperty({ format: "uuid" })
  readonly id!: string;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly actorUserId!: string | null;

  @ApiPropertyOptional({ format: "uuid", nullable: true })
  readonly targetTenantId!: string | null;

  @ApiProperty({ example: "PLATFORM_TENANT_CREATED" })
  readonly action!: string;

  @ApiProperty({ type: Object })
  readonly metadata!: Record<string, unknown>;

  @ApiProperty()
  readonly requestId!: string;

  @ApiProperty({ format: "date-time" })
  readonly createdAt!: string;
}

export class PaginatedPlatformAuditLogsResponseDto {
  @ApiProperty({ type: [PlatformAuditLogDto] })
  readonly data!: PlatformAuditLogDto[];

  @ApiProperty({ type: PaginationMetaDto })
  readonly meta!: PaginationMetaDto;
}

export class DbPoolMetricsDto {
  @ApiProperty() readonly totalCount!: number;
  @ApiProperty() readonly idleCount!: number;
  @ApiProperty() readonly waitingCount!: number;
}

export class PoolConnectionMetricsDto {
  @ApiProperty({ example: "platform" }) readonly key!: string;
  @ApiProperty() readonly totalCount!: number;
  @ApiProperty() readonly activeCount!: number;
  @ApiProperty() readonly idleCount!: number;
  @ApiProperty() readonly waitingCount!: number;
  @ApiProperty() readonly max!: number;
  @ApiProperty() readonly utilizationRatio!: number;
}

export class DependencyHealthMetricsDto {
  @ApiProperty({ enum: ["up", "down", "unknown"] })
  readonly platformDb!: "up" | "down" | "unknown";

  @ApiProperty({ type: Object })
  readonly businessDbByKey!: Readonly<Record<string, "up" | "down">>;

  @ApiProperty({ enum: ["up", "down", "not_configured"] })
  readonly redis!: "up" | "down" | "not_configured";
}

export class OperationalJobMetricSummaryDto {
  @ApiProperty() readonly totalStarted!: number;
  @ApiProperty() readonly totalSucceeded!: number;
  @ApiProperty() readonly totalFailed!: number;
  @ApiProperty() readonly consecutiveFailures!: number;
  @ApiProperty({ enum: ["started", "succeeded", "failed", "never_run"] })
  readonly lastStatus!: "started" | "succeeded" | "failed" | "never_run";
  @ApiPropertyOptional({ nullable: true }) readonly lastDbKey!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly lastSuccessTimestampSeconds!: number | null;
  @ApiPropertyOptional({ nullable: true }) readonly lastDurationMs!: number | null;
  @ApiProperty() readonly lastFailureClassification!: string;
}

export class OperationalJobsMetricsDto {
  @ApiProperty({ type: OperationalJobMetricSummaryDto })
  readonly backup!: OperationalJobMetricSummaryDto;
  @ApiProperty({ type: OperationalJobMetricSummaryDto })
  readonly restore!: OperationalJobMetricSummaryDto;
  @ApiProperty({ type: OperationalJobMetricSummaryDto })
  readonly migration!: OperationalJobMetricSummaryDto;
}

export class OperationalAlertDto {
  @ApiProperty() readonly alertId!: string;
  @ApiProperty() readonly ruleCode!: string;
  @ApiProperty({ enum: ["INFO", "WARNING", "HIGH", "CRITICAL"] })
  readonly severity!: "INFO" | "WARNING" | "HIGH" | "CRITICAL";
  @ApiProperty() readonly title!: string;
  @ApiProperty() readonly whatFailed!: string;
  @ApiProperty() readonly environment!: string;
  @ApiProperty() readonly service!: string;
  @ApiProperty() readonly affectedTarget!: string;
  @ApiProperty({ format: "date-time" }) readonly detectedAtUtc!: string;
  @ApiProperty() readonly currentValue!: number | string;
  @ApiProperty() readonly thresholdValue!: number | string;
  @ApiProperty() readonly suggestedFirstResponse!: string;
  @ApiProperty() readonly runbookSection!: string;
}

export class PlatformAlertsResponseDto {
  @ApiProperty({ enum: ["ok", "alerts_active"] })
  readonly status!: "ok" | "alerts_active";
  @ApiProperty() readonly environment!: string;
  @ApiProperty({ format: "date-time" }) readonly evaluatedAtUtc!: string;
  @ApiProperty({ type: [String] }) readonly configuredProviders!: readonly string[];
  @ApiProperty({ type: [OperationalAlertDto] })
  readonly activeAlerts!: readonly OperationalAlertDto[];
}

export class LatencyWindowStatsDto {
  @ApiProperty() readonly count!: number;
  @ApiProperty() readonly p50Ms!: number;
  @ApiProperty() readonly p95Ms!: number;
  @ApiProperty() readonly p99Ms!: number;
  @ApiProperty() readonly maxMs!: number;
  @ApiProperty() readonly avgMs!: number;
}

export class HttpStatusClassCountersDto {
  @ApiProperty() readonly status2xx!: number;
  @ApiProperty() readonly status4xx!: number;
  @ApiProperty() readonly status5xx!: number;
}

export class TenantTelemetrySummaryDto {
  @ApiProperty({ format: "uuid" }) readonly tenantId!: string;
  @ApiProperty() readonly requests!: number;
  @ApiProperty() readonly slowRequests!: number;
  @ApiProperty() readonly slowQueries!: number;
  @ApiProperty() readonly rateLimitRejections!: number;
  @ApiProperty() readonly dbTimeoutsAndConflicts!: number;
  @ApiProperty() readonly serverErrors!: number;
  @ApiProperty() readonly avgDurationMs!: number;
}

export class PlatformMetricsResponseDto {
  @ApiProperty() readonly uptimeSeconds!: number;
  @ApiProperty() readonly memoryRssMb!: number;
  @ApiProperty() readonly totalRequests!: number;
  @ApiProperty() readonly serverErrors!: number;
  @ApiProperty() readonly http5xxRatePercent!: number;
  @ApiProperty() readonly slowRequests!: number;
  @ApiProperty() readonly overallP50Ms!: number;
  @ApiProperty() readonly overallP95Ms!: number;
  @ApiProperty() readonly overallP99Ms!: number;
  @ApiProperty() readonly posCheckoutCount!: number;
  @ApiProperty() readonly posCheckoutP95Ms!: number;
  @ApiProperty() readonly posCheckoutAvgMs!: number;
  @ApiProperty({ type: LatencyWindowStatsDto }) readonly overall!: LatencyWindowStatsDto;
  @ApiProperty({ type: LatencyWindowStatsDto }) readonly posCheckout!: LatencyWindowStatsDto;
  @ApiProperty({ type: LatencyWindowStatsDto }) readonly dbQueryDuration!: LatencyWindowStatsDto;
  @ApiProperty({ type: HttpStatusClassCountersDto })
  readonly statusClasses!: HttpStatusClassCountersDto;
  @ApiProperty() readonly slowQueriesOver100Ms!: number;
  @ApiProperty() readonly dbTimeoutsAndConflicts!: number;
  @ApiProperty() readonly dbConnectionErrors!: number;
  @ApiProperty() readonly dbPoolAcquisitionTimeouts!: number;
  @ApiProperty() readonly dbTransactionFailures!: number;
  @ApiProperty() readonly tenantRoutingFailures!: number;
  @ApiProperty() readonly rateLimitRejections!: number;
  @ApiProperty() readonly redisRateLimitFallbacks!: number;
  @ApiProperty() readonly authFailures!: number;
  @ApiProperty() readonly accountLockouts!: number;
  @ApiProperty() readonly refreshTokenReuses!: number;
  @ApiProperty({ type: DependencyHealthMetricsDto })
  readonly dependencies!: DependencyHealthMetricsDto;
  @ApiProperty({ type: OperationalJobsMetricsDto })
  readonly operationalJobs!: OperationalJobsMetricsDto;
  @ApiProperty({ type: DbPoolMetricsDto }) readonly dbPool!: DbPoolMetricsDto;
  @ApiProperty({ type: [PoolConnectionMetricsDto] }) readonly pools!: PoolConnectionMetricsDto[];
  @ApiPropertyOptional({ type: [TenantTelemetrySummaryDto] })
  readonly topTenants?: readonly TenantTelemetrySummaryDto[];
}
