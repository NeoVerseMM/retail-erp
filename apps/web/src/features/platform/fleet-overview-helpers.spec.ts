import { describe, expect, it } from "vitest";
import {
  buildFleetAttentionItems,
  buildFleetSegments,
  computeCollectionRate,
  computeFleetHealthRing,
  formatSeatsPerShop,
  humanizeAuditAction,
  resolveActivityKind,
  subscriberSharePercent,
  type FleetTotalsInput,
} from "./fleet-overview-helpers";

const calmTotals: FleetTotalsInput = {
  totalTenants: 46,
  activeTenants: 42,
  trialTenants: 4,
  pastDueTenants: 0,
  suspendedTenants: 0,
  archivedTenants: 0,
  totalActiveStaffUsers: 312,
  pendingPaymentVerificationsCount: 0,
  overdueInvoicesCount: 0,
};

describe("fleet overview helpers", () => {
  it("returns an empty worklist when billing, shops, shards and alerts are healthy", () => {
    expect(
      buildFleetAttentionItems({
        totals: calmTotals,
        shards: [{ dbKey: "duwunstar", configuredInRuntime: true, tenantCount: 46 }],
        alerts: [],
      }),
    ).toEqual([]);
  });

  it("orders attention items danger → warning → info", () => {
    const items = buildFleetAttentionItems({
      totals: {
        ...calmTotals,
        pastDueTenants: 2,
        suspendedTenants: 1,
        pendingPaymentVerificationsCount: 3,
        overdueInvoicesCount: 2,
      },
      shards: [{ dbKey: "pool_02", configuredInRuntime: false, tenantCount: 2 }],
      alerts: [
        {
          alertId: "a1",
          severity: "WARNING",
          title: "Slow API",
          service: "api",
          currentValue: 1500,
          thresholdValue: 1200,
        },
      ],
    });
    expect(items.map((item) => item.kind)).toEqual([
      "shard",
      "overdue",
      "alert",
      "proofs",
      "pastDue",
      "suspended",
    ]);
  });

  it("builds lifecycle segments without zero counts", () => {
    expect(buildFleetSegments(calmTotals).map((s) => s.key)).toEqual(["active", "trial"]);
  });

  it("averages seats across non-archived shops", () => {
    expect(formatSeatsPerShop(calmTotals)).toBe("6.8");
    expect(formatSeatsPerShop({ ...calmTotals, totalTenants: 0 })).toBeNull();
  });

  it("humanizes audit action codes", () => {
    expect(humanizeAuditAction("PLATFORM_BILLING_PAYMENT_CONFIRMED")).toBe(
      "Billing payment confirmed",
    );
    expect(humanizeAuditAction("TENANT_BILLING_PAYMENT_PROOF_SUBMITTED")).toBe(
      "Billing payment proof submitted",
    );
    expect(humanizeAuditAction("USER_MFA_DISABLED")).toBe("User mfa disabled");
  });

  it("computes subscriber share safely", () => {
    expect(subscriberSharePercent(28, 44)).toBe(64);
    expect(subscriberSharePercent(0, 44)).toBe(0);
    expect(subscriberSharePercent(3, 0)).toBe(0);
  });

  it("computes exact Decimal collection rate and clamps visual bar", () => {
    expect(computeCollectionRate("348000", "6409000")).toEqual({
      label: "5.4",
      fillPercent: 5.4,
    });
    expect(computeCollectionRate("0", "6409000")).toEqual({ label: "0", fillPercent: 0 });
    expect(computeCollectionRate("120000", "100000")).toEqual({ label: "120", fillPercent: 100 });
  });

  it("computes fleet health ring proportions and activity icon kinds", () => {
    const ring = computeFleetHealthRing({
      ...calmTotals,
      totalTenants: 221,
      activeTenants: 213,
      trialTenants: 0,
      pastDueTenants: 0,
      suspendedTenants: 8,
    });
    expect(ring.activePercent).toBe(96);
    expect(ring.arcs.map((a) => a.key)).toEqual(["active", "suspended"]);

    expect(resolveActivityKind("PLATFORM_BILLING_INVOICE_ISSUED")).toBe("billing");
    expect(resolveActivityKind("PLATFORM_LOGIN_SUCCEEDED")).toBe("auth");
    expect(resolveActivityKind("USER_PROFILE_UPDATED")).toBe("user");
    expect(resolveActivityKind("PLATFORM_TENANT_STATUS_UPDATED")).toBe("status");
  });
});
