import { createHash, timingSafeEqual } from "node:crypto";
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { v7 as uuidv7 } from "uuid";
import { Public } from "../../../common/presentation/decorators/auth.decorators.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { PlatformBillingService } from "../application/platform-billing.service.js";
import { LifecycleSweepResponseDto, RunLifecycleSweepDto } from "./platform-billing.dto.js";
import { toLifecycleSweepDto } from "./platform-billing.controller.js";

const MIN_SWEEP_TOKEN_LENGTH = 32;

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Machine-to-machine endpoint for the scheduled subscription expiry sweep (GitHub Actions).
 * It is disabled (404) unless `BILLING_SWEEP_TOKEN` is configured with at least 32 characters,
 * and it only ever runs the lifecycle sweep, so a leaked token cannot read or change anything else.
 */
@ApiTags("Platform Billing & Lifecycle")
@Public()
@Controller("internal/billing")
export class ScheduledBillingSweepController {
  constructor(
    private readonly billingService: PlatformBillingService,
    private readonly configService: ConfigService,
  ) {}

  @Post("lifecycle-sweep")
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({
    summary:
      "Scheduled subscription lifecycle sweep (bearer BILLING_SWEEP_TOKEN; used by GitHub Actions cron)",
  })
  @ApiOkResponse({ type: LifecycleSweepResponseDto })
  async runScheduledSweep(
    @Headers("authorization") authorization: string | undefined,
    @Body() body: RunLifecycleSweepDto,
  ): Promise<LifecycleSweepResponseDto> {
    const expected = this.configService.get<string>("BILLING_SWEEP_TOKEN")?.trim() ?? "";
    if (expected.length < MIN_SWEEP_TOKEN_LENGTH) {
      throw new NotFoundException();
    }

    const presented = /^Bearer\s+(.+)$/i.exec(authorization ?? "")?.[1]?.trim() ?? "";
    if (presented.length === 0 || !timingSafeEqual(sha256(presented), sha256(expected))) {
      throw new UnauthorizedException({
        code: "INVALID_SWEEP_TOKEN",
        message: "Invalid scheduler credentials.",
      });
    }

    const result = await this.billingService.runScheduledLifecycleSweep(
      Boolean(body.dryRun),
      `sweep-${uuidv7()}`,
    );
    return toLifecycleSweepDto(result);
  }
}
