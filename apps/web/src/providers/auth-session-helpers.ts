import type { components } from "@retail-erp/api-client";

export type AuthSession = components["schemas"]["AuthSessionResponseDto"];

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

export type SessionIdentitySnapshot = Pick<AuthSession, "actorType" | "sessionKind"> & {
  readonly user: Pick<AuthSession["user"], "id">;
  readonly tenant?: Pick<NonNullable<AuthSession["tenant"]>, "id"> | null;
};

export const AUTH_SYNC_CHANNEL_NAME = "retail-erp:auth-sync" as const;
export const SESSION_EXPIRED_STORAGE_KEY = "retail-erp:session-expired" as const;

export function markSessionExpiredNotice(): void {
  if (typeof window === "undefined" || typeof window.sessionStorage === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(SESSION_EXPIRED_STORAGE_KEY, "1");
  } catch {
    // Ignore restricted sessionStorage environments.
  }
}

export function clearSessionExpiredNotice(): void {
  if (typeof window === "undefined" || typeof window.sessionStorage === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(SESSION_EXPIRED_STORAGE_KEY);
  } catch {
    // Ignore restricted sessionStorage environments.
  }
}

export function consumeSessionExpiredNotice(): boolean {
  if (typeof window === "undefined" || typeof window.sessionStorage === "undefined") {
    return false;
  }
  try {
    const value = window.sessionStorage.getItem(SESSION_EXPIRED_STORAGE_KEY);
    if (value === "1") {
      window.sessionStorage.removeItem(SESSION_EXPIRED_STORAGE_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export type AuthSyncBroadcastMessage =
  | { readonly type: "LOGOUT" }
  | {
      readonly type: "SESSION_ROTATED";
      readonly tenantId: string | null;
      readonly userId: string;
      readonly sessionKind: AuthSession["sessionKind"] | null;
    };

/**
 * Returns `true` when an existing session transitions across any security/identity
 * boundary (`tenant.id`, `user.id`, `actorType`, `sessionKind`, or session loss).
 * Returns `false` when `prevSession` is null/undefined (initial bootstrap).
 */
export function hasSessionIdentityChanged(
  prevSession: SessionIdentitySnapshot | null | undefined,
  nextSession: SessionIdentitySnapshot | null | undefined,
): boolean {
  if (!prevSession) {
    return false;
  }
  if (!nextSession) {
    return true;
  }
  return (
    (prevSession.tenant?.id ?? null) !== (nextSession.tenant?.id ?? null) ||
    prevSession.user.id !== nextSession.user.id ||
    prevSession.actorType !== nextSession.actorType ||
    prevSession.sessionKind !== nextSession.sessionKind
  );
}

export function isAuthSyncBroadcastMessage(
  candidate: unknown,
): candidate is AuthSyncBroadcastMessage {
  if (typeof candidate !== "object" || candidate === null) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  if (obj["type"] === "LOGOUT") {
    return true;
  }
  if (obj["type"] === "SESSION_ROTATED") {
    const tenantId = obj["tenantId"];
    const userId = obj["userId"];
    const sessionKind = obj["sessionKind"];
    const validTenantId = tenantId === null || typeof tenantId === "string";
    const validUserId = typeof userId === "string" && userId.length > 0;
    const validSessionKind =
      sessionKind === null || sessionKind === "PASSWORD" || sessionKind === "POS_PIN";
    return validTenantId && validUserId && validSessionKind;
  }
  return false;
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

const SAFE_REDIRECT_ORIGIN = "http://localhost";
const ENCODED_DOT_SEGMENT_RE = /(?:^|\/)(?:\.\.|%2e%2e)(?:\/|$)/i;
const UNSAFE_URL_CONTROL_RE = /[\u0000-\u001f\u007f\\]/;

export function resolveSafePlatformRedirect(rawRedirect?: string | null): string | null {
  if (!rawRedirect) {
    return null;
  }
  const trimmed = rawRedirect.trim();
  if (
    !trimmed.startsWith("/platform") ||
    trimmed.startsWith("//") ||
    UNSAFE_URL_CONTROL_RE.test(trimmed)
  ) {
    return null;
  }
  try {
    const parsed = new URL(trimmed, SAFE_REDIRECT_ORIGIN);
    if (parsed.origin !== SAFE_REDIRECT_ORIGIN) {
      return null;
    }
    if (parsed.pathname !== "/platform" && !parsed.pathname.startsWith("/platform/")) {
      return null;
    }
    if (ENCODED_DOT_SEGMENT_RE.test(parsed.pathname)) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function resolveSafeAdminRedirect(rawRedirect?: string | null): string | null {
  if (!rawRedirect) {
    return null;
  }
  const trimmed = rawRedirect.trim();
  if (
    !trimmed.startsWith("/admin") ||
    trimmed.startsWith("//") ||
    UNSAFE_URL_CONTROL_RE.test(trimmed)
  ) {
    return null;
  }
  const rawPathPart = trimmed.split(/[?#]/, 1)[0] ?? "";
  if (ENCODED_DOT_SEGMENT_RE.test(rawPathPart) && !rawPathPart.startsWith("/admin/")) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, SAFE_REDIRECT_ORIGIN);
    if (parsed.origin !== SAFE_REDIRECT_ORIGIN) {
      return null;
    }
    if (parsed.pathname !== "/admin" && !parsed.pathname.startsWith("/admin/")) {
      return null;
    }
    if (ENCODED_DOT_SEGMENT_RE.test(parsed.pathname)) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

/**
 * Validates attachment download URLs before passing them to `window.open(...)`.
 * Permits single-slash relative paths, `https:` presigned URLs, and loopback `http:`
 * URLs in local development while rejecting `javascript:`, `data:`, `file:`, `vbscript:`,
 * protocol-relative `//`, and non-loopback plaintext `http:` schemes.
 */
export function isSafeDownloadUrl(rawUrl?: string | null): boolean {
  if (typeof rawUrl !== "string") {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || UNSAFE_URL_CONTROL_RE.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return true;
    }
    if (parsed.protocol === "http:") {
      return (
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]"
      );
    }
    return false;
  } catch {
    return false;
  }
}

export function resolvePostLoginDestination(
  session: Pick<AuthSession, "permissions">,
  explicitRedirect?: string | null,
): string {
  const safeRedirect = resolveSafeAdminRedirect(explicitRedirect);
  if (safeRedirect) {
    return safeRedirect;
  }
  if (
    !hasAdminManagementAccess(session.permissions) &&
    session.permissions.includes("sales.create")
  ) {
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
