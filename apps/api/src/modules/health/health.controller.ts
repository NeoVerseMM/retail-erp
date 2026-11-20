import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PrismaService } from "../../common/infrastructure/database/prisma.service.js";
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
  constructor(private readonly prisma: PrismaService) {}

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
  @ApiOperation({ summary: "Service readiness check verifying PostgreSQL connectivity" })
  @ApiOkResponse({ type: HealthStatusResponseDto, description: "Service is ready" })
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: "Service dependencies are not ready",
  })
  async getReadiness(): Promise<HealthStatusResponseDto> {
    const ready = await this.prisma.checkReadiness();
    if (!ready) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Database connectivity check failed.",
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
