import {
  Body,
  Controller,
  Get,
  Header,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import { AlertEvaluatorService } from "../../../common/infrastructure/observability/alert-evaluator.service.js";
import { MetricsRegistryService } from "../../../common/infrastructure/observability/metrics-registry.service.js";
import { OperationalJobMonitor } from "../../../common/infrastructure/observability/operational-job-monitor.js";
import { resolveRuntimeEnvironment } from "../../../common/infrastructure/observability/structured-logger.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { PlatformService } from "../application/platform.service.js";
import type { PlatformTenantRecord } from "../domain/platform.repository.js";
import {
  AssignTenantSubscriptionDto,
  CreatePlatformPlanDto,
  CreatePlatformTenantDto,
  ListPlatformAuditLogsQueryDto,
  ListPlatformTenantsQueryDto,
  PaginatedPlatformAuditLogsResponseDto,
  PaginatedPlatformTenantsResponseDto,
  PlatformAlertsResponseDto,
  PlatformMetricsResponseDto,
  PlatformOverviewResponseDto,
  PlatformPlanDto,
  PlatformSubscriptionDto,
  PlatformTenantDatabaseDto,
  PlatformTenantDto,
  PlatformTenantUsageResponseDto,
  ResetTenantOwnerPasswordDto,
  ResetTenantOwnerPasswordResponseDto,
  UpdatePlatformPlanDto,
  UpdateTenantDatabaseDto,
  UpdateTenantStatusDto,
} from "./platform.dto.js";

function toTenantDto(tenant: PlatformTenantRecord): PlatformTenantDto {
  return {
    id: tenant.id,
    slug: tenant.slug,
    domainCode: tenant.domainCode,
    name: tenant.name,
    status: tenant.status,
    defaultCurrency: tenant.defaultCurrency,
    currencyScale: tenant.currencyScale,
    timezone: tenant.timezone,
    createdAt: tenant.createdAt.toISOString(),
    updatedAt: tenant.updatedAt.toISOString(),
    activeSubscription: tenant.activeSubscription
      ? {
          id: tenant.activeSubscription.id,
          tenantId: tenant.activeSubscription.tenantId,
          planId: tenant.activeSubscription.planId,
          planCode: tenant.activeSubscription.planCode,
          planName: tenant.activeSubscription.planName,
          ...(tenant.activeSubscription.monthlyPrice !== undefined
            ? { monthlyPrice: tenant.activeSubscription.monthlyPrice }
            : {}),
          ...(tenant.activeSubscription.annualPrice !== undefined
            ? { annualPrice: tenant.activeSubscription.annualPrice }
            : {}),
          ...(tenant.activeSubscription.maxBranches !== undefined
            ? { maxBranches: tenant.activeSubscription.maxBranches }
            : {}),
          ...(tenant.activeSubscription.maxUsers !== undefined
            ? { maxUsers: tenant.activeSubscription.maxUsers }
            : {}),
          status: tenant.activeSubscription.status,
          billingCycle: tenant.activeSubscription.billingCycle,
          gracePeriodDays: tenant.activeSubscription.gracePeriodDays,
          startsAt: tenant.activeSubscription.startsAt.toISOString(),
          endsAt: tenant.activeSubscription.endsAt?.toISOString() ?? null,
          pastDueSince: tenant.activeSubscription.pastDueSince?.toISOString() ?? null,
          suspendedAt: tenant.activeSubscription.suspendedAt?.toISOString() ?? null,
        }
      : null,
    database: tenant.database ? { ...tenant.database } : null,
    activeUsersCount: tenant.activeUsersCount ?? 0,
    owner: tenant.owner ? { ...tenant.owner } : null,
  };
}

@ApiTags("Platform Control Plane")
@ApiBearerAuth()
@RequireAudience("PLATFORM")
@Controller("platform")
export class PlatformController {
  constructor(
    private readonly platformService: PlatformService,
    private readonly metricsRegistry: MetricsRegistryService,
    private readonly platformPrisma: PlatformPrismaService,
    private readonly tenantConnectionManager: TenantConnectionManager,
    @Optional() private readonly alertEvaluator?: AlertEvaluatorService,
    @Optional() private readonly operationalJobMonitor?: OperationalJobMonitor,
  ) {}

  @Get("overview")
  @ApiOperation({
    summary:
      "Fleet-wide SaaS customer overview, MRR, plan breakdown, DB shard distribution, and recent audit activity (Platform Super-Admin)",
  })
  @ApiOkResponse({ type: PlatformOverviewResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getOverview(): Promise<PlatformOverviewResponseDto> {
    const overview = await this.platformService.getOverview();
    return {
      generatedAt: overview.generatedAt.toISOString(),
      currency: overview.currency,
      estimatedMrr: overview.estimatedMrr,
      collectedRevenueLast30Days: overview.collectedRevenueLast30Days,
      totals: { ...overview.totals },
      configuredDbKeys: overview.configuredDbKeys.map((entry) => ({ ...entry })),
      shards: overview.shards.map((shard) => ({ ...shard })),
      planBreakdown: overview.planBreakdown.map((plan) => ({ ...plan })),
      recentAuditLogs: overview.recentAuditLogs.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  @Get("tenants")
  @ApiOperation({ summary: "List provisioned tenants (Platform Super-Admin)" })
  @ApiOkResponse({ type: PaginatedPlatformTenantsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listTenants(
    @Query() query: ListPlatformTenantsQueryDto,
  ): Promise<PaginatedPlatformTenantsResponseDto> {
    const result = await this.platformService.listTenants({
      status: query.status,
      search: query.search,
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    return {
      data: result.data.map(toTenantDto),
      meta: result.meta,
    };
  }

  @Post("tenants")
  @ApiOperation({ summary: "Atomically provision and bootstrap a new tenant" })
  @ApiCreatedResponse({ type: PlatformTenantDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createTenant(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Body() body: CreatePlatformTenantDto,
  ): Promise<PlatformTenantDto> {
    const created = await this.platformService.createTenant(principal, {
      slug: body.slug,
      ...(body.domainCode !== undefined ? { domainCode: body.domainCode } : {}),
      name: body.name,
      defaultCurrency: body.defaultCurrency,
      ...(body.currencyScale !== undefined ? { currencyScale: body.currencyScale } : {}),
      timezone: body.timezone,
      status: body.status,
      planCode: body.planCode,
      ...(body.billingCycle !== undefined ? { billingCycle: body.billingCycle } : {}),
      ...(body.trialDays !== undefined ? { trialDays: body.trialDays } : {}),
      ...(body.gracePeriodDays !== undefined ? { gracePeriodDays: body.gracePeriodDays } : {}),
      ...(body.dbKey !== undefined ? { dbKey: body.dbKey } : {}),
      mainBranchName: body.mainBranchName,
      ownerEmail: body.ownerEmail,
      ownerFullName: body.ownerFullName,
      ownerPhone: body.ownerPhone,
      ownerPassword: body.ownerPassword,
    });
    return toTenantDto(created);
  }

  @Get("tenants/:id")
  @ApiOperation({ summary: "Get single tenant overview" })
  @ApiOkResponse({ type: PlatformTenantDto })
  async getTenant(@Param("id", ParseUUIDPipe) id: string): Promise<PlatformTenantDto> {
    const tenant = await this.platformService.getTenant(id);
    return toTenantDto(tenant);
  }

  @Get("tenants/:id/usage")
  @ApiOperation({
    summary:
      "Get live aggregated customer shop usage, quota utilization, and 30-day sales activity (Platform Super-Admin)",
  })
  @ApiOkResponse({ type: PlatformTenantUsageResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getTenantUsage(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<PlatformTenantUsageResponseDto> {
    const usage = await this.platformService.getTenantUsage(principal, id);
    return {
      ...usage,
      generatedAt: usage.generatedAt.toISOString(),
      database: usage.database ? { ...usage.database } : null,
      lastActivityAt: usage.lastActivityAt?.toISOString() ?? null,
    };
  }

  @Patch("tenants/:id/status")
  @ApiOperation({ summary: "Update tenant lifecycle status (e.g., ACTIVE, SUSPENDED)" })
  @ApiOkResponse({ type: PlatformTenantDto })
  async updateTenantStatus(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateTenantStatusDto,
  ): Promise<PlatformTenantDto> {
    const updated = await this.platformService.updateTenantStatus(
      principal,
      id,
      body.status,
      body.reason,
    );
    return toTenantDto(updated);
  }

  @Patch("tenants/:id/database")
  @ApiOperation({
    summary:
      "Update tenant Business DB routing alias and/or lifecycle status (Platform Super-Admin)",
  })
  @ApiOkResponse({ type: PlatformTenantDatabaseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ApiErrorResponseDto })
  async updateTenantDatabase(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateTenantDatabaseDto,
  ): Promise<PlatformTenantDatabaseDto> {
    const updated = await this.platformService.updateTenantDatabase(principal, id, {
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.dbKey !== undefined ? { dbKey: body.dbKey } : {}),
      ...(body.databaseName !== undefined ? { databaseName: body.databaseName } : {}),
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
    });
    return {
      id: updated.id,
      tenantId: updated.tenantId,
      dbKey: updated.dbKey,
      databaseName: updated.databaseName,
      status: updated.status,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  @Get("plans")
  @ApiOperation({ summary: "List SaaS subscription plans" })
  @ApiOkResponse({ type: [PlatformPlanDto] })
  async listPlans(): Promise<PlatformPlanDto[]> {
    const plans = await this.platformService.listPlans();
    return plans.map((plan) => ({
      ...plan,
      createdAt: plan.createdAt.toISOString(),
    }));
  }

  @Post("plans")
  @ApiOperation({ summary: "Create SaaS subscription plan" })
  @ApiCreatedResponse({ type: PlatformPlanDto })
  async createPlan(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Body() body: CreatePlatformPlanDto,
  ): Promise<PlatformPlanDto> {
    const plan = await this.platformService.createPlan(principal, body);
    return {
      ...plan,
      createdAt: plan.createdAt.toISOString(),
    };
  }

  @Patch("plans/:id")
  @ApiOperation({ summary: "Update SaaS subscription plan pricing, quotas, or active status" })
  @ApiOkResponse({ type: PlatformPlanDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async updatePlan(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdatePlatformPlanDto,
  ): Promise<PlatformPlanDto> {
    const plan = await this.platformService.updatePlan(principal, id, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.monthlyPrice !== undefined ? { monthlyPrice: body.monthlyPrice } : {}),
      ...(body.annualPrice !== undefined ? { annualPrice: body.annualPrice } : {}),
      ...(body.maxBranches !== undefined ? { maxBranches: body.maxBranches } : {}),
      ...(body.maxUsers !== undefined ? { maxUsers: body.maxUsers } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    });
    return {
      ...plan,
      createdAt: plan.createdAt.toISOString(),
    };
  }

  @Put("tenants/:id/subscription")
  @ApiOperation({ summary: "Assign or update a tenant's subscription plan" })
  @ApiOkResponse({ type: PlatformSubscriptionDto })
  async assignSubscription(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: AssignTenantSubscriptionDto,
  ): Promise<PlatformSubscriptionDto> {
    const sub = await this.platformService.assignSubscription(principal, id, body);
    return {
      ...sub,
      startsAt: sub.startsAt.toISOString(),
      endsAt: sub.endsAt?.toISOString() ?? null,
      pastDueSince: sub.pastDueSince?.toISOString() ?? null,
      suspendedAt: sub.suspendedAt?.toISOString() ?? null,
    };
  }

  @Put("tenants/:id/owner-password")
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Reset a tenant owner's password, clear lockout, and revoke active sessions (Platform Super-Admin recovery)",
  })
  @ApiOkResponse({ type: ResetTenantOwnerPasswordResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async resetTenantOwnerPassword(
    @CurrentPrincipal() principal: PlatformAdminPrincipal,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: ResetTenantOwnerPasswordDto,
  ): Promise<ResetTenantOwnerPasswordResponseDto> {
    return this.platformService.resetTenantOwnerPassword(principal, id, {
      ...(body.ownerUserId !== undefined ? { ownerUserId: body.ownerUserId } : {}),
      newPassword: body.newPassword,
      ...(body.reason !== undefined ? { reason: body.reason } : {}),
    });
  }

  @Get("audit-logs")
  @ApiOperation({ summary: "List immutable platform control-plane audit logs" })
  @ApiOkResponse({ type: PaginatedPlatformAuditLogsResponseDto })
  async listPlatformAuditLogs(
    @Query() query: ListPlatformAuditLogsQueryDto,
  ): Promise<PaginatedPlatformAuditLogsResponseDto> {
    const result = await this.platformService.listPlatformAuditLogs({
      targetTenantId: query.targetTenantId,
      page: query.page,
      limit: query.limit,
      sortOrder: query.sortOrder,
    });
    return {
      data: result.data.map((entry) => ({
        ...entry,
        createdAt: entry.createdAt.toISOString(),
      })),
      meta: result.meta,
    };
  }

  private collectPoolMetrics() {
    const platformPool = this.platformPrisma.getPoolStats();
    const businessPools = this.tenantConnectionManager.getPoolStats();
    const formatPool = (
      key: string,
      stats: {
        readonly totalCount: number;
        readonly idleCount: number;
        readonly waitingCount: number;
        readonly max: number;
      },
    ) => {
      const activeCount = Math.max(0, stats.totalCount - stats.idleCount);
      const utilizationRatio = stats.max > 0 ? Number((activeCount / stats.max).toFixed(4)) : 0;
      return {
        key,
        totalCount: stats.totalCount,
        activeCount,
        idleCount: stats.idleCount,
        waitingCount: stats.waitingCount,
        max: stats.max,
        utilizationRatio,
      };
    };
    const pools = [
      formatPool("platform", platformPool),
      ...businessPools.map((entry) => formatPool(`business:${entry.dbKey}`, entry)),
    ];
    const dbPool = businessPools.reduce(
      (acc, entry) => ({
        totalCount: acc.totalCount + entry.totalCount,
        idleCount: acc.idleCount + entry.idleCount,
        waitingCount: acc.waitingCount + entry.waitingCount,
      }),
      {
        totalCount: platformPool.totalCount,
        idleCount: platformPool.idleCount,
        waitingCount: platformPool.waitingCount,
      },
    );
    return { dbPool, pools };
  }

  @Get("metrics")
  @ApiOperation({ summary: "Runtime latency, error, and DB pool metrics (Platform Super-Admin)" })
  @ApiOkResponse({ type: PlatformMetricsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  getMetrics(): PlatformMetricsResponseDto {
    const latency = this.metricsRegistry.getSnapshot();
    const { dbPool, pools } = this.collectPoolMetrics();
    return {
      ...latency,
      dbPool,
      pools,
    };
  }

  @Get("metrics/prometheus")
  @Header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
  @ApiProduces("text/plain")
  @ApiOperation({
    summary: "Prometheus text exposition metrics endpoint (Platform Super-Admin)",
  })
  @ApiOkResponse({
    description: "Prometheus text format 0.0.4 metrics payload",
    schema: { type: "string" },
  })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  getPrometheusMetrics(): string {
    const { pools } = this.collectPoolMetrics();
    return this.metricsRegistry.formatPrometheus(pools);
  }

  @Get("observability/alerts")
  @ApiOperation({
    summary:
      "Read-only evaluation of active operational alerts against configured thresholds (Platform Super-Admin)",
  })
  @ApiOkResponse({ type: PlatformAlertsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  getOperationalAlerts(): PlatformAlertsResponseDto {
    const environment = resolveRuntimeEnvironment();
    const now = new Date();
    const snapshot = this.metricsRegistry.getSnapshot();
    const { pools } = this.collectPoolMetrics();
    const activeAlerts = this.alertEvaluator
      ? this.alertEvaluator.evaluate({
          environment,
          metrics: snapshot,
          pools,
          jobs: this.operationalJobMonitor?.getSnapshot(),
          now,
        })
      : [];

    return {
      status: activeAlerts.length > 0 ? "alerts_active" : "ok",
      environment,
      evaluatedAtUtc: now.toISOString(),
      configuredProviders: this.alertEvaluator?.getConfiguredProviderNames() ?? [],
      activeAlerts,
    };
  }
}
