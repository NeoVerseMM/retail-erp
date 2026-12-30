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
import type { Response } from "express";
import { UnauthorizedDomainError } from "../../../common/domain/domain-error.js";
import type {
  AuthenticatedPrincipal,
  StaffTenantContext,
} from "../../../common/domain/tenant-context.js";
import {
  buildPosDeviceCookieOptions,
  getAuthCookieNames,
} from "../../../common/presentation/cookie.config.js";
import {
  CurrentPrincipal,
  Public,
  RequireAudience,
  RequireCsrfWhenCookie,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import { AuthService } from "../application/auth.service.js";
import {
  AuthMeResponseDto,
  AuthSessionResponseDto,
  PinRosterMemberDto,
  PortalLoginDto,
  RefreshTokenRequestDto,
  StaffLoginDto,
  StaffMembershipDto,
  StaffPinLoginDto,
  StaffPinRosterRequestDto,
  TerminalUnbindResponseDto,
} from "./auth.dto.js";
import {
  setWebAuthCookies,
  toAuthMeResponse,
  toAuthSessionResponse,
  toStaffMembershipDto,
} from "./auth-response.helper.js";

function isNativeMobileClient(req: RequestWithContext): boolean {
  const platformHeader = req.headers["x-client-platform"];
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
    hasHeaderValue(req.headers.origin) ||
    hasHeaderValue(req.headers["sec-fetch-site"]) ||
    hasHeaderValue(req.headers["sec-fetch-mode"]) ||
    hasHeaderValue(req.headers.referer);
  return clientPlatform === "mobile" && !hasBrowserHeaders;
}

function extractPosDeviceToken(
  req: RequestWithContext,
  posDeviceCookieName: string,
  bodyDeviceToken?: string,
): { readonly deviceToken: string; readonly fromBody: boolean } {
  const trimmedBody = bodyDeviceToken?.trim() ?? "";
  if (trimmedBody.length > 0) {
    return { deviceToken: trimmedBody, fromBody: true };
  }
  const cookies = (req.cookies ?? {}) as Record<string, unknown>;
  const cookieToken =
    typeof cookies[posDeviceCookieName] === "string" ? cookies[posDeviceCookieName].trim() : "";
  if (cookieToken.length > 0) {
    return { deviceToken: cookieToken, fromBody: false };
  }
  throw new UnauthorizedDomainError(
    "POS terminal credentials are missing or invalid.",
    "INVALID_TERMINAL_CREDENTIALS",
  );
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
  @ApiOperation({
    summary: "Staff Admin ERP (Domain Code + Email + Password) or Platform Super-Admin login",
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async staffLogin(
    @Req() req: RequestWithContext,
    @Body() body: StaffLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const session = await this.authService.staffLogin(body);
    if (session.actorType === "STAFF" && isNativeMobileClient(req)) {
      return toAuthSessionResponse(session, true);
    }
    setWebAuthCookies(this.configService, res, session);
    return toAuthSessionResponse(session, false);
  }

  @Public()
  @Post("staff/pin-roster")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: "Fetch staff display names eligible for PIN login on a registered POS terminal",
  })
  @ApiOkResponse({ type: [PinRosterMemberDto] })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  async getPinRoster(
    @Req() req: RequestWithContext,
    @Body() body: StaffPinRosterRequestDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PinRosterMemberDto[]> {
    const { posDeviceCookieName, secure } = getAuthCookieNames(this.configService);
    const { deviceToken, fromBody } = extractPosDeviceToken(
      req,
      posDeviceCookieName,
      body.deviceToken,
    );
    const members = await this.authService.getPinRoster({
      domainCode: body.domainCode,
      terminalId: body.terminalId,
      deviceToken,
    });
    if (fromBody && !isNativeMobileClient(req)) {
      res.cookie(posDeviceCookieName, deviceToken, buildPosDeviceCookieOptions(secure));
    }
    return members.map((m) => ({ ...m }));
  }

  @Public()
  @Post("staff/pin-login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({
    summary: "POS counter quick staff switch / PIN login bound to a registered terminal",
  })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async staffPinLogin(
    @Req() req: RequestWithContext,
    @Body() body: StaffPinLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSessionResponseDto> {
    const { posDeviceCookieName } = getAuthCookieNames(this.configService);
    const { deviceToken, fromBody } = extractPosDeviceToken(
      req,
      posDeviceCookieName,
      body.deviceToken,
    );
    const session = await this.authService.staffPinLogin({
      domainCode: body.domainCode,
      terminalId: body.terminalId,
      deviceToken,
      membershipId: body.membershipId,
      pin: body.pin,
    });
    if (session.actorType === "STAFF" && fromBody && isNativeMobileClient(req)) {
      return toAuthSessionResponse(session, true);
    }
    setWebAuthCookies(this.configService, res, session);
    return toAuthSessionResponse(session, false);
  }

  @Public()
  @Post("staff/terminal-unbind")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Clear bound POS terminal HttpOnly device cookie" })
  @ApiOkResponse({ type: TerminalUnbindResponseDto })
  terminalUnbind(@Res({ passthrough: true }) res: Response): TerminalUnbindResponseDto {
    const { posDeviceCookieName, secure } = getAuthCookieNames(this.configService);
    res.clearCookie(posDeviceCookieName, {
      httpOnly: true,
      secure,
      sameSite: "strict",
      path: "/",
    });
    return { success: true };
  }

  @ApiBearerAuth()
  @RequireAudience("STAFF")
  @Get("staff/memberships")
  @ApiOperation({ summary: "Get active tenant membership for the authenticated staff session" })
  @ApiOkResponse({ type: [StaffMembershipDto] })
  async listMemberships(
    @CurrentPrincipal() principal: StaffTenantContext,
  ): Promise<StaffMembershipDto[]> {
    const rows = await this.authService.listStaffMemberships(principal.actorId, principal.tenantId);
    return rows.map(toStaffMembershipDto);
  }

  @Public()
  @Post("portal/login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 }, identity: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: "Mobile Customer Portal login (Tenant Code + Phone + Passcode)" })
  @ApiOkResponse({ type: AuthSessionResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async portalLogin(@Body() body: PortalLoginDto): Promise<AuthSessionResponseDto> {
    const session = await this.authService.portalLogin(body);
    return toAuthSessionResponse(session, true);
  }

  @Public()
  @RequireCsrfWhenCookie()
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: "Rotate refresh token using browser HttpOnly cookie or Customer Portal JSON token",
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

    if (
      session.actorType === "CUSTOMER" ||
      (session.actorType === "STAFF" && !cookieToken && isNativeMobileClient(req))
    ) {
      return toAuthSessionResponse(session, true);
    }

    setWebAuthCookies(this.configService, res, session);
    return toAuthSessionResponse(session, false);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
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
  @RequireAudience("STAFF", "CUSTOMER", "PLATFORM")
  @Get("me")
  @ApiOperation({ summary: "Get live authenticated principal and tenant context" })
  @ApiOkResponse({ type: AuthMeResponseDto })
  async me(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<AuthMeResponseDto> {
    const me = await this.authService.getMe(principal);
    return toAuthMeResponse(me);
  }
}
