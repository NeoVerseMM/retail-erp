import { Body, Controller, Get, Patch } from "@nestjs/common";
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
import { SettingsService } from "../application/settings.service.js";
import type { TenantSettingsSnapshot } from "../domain/setting.repository.js";
import { TenantSettingsResponseDto, UpdateSettingsDto } from "./settings.dto.js";

function toSnapshotDto(snapshot: TenantSettingsSnapshot): TenantSettingsResponseDto {
  return {
    tenantId: snapshot.tenantId,
    defaultCurrency: snapshot.defaultCurrency,
    currencyScale: snapshot.currencyScale,
    timezone: snapshot.timezone,
    settings: snapshot.settings.map((entry) => ({
      id: entry.id,
      key: entry.key,
      value: entry.value,
      updatedById: entry.updatedById,
      updatedAt: entry.updatedAt.toISOString(),
    })),
  };
}

@ApiTags("Tenant Settings")
@ApiBearerAuth()
@RequireAudience("STAFF")
@Controller("settings")
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermissions("settings.read")
  @ApiOperation({ summary: "Get tenant settings and default currency configuration" })
  @ApiOkResponse({ type: TenantSettingsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getSettings(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<TenantSettingsResponseDto> {
    const snapshot = await this.settingsService.getSettings(principal);
    return toSnapshotDto(snapshot);
  }

  @Patch()
  @RequirePermissions("settings.write")
  @ApiOperation({ summary: "Update allowlisted tenant settings" })
  @ApiOkResponse({ type: TenantSettingsResponseDto })
  async updateSettings(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: UpdateSettingsDto,
  ): Promise<TenantSettingsResponseDto> {
    const updated = await this.settingsService.updateSettings(principal, body.settings);
    return toSnapshotDto(updated);
  }
}
