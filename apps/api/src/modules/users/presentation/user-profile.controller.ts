import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Put, Req } from "@nestjs/common";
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
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { getAuthCookieNames } from "../../../common/presentation/cookie.config.js";
import {
  CurrentPrincipal,
  RequireAudience,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { PosAccessFacade } from "../../cash-management/application/pos-access.facade.js";
import { type UserSelfPrincipal, UsersService } from "../application/users.service.js";
import type { UserProfileRecord } from "../domain/users.repository.js";
import {
  ChangePasswordDto,
  ChangePasswordResponseDto,
  PosPinStatusResponseDto,
  SetMyPosPinDto,
  UpdateUserProfileDto,
  UserProfileResponseDto,
} from "./users.dto.js";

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
    const currentRefreshToken =
      typeof cookies[refreshCookieName] === "string" && cookies[refreshCookieName].length > 0
        ? cookies[refreshCookieName]
        : undefined;

    return this.usersService.changeMyPassword(principal, {
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      currentRefreshToken,
    });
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
