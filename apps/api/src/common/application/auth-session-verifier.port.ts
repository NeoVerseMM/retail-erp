import type { AuthenticatedPrincipal } from "../domain/tenant-context.js";

export type StaffSessionKind = "PASSWORD" | "POS_PIN";

export interface JwtClaimsPayload {
  readonly sub: string;
  readonly aud: "retail-erp:staff" | "retail-erp:portal" | "retail-erp:platform";
  readonly actorType: "STAFF" | "CUSTOMER" | "PLATFORM";
  readonly tenantId?: string;
  readonly membershipId?: string;
  readonly customerId?: string;
  readonly sessionKind?: StaffSessionKind;
  readonly terminalId?: string;
  readonly jti: string;
  readonly iss?: string;
  readonly iat?: number;
  readonly exp?: number;
}

/**
 * Port resolved by `JwtAuthGuard` to validate live user, membership, customer,
 * and tenant suspension status on every authenticated HTTP request.
 */
export interface AuthSessionVerifierPort {
  resolveLivePrincipal(
    claims: JwtClaimsPayload,
    requestId: string,
  ): Promise<AuthenticatedPrincipal>;
}

export const AUTH_SESSION_VERIFIER_PORT = Symbol("AUTH_SESSION_VERIFIER_PORT");
