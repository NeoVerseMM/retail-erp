import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PlatformPrismaService } from "../../common/infrastructure/database/platform-prisma.service.js";
import { TenantConnectionManager } from "../../common/infrastructure/database/tenant-connection-manager.service.js";
import { Public } from "../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../common/presentation/dto/common.dto.js";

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
  constructor(
    private readonly platformPrisma: PlatformPrismaService,
    private readonly tenantConnectionManager: TenantConnectionManager,
  ) {}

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
    summary: "Service readiness check verifying Platform and Business PostgreSQL connectivity",
  })
  @ApiOkResponse({ type: HealthStatusResponseDto, description: "Service is ready" })
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: "Service dependencies are not ready",
  })
  async getReadiness(): Promise<HealthStatusResponseDto> {
    const [platformReady, businessReady] = await Promise.all([
      this.platformPrisma.checkReadiness(),
      this.tenantConnectionManager.checkReadiness(),
    ]);

    if (!platformReady || !businessReady) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Platform or business database connectivity check failed.",
      });
    }

    return {
      status: "ok",
      service: "retail-erp-api",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
    };
  }
}
