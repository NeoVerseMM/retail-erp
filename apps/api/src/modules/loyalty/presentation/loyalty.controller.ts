import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/shared-utils";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { extractRequiredIdempotencyKey } from "../../../common/presentation/idempotency.helper.js";
import { LoyaltyService } from "../application/loyalty.service.js";
import {
  AdjustLoyaltyPointsDto,
  CreateLoyaltyRuleDto,
  CustomerLoyaltySummaryDto,
  LoyaltyAccountQueryDto,
  LoyaltyExpireSweepResponseDto,
  LoyaltyProgramBundleDto,
  LoyaltyProgramDto,
  LoyaltyRuleDto,
  LoyaltyTransactionDto,
  UpdateLoyaltyRuleDto,
  UpsertLoyaltyProgramDto,
} from "./loyalty.dto.js";

@ApiTags("Loyalty")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("loyalty")
export class LoyaltyController {
  constructor(private readonly loyaltyService: LoyaltyService) {}

  @Get("program")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "Get active tenant loyalty program and configured rules" })
  @ApiOkResponse({ type: LoyaltyProgramBundleDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getProgram(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<LoyaltyProgramBundleDto> {
    return this.loyaltyService.getActiveProgram(principal);
  }

  @Put("program")
  @RequirePermissions("loyalty.manage")
  @ApiOperation({ summary: "Create or update tenant active loyalty program (OBD-08)" })
  @ApiOkResponse({ type: LoyaltyProgramDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async upsertProgram(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: UpsertLoyaltyProgramDto,
  ): Promise<LoyaltyProgramDto> {
    return this.loyaltyService.upsertProgram(principal, {
      name: dto.name,
      isActive: dto.isActive,
      pointsCurrencyRatio: dto.pointsCurrencyRatio,
      expiryDays: dto.expiryDays ?? null,
      allowNegativeClawback: dto.allowNegativeClawback,
    });
  }

  @Get("rules")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "List loyalty earning, redemption, and bonus rules" })
  @ApiOkResponse({ type: [LoyaltyRuleDto] })
  async listRules(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<readonly LoyaltyRuleDto[]> {
    return this.loyaltyService.listRules(principal);
  }

  @Post("rules")
  @RequirePermissions("loyalty.manage")
  @ApiOperation({ summary: "Add a loyalty rule to the active program" })
  @ApiCreatedResponse({ type: LoyaltyRuleDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async createRule(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() dto: CreateLoyaltyRuleDto,
  ): Promise<LoyaltyRuleDto> {
    return this.loyaltyService.createRule(principal, dto);
  }

  @Patch("rules/:id")
  @RequirePermissions("loyalty.manage")
  @ApiOperation({ summary: "Update an existing loyalty rule" })
  @ApiOkResponse({ type: LoyaltyRuleDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateRule(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateLoyaltyRuleDto,
  ): Promise<LoyaltyRuleDto> {
    return this.loyaltyService.updateRule(principal, id, dto);
  }

  @Get("accounts/:customerId")
  @RequirePermissions("customers.read")
  @ApiOperation({ summary: "Get customer loyalty balance and immutable transaction ledger" })
  @ApiOkResponse({ type: CustomerLoyaltySummaryDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async getCustomerAccount(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("customerId", ParseUUIDPipe) customerId: string,
    @Query() query: LoyaltyAccountQueryDto,
  ): Promise<CustomerLoyaltySummaryDto> {
    return this.loyaltyService.getCustomerAccount(
      principal,
      customerId,
      query.page ?? 1,
      query.limit ?? 20,
    );
  }

  @Post("adjustments")
  @RequirePermissions("loyalty.manage")
  @ApiHeader({ name: IDEMPOTENCY_KEY_HEADER, required: true })
  @ApiOperation({ summary: "Manually adjust a customer loyalty point balance (idempotent)" })
  @ApiCreatedResponse({ type: LoyaltyTransactionDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async adjustPoints(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: AdjustLoyaltyPointsDto,
  ): Promise<LoyaltyTransactionDto> {
    const idempotencyKey = extractRequiredIdempotencyKey(req);
    const result = await this.loyaltyService.adjustPoints(principal, idempotencyKey, dto);
    if (result.replayed) {
      res.status(result.statusCode);
    }
    return result.data;
  }

  @Post("expire-sweep")
  @RequirePermissions("loyalty.manage")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Expire overdue loyalty point lots across tenant accounts" })
  @ApiOkResponse({ type: LoyaltyExpireSweepResponseDto })
  async expireSweep(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<LoyaltyExpireSweepResponseDto> {
    return this.loyaltyService.runExpirySweep(principal);
  }
}
