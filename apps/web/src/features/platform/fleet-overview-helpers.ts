/** Pure view-model helpers for the Master Admin Fleet Overview (`/platform`). */

import { toDecimal } from "@retail-erp/shared-utils";

export type FleetTone = "danger" | "warning" | "info";

export interface FleetTotalsInput {
  readonly totalTenants: number;
  readonly activeTenants: number;
  readonly trialTenants: number;
  readonly pastDueTenants: number;
  readonly suspendedTenants: number;
  readonly archivedTenants: number;
  readonly totalActiveStaffUsers: number;
  readonly pendingPaymentVerificationsCount: number;
  readonly overdueInvoicesCount: number;
}

export interface FleetShardInput {
  readonly dbKey: string;
  readonly configuredInRuntime: boolean;
  readonly tenantCount: number;
}

export interface FleetAlertInput {
  readonly alertId: string;
  readonly severity: "INFO" | "WARNING" | "HIGH" | "CRITICAL";
  readonly title: string;
  readonly service: string;
  readonly currentValue: unknown;
  readonly thresholdValue: unknown;
}

/** Alert thresholds arrive as loosely typed JSON scalars; render them without `[object Object]`. */
export function formatAlertValue(value: unknown): string {
  if (typeof value === "number" || typeof value === "string") {
    return String(value);
  }
  return value === null || value === undefined ? "—" : JSON.stringify(value);
}

export type FleetAttentionItem =
  | {
      readonly kind: "proofs";
      readonly id: string;
      readonly tone: FleetTone;
      readonly count: number;
    }
  | {
      readonly kind: "overdue";
      readonly id: string;
      readonly tone: FleetTone;
      readonly count: number;
    }
  | {
      readonly kind: "shard";
      readonly id: string;
      readonly tone: FleetTone;
      readonly dbKey: string;
      readonly shopCount: number;
    }
  | {
      readonly kind: "pastDue";
      readonly id: string;
      readonly tone: FleetTone;
      readonly count: number;
    }
  | {
      readonly kind: "suspended";
      readonly id: string;
      readonly tone: FleetTone;
      readonly count: number;
    }
  | {
      readonly kind: "alert";
      readonly id: string;
      readonly tone: FleetTone;
      readonly alert: FleetAlertInput;
    };

const TONE_RANK: Readonly<Record<FleetTone, number>> = { danger: 0, warning: 1, info: 2 };

export function alertSeverityTone(severity: FleetAlertInput["severity"]): FleetTone {
  if (severity === "CRITICAL" || severity === "HIGH") {
    return "danger";
  }
  return severity === "WARNING" ? "warning" : "info";
}

/**
 * Turns overview totals, shard bindings and live alerts into one ordered worklist
 * (most severe first) so actionable items are never buried inside KPI captions.
 */
export function buildFleetAttentionItems(input: {
  readonly totals: FleetTotalsInput;
  readonly shards: readonly FleetShardInput[];
  readonly alerts: readonly FleetAlertInput[];
}): readonly FleetAttentionItem[] {
  const { totals } = input;
  const items: FleetAttentionItem[] = [];

  for (const alert of input.alerts) {
    items.push({
      kind: "alert",
      id: `alert-${alert.alertId}`,
      tone: alertSeverityTone(alert.severity),
      alert,
    });
  }
  for (const shard of input.shards) {
    if (!shard.configuredInRuntime) {
      items.push({
        kind: "shard",
        id: `shard-${shard.dbKey}`,
        tone: "danger",
        dbKey: shard.dbKey,
        shopCount: shard.tenantCount,
      });
    }
  }
  if (totals.overdueInvoicesCount > 0) {
    items.push({
      kind: "overdue",
      id: "overdue",
      tone: "danger",
      count: totals.overdueInvoicesCount,
    });
  }
  if (totals.pendingPaymentVerificationsCount > 0) {
    items.push({
      kind: "proofs",
      id: "proofs",
      tone: "warning",
      count: totals.pendingPaymentVerificationsCount,
    });
  }
  if (totals.pastDueTenants > 0) {
    items.push({ kind: "pastDue", id: "past-due", tone: "warning", count: totals.pastDueTenants });
  }
  if (totals.suspendedTenants > 0) {
    items.push({
      kind: "suspended",
      id: "suspended",
      tone: "info",
      count: totals.suspendedTenants,
    });
  }

  // Stable sort keeps insertion order inside each tone.
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => TONE_RANK[a.item.tone] - TONE_RANK[b.item.tone] || a.index - b.index)
    .map(({ item }) => item);
}

export interface FleetSegment {
  readonly key: "active" | "trial" | "pastDue" | "suspended";
  readonly count: number;
  readonly colorVar: string;
}

/** Shop lifecycle proportions for the compact KPI bar (archived shops are excluded). */
export function buildFleetSegments(totals: FleetTotalsInput): readonly FleetSegment[] {
  const segments: readonly FleetSegment[] = [
    { key: "active", count: totals.activeTenants, colorVar: "var(--icon-signal-success)" },
    { key: "trial", count: totals.trialTenants, colorVar: "var(--icon-signal-info)" },
    { key: "pastDue", count: totals.pastDueTenants, colorVar: "var(--icon-signal-warning)" },
    { key: "suspended", count: totals.suspendedTenants, colorVar: "var(--text-muted)" },
  ];
  return segments.filter((segment) => segment.count > 0);
}

/** Average active staff seats per non-archived shop, one decimal place; `null` when no shops. */
export function formatSeatsPerShop(totals: FleetTotalsInput): string | null {
  const shops = totals.totalTenants - totals.archivedTenants;
  if (shops <= 0) {
    return null;
  }
  return (Math.round((totals.totalActiveStaffUsers / shops) * 10) / 10).toFixed(1);
}

/** `PLATFORM_BILLING_PAYMENT_CONFIRMED` → `Billing payment confirmed`. */
export function humanizeAuditAction(action: string): string {
  const words = action
    .replace(/^(PLATFORM|TENANT)_/, "")
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .join(" ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}

/** Share of all subscribers as a whole-number percent string. */
export function subscriberSharePercent(subscribers: number, totalSubscribers: number): number {
  if (totalSubscribers <= 0 || subscribers <= 0) {
    return 0;
  }
  return Math.round((subscribers / totalSubscribers) * 100);
}

/** Exact Decimal collection progress comparing 30d collected revenue against monthly run rate. */
export function computeCollectionRate(
  collectedAmount: string,
  monthlyRunRate: string,
): { readonly label: string; readonly fillPercent: number } {
  try {
    const collected = toDecimal(collectedAmount);
    const mrr = toDecimal(monthlyRunRate);
    if (collected.lte(0) || mrr.lte(0)) {
      return { label: "0", fillPercent: 0 };
    }
    const pct = collected.div(mrr).mul(100);
    const rounded = pct.toDecimalPlaces(1);
    const label = rounded.isInteger() ? rounded.toFixed(0) : rounded.toFixed(1);
    const fillPercent = Math.min(100, Math.max(4, rounded.toNumber()));
    return { label, fillPercent };
  } catch {
    return { label: "0", fillPercent: 0 };
  }
}

export interface FleetHealthArc {
  readonly key: "active" | "trialOrPastDue" | "suspended";
  readonly count: number;
  readonly length: number;
  readonly offset: number;
  readonly strokeVar: string;
}

export interface FleetHealthRingModel {
  readonly radius: number;
  readonly circumference: number;
  readonly activePercent: number;
  readonly trialOrPastDueCount: number;
  readonly arcs: readonly FleetHealthArc[];
}

/** Computes proportional SVG donut ring arcs from real tenant lifecycle counts. */
export function computeFleetHealthRing(totals: FleetTotalsInput): FleetHealthRingModel {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const nonArchived = Math.max(0, totals.totalTenants - totals.archivedTenants);
  const trialOrPastDueCount = totals.trialTenants + totals.pastDueTenants;
  const activePercent =
    nonArchived > 0 ? Math.round((totals.activeTenants / nonArchived) * 100) : 0;

  if (nonArchived <= 0) {
    return { radius, circumference, activePercent: 0, trialOrPastDueCount, arcs: [] };
  }

  const rawSlices = [
    {
      key: "active" as const,
      count: totals.activeTenants,
      strokeVar: "var(--icon-signal-success)",
    },
    {
      key: "trialOrPastDue" as const,
      count: trialOrPastDueCount,
      strokeVar: "var(--icon-signal-warning)",
    },
    {
      key: "suspended" as const,
      count: totals.suspendedTenants,
      strokeVar: "var(--icon-signal-danger)",
    },
  ].filter((slice) => slice.count > 0);

  const gap = rawSlices.length > 1 ? 6 : 0;
  let cursor = 0;
  const arcs: FleetHealthArc[] = rawSlices.map((slice) => {
    const rawLen = (slice.count / nonArchived) * circumference;
    const length = Math.max(4, rawLen - gap);
    const offset = -cursor;
    cursor += rawLen;
    return {
      key: slice.key,
      count: slice.count,
      length,
      offset,
      strokeVar: slice.strokeVar,
    };
  });

  return { radius, circumference, activePercent, trialOrPastDueCount, arcs };
}

export type FleetActivityKind = "billing" | "status" | "user" | "auth";

/** Maps audit action codes to semantic icon kinds for the Overview activity feed. */
export function resolveActivityKind(action: string): FleetActivityKind {
  const upper = action.toUpperCase();
  if (upper.includes("BILLING") || upper.includes("INVOICE") || upper.includes("PAYMENT")) {
    return "billing";
  }
  if (upper.includes("LOGIN") || upper.includes("MFA") || upper.includes("SESSION")) {
    return "auth";
  }
  if (upper.includes("USER") || upper.includes("OWNER") || upper.includes("PASSWORD")) {
    return "user";
  }
  return "status";
}
