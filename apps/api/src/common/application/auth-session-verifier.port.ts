import { createHash } from "node:crypto";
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
  /** Short non-reversible SHA-256 fingerprint of the active customer passcode hash (`AUD-P2-04`). */
  readonly ph?: string;
  readonly jti: string;
  readonly iss?: string;
  readonly iat?: number;
  readonly exp?: number;
}

export function computePasscodeFingerprint(passcodeHash: string): string {
  return createHash("sha256").update(passcodeHash, "utf8").digest("hex").slice(0, 12);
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
  invalidateUser?(userId: string): void;
  invalidateTenant?(tenantId: string): void;
  invalidateCustomer?(tenantId: string, customerId?: string): void;
}

export const AUTH_SESSION_VERIFIER_PORT = Symbol("AUTH_SESSION_VERIFIER_PORT");
