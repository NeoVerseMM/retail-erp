import { Body, Controller, Get, Put } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { CashManagementService } from "../application/cash-management.service.js";
import { CashDenominationDto, ReplaceCashDenominationsDto } from "./cash-management.dto.js";

@ApiTags("Cash Denominations")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("cash/denominations")
export class CashDenominationsController {
  constructor(private readonly service: CashManagementService) {}

  @Get()
  @ApiOperation({ summary: "List configured cash denominations for the shop currency" })
  @ApiOkResponse({ type: [CashDenominationDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  async listDenominations(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<CashDenominationDto[]> {
    const rows = await this.service.listDenominations(principal);
    return rows.map((row) => ({ ...row }));
  }

  @Put()
  @RequirePermissions("cash.settings.manage")
  @ApiOperation({ summary: "Replace active cash denominations for the shop currency" })
  @ApiOkResponse({ type: [CashDenominationDto] })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async replaceDenominations(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: ReplaceCashDenominationsDto,
  ): Promise<CashDenominationDto[]> {
    const rows = await this.service.replaceDenominations(principal, body.items);
    return rows.map((row) => ({ ...row }));
  }
}
