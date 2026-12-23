"use client";

import type { components } from "@retail-erp/api-client";
import { Check, ChevronRight, ReceiptText, Shield, User, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState, StatusBadge } from "@/components/erp-ui";
import { AppleSemanticFillGlyph } from "@/components/ui/apple-fill-icons";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  computeCollectionRate,
  computeFleetHealthRing,
  formatAlertValue,
  formatSeatsPerShop,
  humanizeAuditAction,
  resolveActivityKind,
  subscriberSharePercent,
  type FleetActivityKind,
  type FleetAttentionItem,
  type FleetTone,
} from "./fleet-overview-helpers";
import { PlatformCardHeader, PlatformTextLink } from "./platform-ui";

type PlatformOverview = components["schemas"]["PlatformOverviewResponseDto"];

const TONE_WELL: Readonly<Record<FleetTone, string>> = {
  danger: "bg-[var(--status-danger-bg)] text-[var(--icon-signal-danger)]",
  warning: "bg-[var(--status-warning-bg)] text-[var(--icon-signal-warning)]",
  info: "bg-[var(--status-info-bg)] text-[var(--icon-signal-info)]",
};

function ToneGlyph({ tone }: { readonly tone: FleetTone | "success" }) {
  const well =
    tone === "success"
      ? "bg-[var(--status-success-bg)] text-[var(--icon-signal-success)]"
      : TONE_WELL[tone];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)]",
        well,
      )}
    >
      <AppleSemanticFillGlyph kind={tone} className="size-4 shrink-0" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Bento Row 1A: Monthly Revenue & Billing Spotlight                */
/* ------------------------------------------------------------------ */

export function FleetRevenueHeroCard({ overview }: { readonly overview: PlatformOverview }) {
  const { t } = useI18n();
  const { totals } = overview;
  const collection = computeCollectionRate(
    overview.collectedRevenueLast30Days,
    overview.estimatedMrr,
  );
  const formattedMrr = formatMoneyDisplay(overview.estimatedMrr, 0, "");
  const formattedCollected = formatMoneyDisplay(overview.collectedRevenueLast30Days, 0, "");

  return (
    <Card
      variant="worklist"
      aria-label={t("platform.metricEstimatedMrr")}
      data-testid="fleet-revenue-hero"
      className="flex h-full flex-col"
    >
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="erp-type-label font-medium text-[var(--text-secondary)]">
              {t("platform.metricEstimatedMrr")}
            </p>
            <p className="erp-type-financial-amount mt-1.5 inline-flex flex-wrap items-baseline gap-x-1.5 text-[var(--text-primary)] tabular-nums">
              <span>{formattedMrr}</span>
              <span className="erp-type-caption font-medium text-[var(--text-muted)]">
                {overview.currency}
              </span>
            </p>
          </div>
          <span className="erp-type-caption inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--status-success-bg)] px-2.5 py-1 font-medium whitespace-nowrap text-[var(--status-success-fg)] tabular-nums">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--icon-signal-success)]"
            />
            <span>
              {t("platform.metricActiveSubscriptions", {
                count: totals.totalSubscriptionsActive,
              })}
            </span>
          </span>
        </div>

        <div className="erp-cq-host mt-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="erp-type-label font-medium text-[var(--text-secondary)]">
              {t("platform.fleet.collected30dHeading")}
            </span>
            <span className="erp-metric-value inline-flex items-baseline gap-1 text-[var(--text-primary)] tabular-nums">
              <span>{formattedCollected}</span>
              <span className="erp-type-caption font-medium text-[var(--text-muted)]">
                {overview.currency}
              </span>
            </span>
          </div>

          <div
            aria-hidden="true"
            className="mt-2.5 h-1.5 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--border-subtle)]"
          >
            <div
              className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-interactive)] transition-[width] duration-300 ease-[var(--ease-standard)]"
              style={{ width: `${collection.fillPercent}%` }}
            />
          </div>

          <div className="erp-type-caption mt-2 flex flex-wrap items-center justify-between gap-2">
            {totals.pendingPaymentVerificationsCount > 0 ? (
              <span className="font-semibold text-[var(--status-warning-fg)] tabular-nums">
                {t("platform.fleet.proofsToVerifyMeta", {
                  count: totals.pendingPaymentVerificationsCount,
                })}
              </span>
            ) : (
              <span>{t("platform.fleet.allPaymentsVerified")}</span>
            )}
            <span className="tabular-nums">
              {t("platform.fleet.collectionRate", { pct: collection.label })}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Link
          href="/platform/billing"
          data-testid="fleet-foot-open-invoices"
          className="flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--table-row-hover)]"
        >
          <span className="erp-type-caption text-[var(--text-secondary)]">
            {t("platform.billingKpiOpenInvoices")}
          </span>
          <span className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
            {totals.openInvoicesCount}
          </span>
        </Link>
        <Link
          href="/platform/billing"
          data-testid="fleet-foot-overdue-invoices"
          className="flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--table-row-hover)]"
        >
          <span className="erp-type-caption text-[var(--text-secondary)]">
            {t("platform.billingKpiOverdueInvoices")}
          </span>
          <span
            className={cn(
              "erp-type-body-strong tabular-nums",
              totals.overdueInvoicesCount > 0
                ? "text-[var(--status-danger-fg)]"
                : "text-[var(--text-muted)]",
            )}
          >
            {totals.overdueInvoicesCount}
          </span>
        </Link>
        <Link
          href="/platform/billing"
          data-testid="fleet-foot-pending-proofs"
          className="flex items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-[var(--table-row-hover)]"
        >
          <span className="erp-type-caption text-[var(--text-secondary)]">
            {t("platform.billingKpiPendingProofs")}
          </span>
          <span
            className={cn(
              "erp-type-body-strong tabular-nums",
              totals.pendingPaymentVerificationsCount > 0
                ? "text-[var(--status-warning-fg)]"
                : "text-[var(--text-muted)]",
            )}
          >
            {totals.pendingPaymentVerificationsCount}
          </span>
        </Link>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Bento Row 1B: Shop Fleet Health Donut Ring                       */
/* ------------------------------------------------------------------ */

export function FleetHealthRingCard({ overview }: { readonly overview: PlatformOverview }) {
  const { t } = useI18n();
  const { totals } = overview;
  const ring = computeFleetHealthRing(totals);
  const seatsPerShop = formatSeatsPerShop(totals);

  return (
    <Card
      variant="worklist"
      aria-labelledby="fleet-health-heading"
      data-testid="fleet-health-ring"
      className="flex h-full flex-col"
    >
      <PlatformCardHeader
        ruled
        titleId="fleet-health-heading"
        title={t("platform.fleet.shopHealthTitle")}
        action={
          <PlatformTextLink href="/platform/tenants">
            {t("platform.viewAllShopsButton")}
          </PlatformTextLink>
        }
      />

      <div className="flex flex-1 flex-wrap items-center gap-5 p-5 sm:flex-nowrap">
        <div className="relative mx-auto size-[132px] shrink-0 sm:mx-0">
          <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden="true" className="block">
            <circle
              cx="66"
              cy="66"
              r={ring.radius}
              fill="none"
              stroke="var(--bg-surface-muted)"
              strokeWidth="11"
            />
            {ring.arcs.map((arc) => (
              <circle
                key={arc.key}
                cx="66"
                cy="66"
                r={ring.radius}
                fill="none"
                stroke={arc.strokeVar}
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={`${arc.length} ${ring.circumference}`}
                strokeDashoffset={arc.offset}
                transform="rotate(-90 66 66)"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <span className="erp-type-section-title font-bold text-[var(--text-primary)] tabular-nums">
              {totals.totalTenants}
            </span>
            <span className="erp-type-caption mt-0.5">{t("platform.metricTotalShops")}</span>
          </div>
        </div>

        <dl className="grid min-w-[140px] flex-1 gap-2.5">
          <div className="erp-type-table-cell flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-[var(--icon-signal-success)]"
              />
              <span>{t("status.ACTIVE")}</span>
            </dt>
            <dd className="flex items-baseline gap-1.5 font-medium text-[var(--text-primary)] tabular-nums">
              <span>{totals.activeTenants}</span>
              <span className="erp-type-caption">{ring.activePercent}%</span>
            </dd>
          </div>

          <div className="erp-type-table-cell flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-[var(--icon-signal-danger)]"
              />
              <span>{t("status.SUSPENDED")}</span>
            </dt>
            <dd
              className={cn(
                "font-medium tabular-nums",
                totals.suspendedTenants > 0
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]",
              )}
            >
              {totals.suspendedTenants}
            </dd>
          </div>

          <div className="erp-type-table-cell flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-[var(--icon-signal-warning)]"
              />
              <span>{t("platform.fleet.trialAndPastDue")}</span>
            </dt>
            <dd
              className={cn(
                "font-medium tabular-nums",
                ring.trialOrPastDueCount > 0
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-muted)]",
              )}
            >
              {ring.trialOrPastDueCount}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 px-5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--status-info-bg)] text-[var(--accent-interactive)]"
          >
            <Users className="size-4 shrink-0" />
          </span>
          <div className="min-w-0">
            <p className="erp-type-label truncate text-[var(--text-primary)] tabular-nums">
              {t("platform.fleet.staffActiveCount", { count: totals.totalActiveStaffUsers })}
            </p>
            {seatsPerShop ? (
              <p className="erp-type-caption tabular-nums">
                {t("platform.fleet.seatsPerShop", { value: seatsPerShop })}
              </p>
            ) : null}
          </div>
        </div>
        <span className="erp-type-caption rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-medium whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
          {t("platform.fleet.archivedBadge", { count: totals.archivedTenants })}
        </span>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Bento Row 2A: Needs Attention                                    */
/* ------------------------------------------------------------------ */

interface AttentionRowView {
  readonly title: string;
  readonly description: string;
  readonly value: string;
  readonly href: string;
}

function useAttentionRowView(): (item: FleetAttentionItem) => AttentionRowView {
  const { t } = useI18n();
  return (item) => {
    switch (item.kind) {
      case "proofs":
        return {
          title: t("platform.fleet.proofsTitle"),
          description: t("platform.billingKpiPendingProofsDetail"),
          value: String(item.count),
          href: "/platform/billing",
        };
      case "overdue":
        return {
          title: t("platform.fleet.overdueTitle"),
          description: t("platform.billingKpiOverdueDetail"),
          value: String(item.count),
          href: "/platform/billing",
        };
      case "shard":
        return {
          title: t("platform.fleet.shardNotReadyTitle"),
          description: t("platform.fleet.shardNotReadyDesc", { dbKey: item.dbKey }),
          value: t("platform.fleet.shopsCount", { count: item.shopCount }),
          href: "/platform/audit-logs",
        };
      case "pastDue":
        return {
          title: t("platform.fleet.pastDueTitle"),
          description: t("platform.fleet.pastDueDesc"),
          value: String(item.count),
          href: "/platform/tenants",
        };
      case "suspended":
        return {
          title: t("platform.fleet.suspendedTitle"),
          description: t("platform.fleet.suspendedDesc"),
          value: String(item.count),
          href: "/platform/tenants",
        };
      case "alert": {
        const current = formatAlertValue(item.alert.currentValue);
        const threshold = formatAlertValue(item.alert.thresholdValue);
        const isDown = current.toLowerCase() === "down";
        return {
          title: item.alert.title,
          description: item.alert.service,
          value: isDown
            ? t("platform.fleet.serviceOffline")
            : t("platform.fleet.alertValue", { current, threshold }),
          href: "/platform/audit-logs",
        };
      }
    }
  };
}

export function FleetAttentionCard({
  items,
  isAlertsLoading,
}: {
  readonly items: readonly FleetAttentionItem[];
  readonly isAlertsLoading: boolean;
}) {
  const { t } = useI18n();
  const toView = useAttentionRowView();

  return (
    <Card
      variant="worklist"
      aria-labelledby="fleet-attention-heading"
      data-testid="fleet-attention"
      className="flex h-full flex-col"
    >
      <PlatformCardHeader
        ruled
        titleId="fleet-attention-heading"
        title={t("platform.fleet.attentionTitle")}
        description={t("platform.fleet.attentionDesc")}
        action={
          items.length > 0 ? (
            <span className="erp-type-caption inline-grid h-5 min-w-5 place-items-center rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-1.5 font-medium text-[var(--status-warning-fg)] tabular-nums">
              {items.length}
            </span>
          ) : null
        }
      />
      {items.length === 0 ? (
        <div className="flex items-center gap-3 px-4 py-4" role="status">
          <ToneGlyph tone="success" />
          <div className="grid min-w-0 gap-0.5">
            <p className="erp-type-body-strong text-[var(--text-primary)]">
              {isAlertsLoading ? t("actions.loading") : t("platform.fleet.allClearTitle")}
            </p>
            {isAlertsLoading ? null : (
              <p className="erp-type-caption">{t("platform.fleet.allClearDesc")}</p>
            )}
          </div>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {items.map((item) => {
            const view = toView(item);
            const pillTone =
              item.tone === "danger"
                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                : item.tone === "warning"
                  ? "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]";
            return (
              <li key={item.id}>
                <Link
                  href={view.href}
                  data-testid={`fleet-attention-${item.kind}`}
                  className="group grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-4 py-3 transition-colors duration-[var(--motion-fast)] hover:bg-[var(--table-row-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <ToneGlyph tone={item.tone} />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="erp-type-body font-medium text-[var(--text-primary)]">
                      {view.title}
                    </span>
                    <span className="erp-type-caption">{view.description}</span>
                  </span>
                  <span
                    className={cn(
                      "erp-type-caption rounded-[var(--radius-pill)] px-2.5 py-0.5 font-medium whitespace-nowrap tabular-nums",
                      pillTone,
                    )}
                  >
                    {view.value}
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--motion-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Bento Row 2B: Plan Adoption + Quick Shortcuts                    */
/* ------------------------------------------------------------------ */

export function FleetPlanAdoptionCard({ overview }: { readonly overview: PlatformOverview }) {
  const { t } = useI18n();
  const totalSubscribers = overview.planBreakdown.reduce(
    (sum, plan) => sum + plan.activeSubscribers,
    0,
  );

  return (
    <Card
      variant="worklist"
      aria-labelledby="fleet-plans-heading"
      data-testid="fleet-plans"
      className="flex h-full flex-col"
    >
      <PlatformCardHeader
        ruled
        titleId="fleet-plans-heading"
        title={t("platform.planBreakdownTitle")}
        description={t("platform.planBreakdownDesc")}
        action={
          <PlatformTextLink href="/platform/plans">
            {t("platform.managePlansButton")}
          </PlatformTextLink>
        }
      />
      {overview.planBreakdown.length === 0 ? (
        <div className="p-4">
          <EmptyState title={t("common.noData")} />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {overview.planBreakdown.map((plan) => {
            const share = subscriberSharePercent(plan.activeSubscribers, totalSubscribers);
            return (
              <li
                key={plan.planId}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 px-4 py-3.5",
                  !plan.isActive && "opacity-75",
                )}
              >
                <div className="grid min-w-0 gap-0.5">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="erp-type-body-strong text-[var(--text-primary)]">
                      {plan.planName}
                    </span>
                    {plan.isActive ? null : <StatusBadge status="INACTIVE" />}
                  </div>
                  <span className="erp-type-caption tabular-nums">
                    {t("platform.fleet.planPricePerMonth", {
                      price: formatMoneyDisplay(plan.monthlyPrice, 0, overview.currency),
                    })}
                    {" · "}
                    {t("platform.planLimitsSummary", {
                      branches: plan.maxBranches,
                      users: plan.maxUsers,
                    })}
                  </span>
                </div>
                <div className="grid shrink-0 justify-items-end gap-0.5 text-end">
                  <span className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
                    {plan.activeSubscribers}
                  </span>
                  <span className="erp-type-caption tabular-nums">{share}%</span>
                </div>
                <div
                  aria-hidden="true"
                  className="col-span-2 h-1.5 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]"
                >
                  <span
                    className="block h-full rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]"
                    style={{ width: `${share}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3">
        <Link
          href="/platform/billing"
          className="erp-type-navigation-label flex items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] transition-colors hover:bg-[var(--table-row-hover)]"
        >
          <span className="truncate">{t("platform.fleet.quickReviewBilling")}</span>
          <ChevronRight className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        </Link>
        <Link
          href="/platform/audit-logs"
          className="erp-type-navigation-label flex items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] transition-colors hover:bg-[var(--table-row-hover)]"
        >
          <span className="truncate">{t("platform.fleet.quickSystemHealth")}</span>
          <ChevronRight className="size-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Bento Row 3: Aesthetic Vertical Activity Feed                    */
/* ------------------------------------------------------------------ */

const ACTIVITY_STYLE: Readonly<
  Record<FleetActivityKind, { readonly className: string; readonly Icon: typeof Check }>
> = {
  billing: {
    className: "bg-[var(--status-info-bg)] text-[var(--accent-interactive)]",
    Icon: ReceiptText,
  },
  auth: {
    className: "bg-[var(--status-success-bg)] text-[var(--icon-signal-success)]",
    Icon: Check,
  },
  user: {
    className: "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]",
    Icon: User,
  },
  status: {
    className: "bg-[var(--status-warning-bg)] text-[var(--icon-signal-warning)]",
    Icon: Shield,
  },
};

export function FleetActivityCard({
  overview,
  shopNameById,
}: {
  readonly overview: PlatformOverview;
  readonly shopNameById: ReadonlyMap<string, string>;
}) {
  const { t, locale } = useI18n();
  const entries = overview.recentAuditLogs.slice(0, 8);

  return (
    <Card
      variant="worklist"
      aria-labelledby="platform-recent-audit-heading"
      data-testid="fleet-activity"
    >
      <PlatformCardHeader
        ruled
        titleId="platform-recent-audit-heading"
        title={t("platform.recentActivityTitle")}
        description={t("platform.recentActivityDesc")}
        action={
          <PlatformTextLink href="/platform/audit-logs">
            {t("platform.viewAuditHealthButton")}
          </PlatformTextLink>
        }
      />
      {entries.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={t("platform.noAuditLogsTitle")}
            description={t("platform.noAuditLogsDesc")}
          />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border-subtle)]">
          {entries.map((log) => {
            const shopName = log.targetTenantId
              ? (shopNameById.get(log.targetTenantId) ?? `${log.targetTenantId.slice(0, 8)}…`)
              : null;
            const kind = resolveActivityKind(log.action);
            const { className: iconTone, Icon } = ACTIVITY_STYLE[kind];
            return (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 transition-colors hover:bg-[var(--table-row-hover)] sm:flex-nowrap"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex size-8 shrink-0 items-center justify-center rounded-full",
                      iconTone,
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                  </span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="erp-type-body text-[var(--text-primary)]">
                      {humanizeAuditAction(log.action)}
                    </span>
                    {log.targetTenantId && shopName ? (
                      <Link
                        href={`/platform/tenants/${log.targetTenantId}`}
                        className="erp-type-caption inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--status-info-bg)] px-2.5 py-0.5 font-medium text-[var(--accent-interactive)] hover:underline"
                      >
                        {shopName}
                      </Link>
                    ) : (
                      <span className="erp-type-caption inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[var(--text-muted)]">
                        {t("platform.fleet.platformWide")}
                      </span>
                    )}
                  </div>
                </div>
                <span className="erp-type-caption shrink-0 whitespace-nowrap tabular-nums">
                  {formatDisplayDateTime(log.createdAt, locale)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
