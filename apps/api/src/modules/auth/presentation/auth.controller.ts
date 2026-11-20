import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import type { AuthenticatedPrincipal } from "../../../common/domain/tenant-context.js";
import {
  buildCsrfCookieOptions,
  buildRefreshCookieOptions,
  getAuthCookieNames,
} from "../../../common/presentation/cookie.config.js";
import {
  CurrentPrincipal,
  Public,
  RequireAudience,
  RequireCsrfWhenCookie,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { type AuthSessionResult, AuthService } from "../application/auth.service.js";
import {
  AuthMeResponseDto,
  AuthSessionResponseDto,
  PortalLoginDto,
  RefreshTokenRequestDto,
  StaffLoginDto,
  StaffMembershipDto,
  SwitchTenantDto,
} from "./auth.dto.js";

function isNativeMobileRequest(req: RequestWithContext): boolean {
  return req.headers["x-client-platform"] === "mobile" && !req.headers["origin"];
}

function toSessionResponse(
  session: AuthSessionResult,
  includeRefreshTokenBody: boolean,
): AuthSessionResponseDto {
  return {
    accessToken: session.accessToken,
    ...(includeRefreshTokenBody && session.refreshToken
      ? { refreshToken: session.refreshToken }
      : {}),
    expiresInSeconds: session.expiresInSeconds,
    audience: session.audience,
    actorType: session.actorType,
    requiresTenantSelection: session.requiresTenantSelection,
    user: session.user,
    tenant: session.tenant,
    customer: session.customer,
    ...(session.branchId ? { branchId: session.branchId } : {}),
    ...(session.allowedBranchIds ? { allowedBranchIds: [...session.allowedBranchIds] } : {}),
    ...(session.maxDiscountPercent ? { maxDiscountPercent: session.maxDiscountPercent } : {}),
    memberships: [...session.memberships],
    permissions: [...session.permissions],
  };
}

@ApiTags("Authentication & Sessions")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post("staff/login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: "Staff Admin ERP or Platform Super-Admin login (Email + Password)" })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async staffLogin(
    @Req() req: RequestWithContext,
    @Body() body: StaffLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.staffLogin(body);
    if (isNativeMobileRequest(req) && session.actorType !== "PLATFORM") {
      return toSessionResponse(session, true);
    }
    this.setWebAuthCookies(res, session);
    return toSessionResponse(session, false);
  }

  @ApiBearerAuth()
  @RequireAudience("STAFF", "PRE_TENANT_STAFF")
  @Get("staff/memberships")
  @ApiOperation({ summary: "List active tenant memberships for the authenticated staff user" })
  @ApiOkResponse({ type: [StaffMembershipDto] })
  async listMemberships(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
  ): Promise<StaffMembershipDto[]> {
    const rows = await this.authService.listStaffMemberships(principal.actorId);
    return [...rows];
  }

  @ApiBearerAuth()
  @RequireAudience("STAFF", "PRE_TENANT_STAFF")
  @Post("staff/switch-tenant")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Issue tenant-scoped staff session for a selected shop" })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  async switchTenant(
    @Req() req: RequestWithContext,
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() body: SwitchTenantDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const { refreshCookieName } = getAuthCookieNames(this.configService);
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const existingCookie =
      typeof cookies[refreshCookieName] === "string" ? cookies[refreshCookieName] : undefined;
    if (existingCookie) {
      await this.authService.logoutSession(existingCookie);
    }

    const session = await this.authService.switchStaffTenant({
      userId: principal.actorId,
      tenantId: body.tenantId,
    });
    if (isNativeMobileRequest(req) && session.actorType !== "PLATFORM") {
      return toSessionResponse(session, true);
    }
    this.setWebAuthCookies(res, session);
    return toSessionResponse(session, false);
  }

  @Public()
  @Post("portal/login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: "Mobile Customer Portal login (Phone + Passcode)" })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async portalLogin(@Body() body: PortalLoginDto): Promise<AuthSessionResponseDto> {
    const session = await this.authService.portalLogin(body);
    return toSessionResponse(session, true);
  }

  @Public()
  @RequireCsrfWhenCookie()
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Rotate refresh token using browser HttpOnly cookie or mobile JSON token",
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  async refresh(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RefreshTokenRequestDto,
  ): Promise<AuthSessionResponseDto> {
    const { refreshCookieName } = getAuthCookieNames(this.configService);
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[refreshCookieName] === "string" ? cookies[refreshCookieName] : undefined;

    const rawToken = cookieToken ?? body.refreshToken;
    const session = await this.authService.refreshSession(rawToken);

    if (session.actorType === "CUSTOMER") {
      return toSessionResponse(session, true);
    }

    if (!cookieToken && isNativeMobileRequest(req) && session.actorType !== "PLATFORM") {
      return toSessionResponse(session, true);
    }

    this.setWebAuthCookies(res, session);
    return toSessionResponse(session, false);
  }

  @Public()
  @RequireCsrfWhenCookie()
  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Revoke refresh token family and clear staff cookies" })
  @ApiNoContentResponse({ description: "Logged out cleanly" })
  async logout(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RefreshTokenRequestDto,
  ): Promise<void> {
    const { refreshCookieName, csrfCookieName, secure } = getAuthCookieNames(this.configService);
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const cookieToken =
      typeof cookies[refreshCookieName] === "string" ? cookies[refreshCookieName] : undefined;

    await this.authService.logoutSession(cookieToken ?? body.refreshToken);

    res.clearCookie(refreshCookieName, { httpOnly: true, secure, sameSite: "lax", path: "/" });
    res.clearCookie(csrfCookieName, { httpOnly: false, secure, sameSite: "lax", path: "/" });
  }

  @ApiBearerAuth()
  @RequireAudience("STAFF", "PRE_TENANT_STAFF", "CUSTOMER", "PLATFORM")
  @Get("me")
  @ApiOperation({ summary: "Get live authenticated principal and tenant context" })
  @ApiOkResponse({ type: AuthMeResponseDto })
  async me(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<AuthMeResponseDto> {
    const me = await this.authService.getMe(principal);
    return {
      actorType: me.actorType,
      audience: me.audience,
      user: me.user,
      tenant: me.tenant,
      customer: me.customer,
      ...(me.branchId ? { branchId: me.branchId } : {}),
      ...(me.allowedBranchIds ? { allowedBranchIds: [...me.allowedBranchIds] } : {}),
      ...(me.maxDiscountPercent ? { maxDiscountPercent: me.maxDiscountPercent } : {}),
      memberships: [...me.memberships],
      permissions: [...me.permissions],
    };
  }

  private setWebAuthCookies(res: Response, session: AuthSessionResult): void {
    if (!session.refreshToken || !session.csrfToken) {
      return;
    }
    const { refreshCookieName, csrfCookieName, secure } = getAuthCookieNames(this.configService);
    res.cookie(
      refreshCookieName,
      session.refreshToken,
      buildRefreshCookieOptions(secure, session.refreshCookieMaxAgeMs),
    );
    res.cookie(
      csrfCookieName,
      session.csrfToken,
      buildCsrfCookieOptions(secure, session.refreshCookieMaxAgeMs),
    );
  }
}
