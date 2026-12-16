import { Controller, Get, Optional, Res, ServiceUnavailableException } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { Response } from "express";
import { PlatformPrismaService } from "../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../common/infrastructure/database/tenant-connection-manager.service.js";
import { MetricsRegistryService } from "../../common/infrastructure/observability/metrics-registry.service.js";
import { RedisRateLimitStore } from "../../common/infrastructure/security/redis-rate-limit.store.js";
import { Public } from "../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../common/presentation/dto/common.dto.js";

const DEFAULT_READINESS_TIMEOUT_MS = 2_000;
const REDIS_PING_TIMEOUT_MS = 1_500;

export class HealthStatusResponseDto {
  @ApiProperty({ enum: ["ok"], example: "ok" })
  readonly status!: "ok";

  @ApiProperty({ example: "retail-erp-api" })
  readonly service!: string;

  @ApiProperty({ example: "0.1.0" })
  readonly version!: string;

  @ApiProperty({ format: "date-time" })
  readonly timestamp!: string;
}

export class DependencyCheckItemDto {
  @ApiProperty({ enum: ["up", "down", "not_configured"], example: "up" })
  readonly status!: "up" | "down" | "not_configured";

  @ApiPropertyOptional({ example: 4 })
  readonly latencyMs?: number;
}

export class DependencyHealthChecksDto {
  @ApiProperty({ type: DependencyCheckItemDto })
  readonly platformDb!: DependencyCheckItemDto;

  @ApiProperty({ type: DependencyCheckItemDto })
  readonly businessDb!: DependencyCheckItemDto;

  @ApiProperty({ type: DependencyCheckItemDto })
  readonly redis!: DependencyCheckItemDto;
}

export class DependencyHealthResponseDto {
  @ApiProperty({ enum: ["ok", "degraded", "unhealthy"], example: "ok" })
  readonly status!: "ok" | "degraded" | "unhealthy";

  @ApiProperty({ example: "retail-erp-api" })
  readonly service!: string;

  @ApiProperty({ example: "0.1.0" })
  readonly version!: string;

  @ApiProperty({ format: "date-time" })
  readonly timestamp!: string;

  @ApiProperty({ type: DependencyHealthChecksDto })
  readonly dependencies!: DependencyHealthChecksDto;
}

async function runBoundedProbe(
  fn: () => Promise<boolean>,
  timeoutMs: number,
): Promise<{ readonly up: boolean; readonly latencyMs: number }> {
  const startMs = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
    timer.unref?.();
  });

  try {
    const up = await Promise.race([fn().catch(() => false), timeoutPromise]);
    return { up, latencyMs: Math.max(0, Date.now() - startMs) };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

@ApiTags("Health")
@Public()
@Controller("health")
export class HealthController {
  private readinessTimeoutMs = DEFAULT_READINESS_TIMEOUT_MS;

  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly tenantConnectionManager: TenantConnectionManager,
    @Optional() private readonly redisRateLimitStore?: RedisRateLimitStore,
    @Optional() private readonly metricsRegistry?: MetricsRegistryService,
  ) {}

  setReadinessTimeoutMsForTest(timeoutMs: number): void {
    this.readinessTimeoutMs = timeoutMs;
  }

  @Get()
  @ApiOperation({ summary: "Service liveness check" })
  @ApiOkResponse({ type: HealthStatusResponseDto, description: "Service is healthy" })
  getHealth(): HealthStatusResponseDto {
    return {
      status: "ok",
      service: "retail-erp-api",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
    };
  }

  @Get("live")
  @ApiOperation({ summary: "Explicit process liveness probe (zero downstream I/O)" })
  @ApiOkResponse({ type: HealthStatusResponseDto, description: "API process is alive" })
  getLiveness(): HealthStatusResponseDto {
    return this.getHealth();
  }

  @Get("ready")
  @ApiOperation({
    summary:
      "Service readiness check verifying Platform PostgreSQL, Business PostgreSQL, and optional Redis connectivity within 2s",
  })
  @ApiOkResponse({ type: HealthStatusResponseDto, description: "Service is ready" })
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: "Service dependencies are not ready",
  })
  async getReadiness(): Promise<HealthStatusResponseDto> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        this.recordAvailabilitySafely(false, false, undefined);
        reject(
          new ServiceUnavailableException({
            code: "DATABASE_UNAVAILABLE",
            message: "Readiness probe timed out waiting for downstream dependencies.",
          }),
        );
      }, this.readinessTimeoutMs);
      timer.unref?.();
    });

    try {
      const redisConfigured = Boolean(this.redisRateLimitStore?.isConfigured());
      const checksPromise = Promise.all([
        this.platformPrisma.checkReadiness(),
        this.tenantConnectionManager.checkReadiness(),
        redisConfigured
          ? this.redisRateLimitStore!.ping(Math.min(REDIS_PING_TIMEOUT_MS, this.readinessTimeoutMs))
          : Promise.resolve(true),
      ]);

      const [platformReady, businessReady, redisReady] = await Promise.race([
        checksPromise,
        timeoutPromise,
      ]);

      this.recordAvailabilitySafely(
        platformReady,
        businessReady,
        redisConfigured ? (redisReady ? "up" : "down") : "not_configured",
      );

      if (!platformReady || !businessReady) {
        throw new ServiceUnavailableException({
          code: "DATABASE_UNAVAILABLE",
          message: "Platform or business database connectivity check failed.",
        });
      }

      if (!redisReady) {
        throw new ServiceUnavailableException({
          code: "SERVICE_UNAVAILABLE",
          message: "Redis connectivity check failed.",
        });
      }

      return {
        status: "ok",
        service: "retail-erp-api",
        version: "0.1.0",
        timestamp: new Date().toISOString(),
      };
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  @Get("dependencies")
  @ApiOperation({
    summary:
      "Sanitized dependency health check for Platform DB, bounded Business DB, and optional Redis (exposes zero URLs, hostnames, or credentials)",
  })
  @ApiOkResponse({
    type: DependencyHealthResponseDto,
    description: "All required dependencies are reachable",
  })
  @ApiServiceUnavailableResponse({
    type: DependencyHealthResponseDto,
    description: "One or more dependencies are unhealthy or degraded",
  })
  async getDependencies(
    @Res({ passthrough: true }) res?: Response,
  ): Promise<DependencyHealthResponseDto> {
    const redisConfigured = Boolean(this.redisRateLimitStore?.isConfigured());
    const probeTimeoutMs = this.readinessTimeoutMs;

    const [platformProbe, businessProbe, redisProbe] = await Promise.all([
      runBoundedProbe(() => this.platformPrisma.checkReadiness(), probeTimeoutMs),
      runBoundedProbe(() => this.tenantConnectionManager.checkReadiness(), probeTimeoutMs),
      redisConfigured
        ? runBoundedProbe(
            () => this.redisRateLimitStore!.ping(Math.min(REDIS_PING_TIMEOUT_MS, probeTimeoutMs)),
            probeTimeoutMs,
          )
        : Promise.resolve({ up: true, latencyMs: 0 }),
    ]);

    const redisState: "up" | "down" | "not_configured" = redisConfigured
      ? redisProbe.up
        ? "up"
        : "down"
      : "not_configured";

    this.recordAvailabilitySafely(platformProbe.up, businessProbe.up, redisState);

    const dbHealthy = platformProbe.up && businessProbe.up;
    const status: "ok" | "degraded" | "unhealthy" = !dbHealthy
      ? "unhealthy"
      : redisState === "down"
        ? "degraded"
        : "ok";

    if (status !== "ok" && res && typeof res.status === "function") {
      res.status(503);
    }

    return {
      status,
      service: "retail-erp-api",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      dependencies: {
        platformDb: {
          status: platformProbe.up ? "up" : "down",
          latencyMs: platformProbe.latencyMs,
        },
        businessDb: {
          status: businessProbe.up ? "up" : "down",
          latencyMs: businessProbe.latencyMs,
        },
        redis:
          redisState === "not_configured"
            ? { status: "not_configured" }
            : { status: redisState, latencyMs: redisProbe.latencyMs },
      },
    };
  }

  private recordAvailabilitySafely(
    platformReady: boolean,
    businessReady: boolean,
    redisState?: "up" | "down" | "not_configured",
  ): void {
    try {
      this.metricsRegistry?.recordPlatformDbAvailability(platformReady);
      if (redisState !== undefined) {
        this.metricsRegistry?.recordRedisAvailability(redisState);
      }
      // Record default business DB availability only if tenantConnectionManager didn't already record granular keys
      if (
        !businessReady &&
        this.metricsRegistry &&
        Object.keys(this.metricsRegistry.getSnapshot().dependencies.businessDbByKey).length === 0
      ) {
        this.metricsRegistry.recordBusinessDbAvailability("default", false);
      }
    } catch {
      // Never allow telemetry failure to break health probes.
    }
  }
}
