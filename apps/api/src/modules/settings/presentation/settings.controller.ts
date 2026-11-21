import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Req, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { AuthSessionResponseDto } from "../../auth/presentation/auth.dto.js";
import {
  isNativeMobileRequest,
  setWebAuthCookies,
  toAuthSessionResponse,
} from "../../auth/presentation/auth-response.helper.js";
import { SettingsService } from "../application/settings.service.js";
import type { TenantSettingsSnapshot } from "../domain/setting.repository.js";
import {
  ResetDemoWorkspaceDto,
  TenantSettingsResponseDto,
  UpdateSettingsDto,
} from "./settings.dto.js";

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
  constructor(
    private readonly settingsService: SettingsService,
    private readonly configService: ConfigService,
  ) {}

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

  @Post("demo-workspace/reset")
  @HttpCode(HttpStatus.OK)
  @RequirePermissions("settings.write")
  @ApiOperation({
    summary:
      "Immutably retire a DEMO/UAT workspace, seed a fresh workspace with the canonical slug, and rotate session",
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async resetDemoWorkspace(
    @Req() req: RequestWithContext,
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: ResetDemoWorkspaceDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.settingsService.resetDemoWorkspace(principal, body);
    if (isNativeMobileRequest(req)) {
      return toAuthSessionResponse(session, true);
    }
    setWebAuthCookies(this.configService, res, session);
    return toAuthSessionResponse(session, false);
  }
}
