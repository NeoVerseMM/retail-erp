import type { components } from "@retail-erp/api-client";

export type AuthSession = components["schemas"]["AuthSessionResponseDto"];
export type LoginPortalMode = "admin" | "staff";

export interface TenantProfilePatch {
  readonly tenantId: string;
  readonly name: string;
  readonly nameSecondary?: string | null;
  readonly timezone?: string;
}

export interface UserProfilePatch {
  readonly fullName: string;
  readonly phone?: string | null;
}

const ADMIN_MANAGEMENT_PERMISSIONS: readonly string[] = [
  "settings.read",
  "settings.write",
  "users.read",
  "roles.read",
  "reports.read",
  "audit.read",
  "audit_logs.read",
];

export function isPosPinSession(
  session: Pick<AuthSession, "sessionKind"> | null | undefined,
): boolean {
  return session?.sessionKind === "POS_PIN";
}

export function hasAdminManagementAccess(permissions: readonly string[]): boolean {
  return ADMIN_MANAGEMENT_PERMISSIONS.some((code) => permissions.includes(code));
}

export function resolveSafeAdminRedirect(rawRedirect?: string | null): string | null {
  if (!rawRedirect) {
    return null;
  }
  const trimmed = rawRedirect.trim();
  const hasSafeBoundary =
    trimmed === "/admin" || trimmed.startsWith("/admin/") || trimmed.startsWith("/admin?");
  if (!hasSafeBoundary || trimmed.startsWith("//") || /[\\\r\n\t]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function resolvePostLoginDestination(
  session: Pick<AuthSession, "permissions">,
  mode: LoginPortalMode,
  explicitRedirect?: string | null,
): string {
  const safeRedirect = resolveSafeAdminRedirect(explicitRedirect);
  if (safeRedirect) {
    return safeRedirect;
  }
  if (mode === "staff" && session.permissions.includes("sales.create")) {
    return "/admin/pos";
  }
  return "/admin";
}

export function applyTenantProfileToSession(
  session: AuthSession | null,
  profile: TenantProfilePatch,
): AuthSession | null {
  if (!session) {
    return session;
  }

  const nextTenant =
    session.tenant && session.tenant.id === profile.tenantId
      ? {
          ...session.tenant,
          name: profile.name,
          ...(profile.nameSecondary !== undefined ? { nameSecondary: profile.nameSecondary } : {}),
          ...(profile.timezone !== undefined ? { timezone: profile.timezone } : {}),
        }
      : session.tenant;

  const nextMemberships = session.memberships.map((membership) =>
    membership.tenantId === profile.tenantId
      ? {
          ...membership,
          tenantName: profile.name,
          ...(profile.nameSecondary !== undefined
            ? { tenantNameSecondary: profile.nameSecondary }
            : {}),
          ...(profile.timezone !== undefined ? { timezone: profile.timezone } : {}),
        }
      : membership,
  );

  return {
    ...session,
    tenant: nextTenant,
    memberships: nextMemberships,
  };
}

export function applyUserProfileToSession(
  session: AuthSession | null,
  user: UserProfilePatch,
): AuthSession | null {
  if (!session) {
    return session;
  }

  return {
    ...session,
    user: {
      ...session.user,
      fullName: user.fullName,
      ...(user.phone !== undefined ? { phone: user.phone } : {}),
    },
  };
}
