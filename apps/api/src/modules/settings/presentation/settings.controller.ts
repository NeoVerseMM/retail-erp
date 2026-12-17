import { Body, Controller, Get, Patch } from "@nestjs/common";
import {
  ApiBadRequestResponse,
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
import { DEFAULT_PAYMENT_METHODS_CONFIG } from "../domain/payment-methods-config.js";
import type { ShopProfileRecord, TenantSettingsSnapshot } from "../domain/setting.repository.js";
import {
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
    logoUrl: profile.logoUrl,
    paymentMethods: (profile.paymentMethods ?? DEFAULT_PAYMENT_METHODS_CONFIG).map((item) => ({
      method: item.method,
      enabled: item.enabled,
      label: item.label,
    })),
    subscriptionNotice: profile.subscriptionNotice
      ? {
          status: profile.subscriptionNotice.status,
          planName: profile.subscriptionNotice.planName,
          billingCycle: profile.subscriptionNotice.billingCycle,
          endsAt: profile.subscriptionNotice.endsAt?.toISOString() ?? null,
          daysUntilExpiry: profile.subscriptionNotice.daysUntilExpiry,
          graceDaysRemaining: profile.subscriptionNotice.graceDaysRemaining,
          warningLevel: profile.subscriptionNotice.warningLevel,
          openInvoicesCount: profile.subscriptionNotice.openInvoicesCount,
        }
      : null,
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
}
