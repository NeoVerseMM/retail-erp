export type ActorType = "STAFF" | "CUSTOMER" | "SYSTEM" | "AUTH_LOOKUP";
export type TokenAudience = "retail-erp:staff" | "retail-erp:portal" | "retail-erp:platform";

export interface StaffTenantContext {
  readonly actorType: "STAFF";
  readonly audience: "retail-erp:staff";
  readonly tenantId: string;
  readonly actorId: string;
  readonly membershipId: string;
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly permissions: readonly string[];
  readonly maxDiscountPercent?: string;
  readonly requestId: string;
}

export interface CustomerTenantContext {
  readonly actorType: "CUSTOMER";
  readonly audience: "retail-erp:portal";
  readonly tenantId: string;
  readonly actorId: string;
  readonly customerId: string;
  readonly requestId: string;
}

export interface SystemTenantContext {
  readonly actorType: "SYSTEM" | "AUTH_LOOKUP";
  readonly tenantId: string;
  readonly actorId: string;
  readonly requestId: string;
}

/**
 * Immutable server-resolved execution context for tenant-scoped business logic.
 * Discriminated by `actorType` so required identity identifiers are enforced at compile time.
 */
export type TenantContext = StaffTenantContext | CustomerTenantContext | SystemTenantContext;

export interface PlatformAdminPrincipal {
  readonly actorType: "PLATFORM";
  readonly audience: "retail-erp:platform";
  readonly actorId: string;
  readonly requestId: string;
}

export interface PreTenantStaffPrincipal {
  readonly actorType: "PRE_TENANT_STAFF";
  readonly audience: "retail-erp:staff";
  readonly actorId: string;
  readonly requestId: string;
}

export type AuthenticatedPrincipal =
  StaffTenantContext | CustomerTenantContext | PlatformAdminPrincipal | PreTenantStaffPrincipal;
