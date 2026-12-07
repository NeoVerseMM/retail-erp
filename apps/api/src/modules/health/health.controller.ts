import { Controller, Get, Optional, ServiceUnavailableException } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PlatformPrismaService } from "../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../common/infrastructure/database/tenant-connection-manager.service.js";
import { RedisRateLimitStore } from "../../common/infrastructure/security/redis-rate-limit.store.js";
import { Public } from "../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../common/presentation/dto/common.dto.js";

const DEFAULT_READINESS_TIMEOUT_MS = 2_000;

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

@ApiTags("Health")
@Public()
@Controller("health")
export class HealthController {
  private readinessTimeoutMs = DEFAULT_READINESS_TIMEOUT_MS;

  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly tenantConnectionManager: TenantConnectionManager,
    @Optional() private readonly redisRateLimitStore?: RedisRateLimitStore,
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
      const checksPromise = Promise.all([
        this.platformPrisma.checkReadiness(),
        this.tenantConnectionManager.checkReadiness(),
        this.redisRateLimitStore?.isConfigured()
          ? this.redisRateLimitStore.ping(1_500)
          : Promise.resolve(true),
      ]);

      const [platformReady, businessReady, redisReady] = await Promise.race([
        checksPromise,
        timeoutPromise,
      ]);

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
}
