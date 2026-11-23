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
import type { ShopProfileRecord, TenantSettingsSnapshot } from "../domain/setting.repository.js";
import {
  ResetDemoWorkspaceDto,
  ShopProfileResponseDto,
  TenantSettingsResponseDto,
  UpdateSettingsDto,
  UpdateShopProfileDto,
} from "./settings.dto.js";

function toSnapshotDto(snapshot: TenantSettingsSnapshot): TenantSettingsResponseDto {
  return {
    tenantId: snapshot.tenantId,
    defaultCurrency: snapshot.defaultCurrency,
    currencyScale: snapshot.currencyScale,
    quantityScale: snapshot.quantityScale,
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

function toShopProfileDto(profile: ShopProfileRecord): ShopProfileResponseDto {
  return {
    tenantId: profile.tenantId,
    slug: profile.slug,
    name: profile.name,
    nameSecondary: profile.nameSecondary,
    workspaceMode: profile.workspaceMode,
    defaultCurrency: profile.defaultCurrency,
    currencyScale: profile.currencyScale,
    quantityScale: profile.quantityScale,
    timezone: profile.timezone,
    tagline: profile.tagline,
    phone: profile.phone,
    email: profile.email,
    address: profile.address,
    taxId: profile.taxId,
    facebookPage: profile.facebookPage,
    kbzPayPhone: profile.kbzPayPhone,
    kbzPayName: profile.kbzPayName,
    wavePayPhone: profile.wavePayPhone,
    wavePayName: profile.wavePayName,
    receiptHeaderNote: profile.receiptHeaderNote,
    receiptFooterNote: profile.receiptFooterNote,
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

  @Get("shop-profile")
  @ApiOperation({
    summary:
      "Get tenant shop profile, branding, and e-wallet receiver details for POS and receipts",
  })
  @ApiOkResponse({ type: ShopProfileResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getShopProfile(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<ShopProfileResponseDto> {
    const profile = await this.settingsService.getShopProfile(principal);
    return toShopProfileDto(profile);
  }

  @Patch("shop-profile")
  @RequirePermissions("settings.write")
  @ApiOperation({
    summary: "Update tenant shop branding, timezone, e-wallet details, and receipt notes",
  })
  @ApiOkResponse({ type: ShopProfileResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updateShopProfile(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: UpdateShopProfileDto,
  ): Promise<ShopProfileResponseDto> {
    const updated = await this.settingsService.updateShopProfile(principal, body);
    return toShopProfileDto(updated);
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
