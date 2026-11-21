import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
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
import { UnitsService } from "../application/units.service.js";
import type { UnitRecord } from "../domain/unit.repository.js";
import { CreateUnitDto, UnitItemDto, UpdateUnitDto } from "./units.dto.js";

function toUnitDto(unit: UnitRecord): UnitItemDto {
  return {
    id: unit.id,
    tenantId: unit.tenantId,
    code: unit.code,
    name: unit.name,
    nameSecondary: unit.nameSecondary,
    allowsDecimal: unit.allowsDecimal,
    createdAt: unit.createdAt.toISOString(),
    updatedAt: unit.updatedAt.toISOString(),
  };
}

@ApiTags("Catalog — Units")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("units")
export class UnitsController {
  constructor(private readonly unitsService: UnitsService) {}

  @Get()
  @RequirePermissions("products.read")
  @ApiOperation({ summary: "List measurement units" })
  @ApiOkResponse({ type: [UnitItemDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async listUnits(@CurrentPrincipal() principal: StaffTenantContext): Promise<UnitItemDto[]> {
    const items = await this.unitsService.listUnits(principal);
    return items.map(toUnitDto);
  }

  @Post()
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Create a measurement unit" })
  @ApiCreatedResponse({ type: UnitItemDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async createUnit(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: CreateUnitDto,
  ): Promise<UnitItemDto> {
    const created = await this.unitsService.createUnit(principal, body);
    return toUnitDto(created);
  }

  @Patch(":id")
  @RequirePermissions("products.write")
  @ApiOperation({ summary: "Update a measurement unit" })
  @ApiOkResponse({ type: UnitItemDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  async updateUnit(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateUnitDto,
  ): Promise<UnitItemDto> {
    const updated = await this.unitsService.updateUnit(principal, id, body);
    return toUnitDto(updated);
  }
}
