import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { CashManagementService } from "../application/cash-management.service.js";
import type { CashDrawerRecord } from "../domain/cash-management.repository.js";
import {
  CashDrawerDto,
  CreateCashDrawerDto,
  ListCashDrawersQueryDto,
  UpdateCashDrawerDto,
} from "./cash-management.dto.js";

function toDrawerDto(row: CashDrawerRecord): CashDrawerDto {
  return {
    id: row.id,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    code: row.code,
    name: row.name,
    defaultOpeningFloat: row.defaultOpeningFloat,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@ApiTags("Cash Drawers")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("cash/drawers")
export class CashDrawersController {
  constructor(private readonly service: CashManagementService) {}

  @Get()
  @ApiOperation({ summary: "List cash drawers for accessible branches" })
  @ApiOkResponse({ type: [CashDrawerDto] })
  async listDrawers(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ListCashDrawersQueryDto,
  ): Promise<CashDrawerDto[]> {
    const rows = await this.service.listDrawers(principal, query);
    return rows.map(toDrawerDto);
  }

  @Post()
  @RequirePermissions("cash.settings.manage")
  @ApiOperation({ summary: "Create a cash drawer for a shop branch" })
  @ApiCreatedResponse({ type: CashDrawerDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async createDrawer(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateCashDrawerDto,
  ): Promise<CashDrawerDto> {
    const created = await this.service.createDrawer(principal, body);
    return toDrawerDto(created);
  }

  @Patch(":id")
  @RequirePermissions("cash.settings.manage")
  @ApiOperation({ summary: "Update a cash drawer name or active state" })
  @ApiOkResponse({ type: CashDrawerDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updateDrawer(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateCashDrawerDto,
  ): Promise<CashDrawerDto> {
    const updated = await this.service.updateDrawer(principal, id, body);
    return toDrawerDto(updated);
  }
}
