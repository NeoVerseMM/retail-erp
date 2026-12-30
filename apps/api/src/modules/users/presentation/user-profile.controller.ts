import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { Response } from "express";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { getAuthCookieNames } from "../../../common/presentation/cookie.config.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import { type UserSelfPrincipal, UsersService } from "../application/users.service.js";
import type { UserProfileRecord } from "../domain/users.repository.js";
import {
  ChangePasswordDto,
  ChangePasswordResponseDto,
  ConfirmMfaDto,
  DisableMfaDto,
  EnrollMfaDto,
  EnrollMfaResponseDto,
  MfaToggleResponseDto,
  PosPinStatusResponseDto,
  RevokeAllSessionsResponseDto,
  SetMyPosPinDto,
  UpdateUserProfileDto,
  UserMfaStatusResponseDto,
  UserProfileResponseDto,
} from "./users.dto.js";

function isNativeMobileClient(req: RequestWithContext): boolean {
  const headers = req.headers ?? {};
  const platformHeader = headers["x-client-platform"];
  const clientPlatform = (
    Array.isArray(platformHeader) ? (platformHeader[0] ?? "") : (platformHeader ?? "")
  )
    .trim()
    .toLowerCase();
  const hasHeaderValue = (header: string | string[] | undefined): boolean => {
    if (typeof header === "string") return header.trim().length > 0;
    if (Array.isArray(header)) return header.some((v) => v.trim().length > 0);
    return false;
  };
  const hasBrowserHeaders =
    hasHeaderValue(headers.origin) ||
    hasHeaderValue(headers["sec-fetch-site"]) ||
    hasHeaderValue(headers["sec-fetch-mode"]) ||
    hasHeaderValue(headers.referer);
  return clientPlatform === "mobile" && !hasBrowserHeaders;
}

function toUserProfileDto(record: UserProfileRecord): UserProfileResponseDto {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    platformRole: record.platformRole,
    isActive: record.isActive,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

@ApiTags("User Profile")
@ApiBearerAuth()
@RequireAudience("STAFF", "PLATFORM")
@Controller("users/me")
export class UserProfileController {
  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
    private readonly posAccessFacade: PosAccessFacade,
  ) {}

  @Get("profile")
  @ApiOperation({ summary: "Get the authenticated staff or platform user's profile" })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getProfile(
    @CurrentPrincipal() principal: UserSelfPrincipal,
  ): Promise<UserProfileResponseDto> {
    const profile = await this.usersService.getMyProfile(principal.actorId);
    return toUserProfileDto(profile);
  }

  @Patch("profile")
  @ApiOperation({ summary: "Update the authenticated user's full name and phone number" })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async updateProfile(
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Body() body: UpdateUserProfileDto,
  ): Promise<UserProfileResponseDto> {
    const updated = await this.usersService.updateMyProfile(principal, body);
    return toUserProfileDto(updated);
  }

  @Post("change-password")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Change current user's password and revoke all other active refresh token families",
  })
  @ApiOkResponse({ type: ChangePasswordResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async changePassword(
    @Req() req: RequestWithContext,
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Body() body: ChangePasswordDto,
  ): Promise<ChangePasswordResponseDto> {
    const { refreshCookieName } = getAuthCookieNames(this.configService);
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[refreshCookieName] === "string" && cookies[refreshCookieName].trim().length > 0
        ? cookies[refreshCookieName].trim()
        : undefined;
    const bodyToken = body.currentRefreshToken?.trim();
    const currentRefreshToken =
      cookieToken ??
      (principal.actorType === "STAFF" &&
      isNativeMobileClient(req) &&
      bodyToken &&
      bodyToken.length > 0
        ? bodyToken
        : undefined);

    return this.usersService.changeMyPassword(principal, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      currentRefreshToken,
    });
  }

  @Post("revoke-all-sessions")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Revoke all active refresh sessions and immediately invalidate access tokens",
  })
  @ApiOkResponse({ type: RevokeAllSessionsResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  async revokeAllSessions(
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RevokeAllSessionsResponseDto> {
    const result = await this.usersService.revokeAllSessions(principal);
    const { refreshCookieName, csrfCookieName, secure } = getAuthCookieNames(this.configService);
    res.clearCookie(refreshCookieName, { httpOnly: true, secure, sameSite: "lax", path: "/" });
    res.clearCookie(csrfCookieName, { httpOnly: false, secure, sameSite: "lax", path: "/" });
    return result;
  }

  @Get("mfa")
  @ApiOperation({ summary: "Get TOTP two-factor authentication status for current user" })
  @ApiOkResponse({ type: UserMfaStatusResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  async getMfaStatus(
    @CurrentPrincipal() principal: UserSelfPrincipal,
  ): Promise<UserMfaStatusResponseDto> {
    return this.usersService.getMyMfaStatus(principal);
  }

  @Post("mfa/enroll")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Start TOTP MFA enrollment (requires password verification and password session)",
  })
  @ApiOkResponse({ type: EnrollMfaResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async enrollMfa(
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Body() body: EnrollMfaDto,
  ): Promise<EnrollMfaResponseDto> {
    return this.usersService.enrollMyMfa(principal, body.currentPassword);
  }

  @Post("mfa/confirm")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Verify initial 6-digit TOTP code and enable MFA for the authenticated user",
  })
  @ApiOkResponse({ type: MfaToggleResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({ type: ApiErrorResponseDto })
  async confirmMfa(
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Body() body: ConfirmMfaDto,
  ): Promise<MfaToggleResponseDto> {
    return this.usersService.confirmMyMfa(principal, body);
  }

  @Post("mfa/disable")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Disable optional staff TOTP MFA using current password and live TOTP code",
  })
  @ApiOkResponse({ type: MfaToggleResponseDto })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async disableMfa(
    @CurrentPrincipal() principal: UserSelfPrincipal,
    @Body() body: DisableMfaDto,
  ): Promise<MfaToggleResponseDto> {
    return this.usersService.disableMyMfa(principal, body);
  }

  @Put("pos-pin")
  @RequireAudience("STAFF")
  @Throttle({ default: { limit: 10, ttl: 60_000 }, identity: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Set or update the authenticated staff member's POS PIN (password session required)",
  })
  @ApiOkResponse({ type: PosPinStatusResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async setMyPosPin(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Body() body: SetMyPosPinDto,
  ): Promise<PosPinStatusResponseDto> {
    return this.posAccessFacade.setMyPosPin(principal, body);
  }
}
