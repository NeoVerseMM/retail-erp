import type { ConfigService } from "@nestjs/config";
import type { Response } from "express";
import {
  buildCsrfCookieOptions,
  buildRefreshCookieOptions,
  getAuthCookieNames,
} from "../../../common/presentation/cookie.config.js";
import type { RequestWithContext } from "../../../common/presentation/http-request.types.js";
import type {
  AuthSessionResult,
  AuthTenantSummary,
  MeResponseResult,
} from "../application/auth.service.js";
import type { StaffMembershipSummary } from "../domain/auth.repository.js";
import type {
  AuthMeResponseDto,
  AuthSessionResponseDto,
  AuthTenantDto,
  StaffMembershipDto,
} from "./auth.dto.js";

export function isNativeMobileRequest(req: RequestWithContext): boolean {
  return req.headers["x-client-platform"] === "mobile" && !req.headers["origin"];
}

export function setWebAuthCookies(
  configService: ConfigService,
  res: Response,
  session: AuthSessionResult,
): void {
  if (!session.refreshToken || !session.csrfToken) {
    return;
  }
  const { refreshCookieName, csrfCookieName, secure } = getAuthCookieNames(configService);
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

export function toAuthTenantDto(tenant: AuthTenantSummary | null): AuthTenantDto | null {
  if (!tenant) {
    return null;
  }
  return {
    id: tenant.id,
    slug: tenant.slug,
    domainCode: tenant.domainCode,
    name: tenant.name,
    nameSecondary: tenant.nameSecondary ?? null,
    status: tenant.status,
    workspaceMode: tenant.workspaceMode,
    organizationGroupSlug: tenant.organizationGroupSlug ?? null,
    defaultCurrency: tenant.defaultCurrency,
    currencyScale: tenant.currencyScale,
    timezone: tenant.timezone,
  };
}

export function toStaffMembershipDto(membership: StaffMembershipSummary): StaffMembershipDto {
  return {
    membershipId: membership.membershipId,
    tenantId: membership.tenantId,
    tenantSlug: membership.tenantSlug,
    tenantDomainCode: membership.tenantDomainCode,
    tenantName: membership.tenantName,
    tenantNameSecondary: membership.tenantNameSecondary ?? null,
    tenantStatus: membership.tenantStatus,
    workspaceMode: membership.workspaceMode,
    organizationGroupSlug: membership.organizationGroupSlug ?? null,
    defaultCurrency: membership.defaultCurrency,
    currencyScale: membership.currencyScale,
    timezone: membership.timezone,
    isOwner: membership.isOwner,
    status: membership.status,
  };
}

export function toAuthSessionResponse(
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
    user: session.user,
    tenant: toAuthTenantDto(session.tenant),
    customer: session.customer,
    ...(session.branchId ? { branchId: session.branchId } : {}),
    ...(session.allowedBranchIds ? { allowedBranchIds: [...session.allowedBranchIds] } : {}),
    ...(session.maxDiscountPercent ? { maxDiscountPercent: session.maxDiscountPercent } : {}),
    ...(session.sessionKind ? { sessionKind: session.sessionKind } : {}),
    ...(session.terminalId !== undefined ? { terminalId: session.terminalId } : {}),
    ...(session.cashDrawerId !== undefined ? { cashDrawerId: session.cashDrawerId } : {}),
    memberships: session.memberships.map(toStaffMembershipDto),
    permissions: [...session.permissions],
    ...(session.preferences !== undefined ? { preferences: session.preferences } : {}),
    ...(session.portalPreferences !== undefined
      ? { portalPreferences: session.portalPreferences }
      : {}),
  };
}

export function toAuthMeResponse(me: MeResponseResult): AuthMeResponseDto {
  return {
    actorType: me.actorType,
    audience: me.audience,
    user: me.user,
    tenant: toAuthTenantDto(me.tenant),
    customer: me.customer,
    ...(me.branchId ? { branchId: me.branchId } : {}),
    ...(me.allowedBranchIds ? { allowedBranchIds: [...me.allowedBranchIds] } : {}),
    ...(me.maxDiscountPercent ? { maxDiscountPercent: me.maxDiscountPercent } : {}),
    ...(me.sessionKind ? { sessionKind: me.sessionKind } : {}),
    ...(me.terminalId !== undefined ? { terminalId: me.terminalId } : {}),
    ...(me.cashDrawerId !== undefined ? { cashDrawerId: me.cashDrawerId } : {}),
    memberships: me.memberships.map(toStaffMembershipDto),
    permissions: [...me.permissions],
    ...(me.preferences !== undefined ? { preferences: me.preferences } : {}),
    ...(me.portalPreferences !== undefined ? { portalPreferences: me.portalPreferences } : {}),
  };
}
