"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { humanizeAuditAction } from "@/features/platform/fleet-overview-helpers";
import {
  computeQuotaPercent,
  generateTemporaryOwnerPassword,
} from "@/features/platform/platform-helpers";
import {
  PlatformCardHeader,
  PlatformHeroMoney,
  PlatformKpiBand,
  PlatformPageHeader,
} from "@/features/platform/platform-ui";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";

type TenantStatusValue = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
type SubscriptionStatusValue = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
type DatabaseStatusValue = "ACTIVE" | "PROVISIONING" | "READ_ONLY" | "SUSPENDED";

export default function PlatformTenantDetailPage() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const tenantId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");

  const queryClient = useQueryClient();
  const { t, locale } = useI18n();
  const { pushToast } = useToast();

  // Active detail tab ("general" keeps everyday shop controls clean; "advanced" holds DB routing & audit trail)
  const [activeTab, setActiveTab] = useState<"general" | "advanced">("general");

  // Status form
  const [nextStatus, setNextStatus] = useState<TenantStatusValue | "">("");
  const [statusReason, setStatusReason] = useState("");
  const [statusError, setStatusError] = useState<string | null>(null);

  // Subscription form
  const [selectedPlanCode, setSelectedPlanCode] = useState("");
  const [selectedSubStatus, setSelectedSubStatus] = useState<SubscriptionStatusValue>("ACTIVE");
  const [subError, setSubError] = useState<string | null>(null);

  // Database shard form
  const [selectedDbKey, setSelectedDbKey] = useState("");
  const [selectedDbStatus, setSelectedDbStatus] = useState<DatabaseStatusValue | "">("");
  const [dbReason, setDbReason] = useState("");
  const [dbError, setDbError] = useState<string | null>(null);

  // Owner password recovery form
  const [newOwnerPassword, setNewOwnerPassword] = useState("");
  const [ownerResetReason, setOwnerResetReason] = useState("");
  const [ownerResetError, setOwnerResetError] = useState<string | null>(null);

  const tenantQuery = useQuery({
    queryKey: ["platform", "tenant", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/tenants/{id}", {
        params: { path: { id: tenantId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadTenantDetailError")));
      }
      return data;
    },
  });

  const usageQuery = useQuery({
    queryKey: ["platform", "tenant-usage", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/tenants/{id}/usage", {
        params: { path: { id: tenantId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadUsageError")));
      }
      return data;
    },
  });

  const plansQuery = useQuery({
    queryKey: ["platform", "plans"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/plans");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadPlansError")));
      }
      return data;
    },
  });

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/overview");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadOverviewError")));
      }
      return data;
    },
  });

  const auditLogsQuery = useQuery({
    queryKey: ["platform", "audit-logs", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/audit-logs", {
        params: {
          query: {
            targetTenantId: tenantId,
            page: 1,
            limit: 15,
            sortOrder: "desc",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadAuditLogsError")));
      }
      return data.data;
    },
  });

  const tenant = tenantQuery.data;
  const usage = usageQuery.data;
  const activePlans = (plansQuery.data ?? []).filter((p) => p.isActive);
  const configuredDbKeys = overviewQuery.data?.configuredDbKeys ?? [];

  const effectiveStatus = (nextStatus || tenant?.status || "ACTIVE") as TenantStatusValue;
  const effectivePlanCode =
    selectedPlanCode || tenant?.activeSubscription?.planCode || activePlans[0]?.code || "starter";
  const effectiveDbKey = selectedDbKey || tenant?.database?.dbKey || "";
  const effectiveDbStatus = (selectedDbStatus ||
    tenant?.database?.status ||
    "ACTIVE") as DatabaseStatusValue;

  const updateStatusMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.PATCH("/api/v1/platform/tenants/{id}/status", {
        params: { path: { id: tenantId } },
        body: {
          status: effectiveStatus,
          ...(statusReason.trim() ? { reason: statusReason.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.updateStatusError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setStatusError(null);
      setStatusReason("");
      pushToast({
        title: t("platform.statusUpdatedToast", { name: updated.name, status: updated.status }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setStatusError(err instanceof Error ? err.message : t("platform.updateStatusError"));
    },
  });

  const assignSubscriptionMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.PUT("/api/v1/platform/tenants/{id}/subscription", {
        params: { path: { id: tenantId } },
        body: {
          planCode: effectivePlanCode,
          status: selectedSubStatus,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.assignSubscriptionError")));
      }
      return data;
    },
    onSuccess: (sub) => {
      setSubError(null);
      pushToast({
        title: t("platform.subscriptionUpdatedToast", {
          plan: sub.planName,
          status: sub.status,
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setSubError(err instanceof Error ? err.message : t("platform.assignSubscriptionError"));
    },
  });

  const updateDatabaseMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.PATCH("/api/v1/platform/tenants/{id}/database", {
        params: { path: { id: tenantId } },
        body: {
          ...(effectiveDbKey && effectiveDbKey !== tenant?.database?.dbKey
            ? { dbKey: effectiveDbKey }
            : {}),
          status: effectiveDbStatus,
          ...(dbReason.trim() ? { reason: dbReason.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.updateDatabaseError")));
      }
      return data;
    },
    onSuccess: (db) => {
      setDbError(null);
      setDbReason("");
      pushToast({
        title: t("platform.databaseUpdatedToast", { dbKey: db.dbKey, status: db.status }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform"] });
    },
    onError: (err) => {
      setDbError(err instanceof Error ? err.message : t("platform.updateDatabaseError"));
    },
  });

  const resetOwnerPasswordMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.PUT("/api/v1/platform/tenants/{id}/owner-password", {
        params: { path: { id: tenantId } },
        body: {
          ...(tenant?.owner?.userId ? { ownerUserId: tenant.owner.userId } : {}),
          newPassword: newOwnerPassword,
          ...(ownerResetReason.trim() ? { reason: ownerResetReason.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.ownerPasswordResetError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setOwnerResetError(null);
      setNewOwnerPassword("");
      setOwnerResetReason("");
      pushToast({
        title: t("platform.ownerPasswordResetToast", { count: res.revokedSessionsCount }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["platform", "audit-logs", tenantId] });
    },
    onError: (err) => {
      setOwnerResetError(
        err instanceof Error ? err.message : t("platform.ownerPasswordResetError"),
      );
    },
  });

  function handleResetOwnerPassword(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (newOwnerPassword.length < 10) {
      setOwnerResetError(t("users.passwordTooShortError"));
      return;
    }
    setOwnerResetError(null);
    resetOwnerPasswordMutation.mutate();
  }

  const userQuotaPct = usage
    ? computeQuotaPercent(
        usage.activeUsersCount + usage.invitedUsersCount,
        usage.planMaxUsers ?? null,
      )
    : null;
  const branchQuotaPct = usage
    ? computeQuotaPercent(usage.activeBranchesCount, usage.planMaxBranches ?? null)
    : null;

  const isRefreshing = tenantQuery.isFetching || usageQuery.isFetching || auditLogsQuery.isFetching;

  return (
    <div className="space-y-3 sm:space-y-4" data-testid="platform-tenant-detail-page">
      <PlatformPageHeader
        title={tenant ? tenant.name : t("platform.shopDetailTitle")}
        subtitle={
          tenant ? (
            <span className="font-mono">
              {tenant.domainCode} · {tenant.slug}
            </span>
          ) : undefined
        }
        badge={tenant ? <StatusBadge status={tenant.status} size="md" /> : undefined}
        backHref="/platform/tenants"
        backLabel={t("platform.backToShopsLabel")}
        actions={
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("actions.refresh")}
            title={t("actions.refresh")}
            disabled={isRefreshing}
            onClick={() => {
              void tenantQuery.refetch();
              void usageQuery.refetch();
              void auditLogsQuery.refetch();
            }}
          >
            <RefreshCw
              className={isRefreshing ? "size-3.5 animate-spin" : "size-3.5"}
              aria-hidden="true"
            />
          </Button>
        }
      />

      {tenantQuery.isLoading ? (
        <TableSkeleton rows={6} columns={4} label={t("actions.loading")} />
      ) : tenantQuery.isError || !tenant ? (
        <QueryErrorState
          title={t("errors.operationFailed")}
          error={tenantQuery.error}
          fallbackMessage={t("platform.loadTenantDetailError")}
          onRetry={() => void tenantQuery.refetch()}
        />
      ) : (
        <>
          {/* Live Customer Data & Usage Telemetry */}
          {usage ? (
            <PlatformKpiBand
              ariaLabel={t("platform.usageTelemetryHeading")}
              items={[
                {
                  id: "staff-seats",
                  label: t("platform.usageStaffSeats"),
                  value: (
                    <span className="tabular-nums">
                      {usage.planMaxUsers
                        ? `${usage.activeUsersCount + usage.invitedUsersCount} / ${usage.planMaxUsers}`
                        : String(usage.activeUsersCount)}
                    </span>
                  ),
                  meta:
                    userQuotaPct !== null ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="h-1 w-14 shrink-0 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]"
                        >
                          <span
                            className={`block h-full rounded-[var(--radius-pill)] ${
                              userQuotaPct >= 90
                                ? "bg-[var(--icon-signal-warning)]"
                                : "bg-[var(--accent-interactive)]"
                            }`}
                            style={{ width: `${Math.min(100, userQuotaPct)}%` }}
                          />
                        </span>
                        <span
                          className={
                            userQuotaPct >= 90
                              ? "font-semibold text-[var(--status-warning-fg)] tabular-nums"
                              : "tabular-nums"
                          }
                        >
                          {t("platform.quotaUtilizationPct", { pct: userQuotaPct })}
                        </span>
                      </>
                    ) : (
                      <span className="tabular-nums">
                        {t("platform.suspendedUsersCount", { count: usage.suspendedUsersCount })}
                      </span>
                    ),
                },
                {
                  id: "branches",
                  label: t("platform.usageBranches"),
                  value: (
                    <span className="tabular-nums">
                      {usage.planMaxBranches
                        ? `${usage.activeBranchesCount} / ${usage.planMaxBranches}`
                        : String(usage.activeBranchesCount)}
                    </span>
                  ),
                  meta:
                    branchQuotaPct !== null ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="h-1 w-14 shrink-0 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]"
                        >
                          <span
                            className={`block h-full rounded-[var(--radius-pill)] ${
                              branchQuotaPct >= 90
                                ? "bg-[var(--icon-signal-warning)]"
                                : "bg-[var(--accent-interactive)]"
                            }`}
                            style={{ width: `${Math.min(100, branchQuotaPct)}%` }}
                          />
                        </span>
                        <span
                          className={
                            branchQuotaPct >= 90
                              ? "font-semibold text-[var(--status-warning-fg)] tabular-nums"
                              : "tabular-nums"
                          }
                        >
                          {t("platform.quotaUtilizationPct", { pct: branchQuotaPct })}
                        </span>
                      </>
                    ) : (
                      <span className="tabular-nums">
                        {t("platform.totalBranchesCount", { count: usage.totalBranchesCount })}
                      </span>
                    ),
                },
                {
                  id: "catalog-customers",
                  label: t("platform.usageCatalogAndCustomers"),
                  value: (
                    <span className="tabular-nums">
                      {usage.activeProductsCount} / {usage.activeCustomersCount}
                    </span>
                  ),
                  meta: <span>{t("platform.productsAndCustomersDetail")}</span>,
                },
                {
                  id: "sales-30d",
                  label: t("platform.usageSales30d"),
                  value: (
                    <PlatformHeroMoney
                      amount={usage.grossSalesLast30Days}
                      scale={usage.currencyScale}
                      currency={usage.currency}
                    />
                  ),
                  meta: (
                    <span className="tabular-nums">
                      {t("platform.invoices30dDetail", {
                        recent: usage.finalizedInvoicesLast30DaysCount,
                        total: usage.totalInvoicesCount,
                        openShifts: usage.openCashierSessionsCount,
                      })}
                    </span>
                  ),
                },
              ]}
            />
          ) : null}

          {usage && !usage.businessDbReachable ? (
            <Alert variant="warning" role="status">
              <AlertTitle>{t("platform.businessDbUnreachableTitle")}</AlertTitle>
              <AlertDescription>{t("platform.businessDbUnreachableDesc")}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <SegmentedControl<"general" | "advanced">
              size="sm"
              ariaLabel={t("platform.shopDetailTitle")}
              value={activeTab}
              onChange={setActiveTab}
              options={[
                {
                  value: "general",
                  label: t("platform.tabOverview"),
                  testId: "tenant-detail-tab-general",
                },
                {
                  value: "advanced",
                  label: t("platform.tabAdvanced"),
                  testId: "tenant-detail-tab-advanced",
                },
              ]}
            />
          </div>

          {activeTab === "general" ? (
            <>
              {/* Shop Overview Summary */}
              <Card variant="worklist">
                <PlatformCardHeader ruled title={t("platform.shopProfileSummaryTitle")} />
                <CardContent className="p-4">
                  <DetailSummaryGrid>
                    <DetailField label={t("auth.domainCodeLabel")} value={tenant.domainCode} mono />
                    <DetailField
                      label={t("platform.colOwnerContact")}
                      value={
                        tenant.owner
                          ? `${tenant.owner.fullName} (${tenant.owner.email}${tenant.owner.phone ? ` · ${tenant.owner.phone}` : ""})`
                          : "—"
                      }
                    />
                    <DetailField
                      label={t("platform.currencyLabel")}
                      value={`${tenant.defaultCurrency} (${tenant.currencyScale}dp) · ${tenant.timezone}`}
                    />
                    <DetailField
                      label={t("platform.lastActivityLabel")}
                      value={
                        usage?.lastActivityAt
                          ? formatDisplayDateTime(usage.lastActivityAt, locale)
                          : t("platform.noActivityYet")
                      }
                    />
                  </DetailSummaryGrid>
                </CardContent>
              </Card>

              <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
                {/* Subscription Plan Assignment */}
                <Card variant="worklist" data-testid="platform-subscription-card">
                  <PlatformCardHeader
                    ruled
                    title={t("platform.subscriptionControlTitle")}
                    description={t("platform.subscriptionControlDesc")}
                  />
                  <CardContent className="space-y-3.5 p-4">
                    {subError ? (
                      <Alert variant="destructive" role="alert">
                        <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                        <AlertDescription>{subError}</AlertDescription>
                      </Alert>
                    ) : null}

                    <div className="grid gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="tenant-plan-select">{t("platform.planLabel")}</Label>
                        <Select
                          id="tenant-plan-select"
                          value={effectivePlanCode}
                          onChange={(event) => setSelectedPlanCode(event.target.value)}
                        >
                          {activePlans.map((plan) => (
                            <option key={plan.id} value={plan.code}>
                              {plan.name} ({formatMoneyDisplay(plan.monthlyPrice, 0, "MMK")})
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="tenant-sub-status">
                          {t("platform.subscriptionStatusLabel")}
                        </Label>
                        <Select
                          id="tenant-sub-status"
                          value={selectedSubStatus}
                          onChange={(event) =>
                            setSelectedSubStatus(event.target.value as SubscriptionStatusValue)
                          }
                        >
                          <option value="ACTIVE">{t("status.ACTIVE")}</option>
                          <option value="TRIAL">{t("status.TRIAL")}</option>
                          <option value="PAST_DUE">{t("status.PAST_DUE")}</option>
                          <option value="SUSPENDED">{t("status.SUSPENDED")}</option>
                          <option value="CANCELLED">{t("status.CANCELLED")}</option>
                        </Select>
                      </div>
                    </div>

                    {tenant.activeSubscription ? (
                      <div className="erp-type-caption rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-3 py-2 text-[var(--text-secondary)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={tenant.activeSubscription.billingCycle} size="sm" />
                          <span>
                            {tenant.activeSubscription.endsAt
                              ? t("platform.subscriptionEndsAtLabel", {
                                  date: formatDisplayDateTime(
                                    tenant.activeSubscription.endsAt,
                                    locale,
                                  ),
                                })
                              : t("platform.subscriptionNoExpiry")}
                          </span>
                          <span>
                            ·{" "}
                            {t("platform.subscriptionGraceLabel", {
                              days: tenant.activeSubscription.gracePeriodDays,
                            })}
                          </span>
                        </div>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={assignSubscriptionMutation.isPending}
                        onClick={() => assignSubscriptionMutation.mutate()}
                      >
                        {assignSubscriptionMutation.isPending
                          ? t("actions.saving")
                          : t("platform.updateSubscriptionButton")}
                      </Button>
                      <Button asChild type="button" size="sm" variant="outline">
                        <Link href={`/platform/billing?tenantId=${tenantId}`}>
                          <span>{t("platform.openShopBillingButton")}</span>
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Lifecycle Status Override */}
                <Card variant="worklist" data-testid="platform-lifecycle-card">
                  <PlatformCardHeader
                    ruled
                    title={t("platform.lifecycleControlTitle")}
                    description={t("platform.lifecycleControlDesc")}
                  />
                  <CardContent className="space-y-3.5 p-4">
                    {statusError ? (
                      <Alert variant="destructive" role="alert">
                        <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                        <AlertDescription>{statusError}</AlertDescription>
                      </Alert>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="tenant-status-select">{t("table.status")}</Label>
                        <Select
                          id="tenant-status-select"
                          value={effectiveStatus}
                          onChange={(event) =>
                            setNextStatus(event.target.value as TenantStatusValue)
                          }
                        >
                          <option value="ACTIVE">{t("status.ACTIVE")}</option>
                          <option value="TRIAL">{t("status.TRIAL")}</option>
                          <option value="PAST_DUE">{t("status.PAST_DUE")}</option>
                          <option value="SUSPENDED">{t("status.SUSPENDED")}</option>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="tenant-status-reason">
                          {t("platform.reasonOptionalLabel")}
                        </Label>
                        <Input
                          id="tenant-status-reason"
                          placeholder={t("platform.statusReasonPlaceholder")}
                          value={statusReason}
                          onChange={(event) => setStatusReason(event.target.value)}
                        />
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={updateStatusMutation.isPending}
                      onClick={() => updateStatusMutation.mutate()}
                    >
                      {updateStatusMutation.isPending
                        ? t("actions.saving")
                        : t("platform.updateStatusButton")}
                    </Button>
                  </CardContent>
                </Card>
              </div>

              {/* Owner Account Password Recovery */}
              <Card variant="worklist" data-testid="platform-owner-password-card">
                <PlatformCardHeader
                  ruled
                  title={t("platform.ownerPasswordRecoveryTitle")}
                  description={t("platform.ownerPasswordRecoveryDesc")}
                />
                <CardContent className="p-4">
                  <form
                    onSubmit={handleResetOwnerPassword}
                    className="grid gap-3 sm:grid-cols-2 sm:items-end"
                  >
                    {ownerResetError ? (
                      <Alert variant="destructive" role="alert" className="sm:col-span-2">
                        <AlertTitle>{t("users.passwordResetErrorTitle")}</AlertTitle>
                        <AlertDescription>{ownerResetError}</AlertDescription>
                      </Alert>
                    ) : null}

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="owner-reset-password">{t("users.newPasswordLabel")}</Label>
                        <button
                          type="button"
                          className="erp-type-caption inline-flex items-center gap-1 text-[var(--accent-interactive)] hover:underline"
                          onClick={() => setNewOwnerPassword(generateTemporaryOwnerPassword())}
                        >
                          <RefreshCw className="size-3" aria-hidden="true" />
                          <span>{t("platform.generatePasswordButton")}</span>
                        </button>
                      </div>
                      <Input
                        id="owner-reset-password"
                        type="text"
                        autoComplete="new-password"
                        minLength={10}
                        maxLength={128}
                        placeholder={t("users.newPasswordPlaceholder")}
                        className="font-mono"
                        value={newOwnerPassword}
                        onChange={(event) => {
                          setOwnerResetError(null);
                          setNewOwnerPassword(event.target.value);
                        }}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="owner-reset-reason">
                        {t("platform.reasonOptionalLabel")}
                      </Label>
                      <Input
                        id="owner-reset-reason"
                        placeholder={t("platform.ownerResetReasonPlaceholder")}
                        value={ownerResetReason}
                        onChange={(event) => setOwnerResetReason(event.target.value)}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={resetOwnerPasswordMutation.isPending}
                      >
                        {resetOwnerPasswordMutation.isPending
                          ? t("users.resettingPasswordButton")
                          : t("platform.resetOwnerPasswordButton")}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </>
          ) : (
            <>
              {/* Database Shard Routing Control */}
              <Card variant="worklist" data-testid="platform-database-card">
                <PlatformCardHeader
                  ruled
                  title={t("platform.databaseRoutingTitle")}
                  description={t("platform.databaseRoutingDesc")}
                />
                <CardContent className="space-y-3.5 p-4">
                  {dbError ? (
                    <Alert variant="destructive" role="alert">
                      <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                      <AlertDescription>{dbError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="tenant-db-key">{t("platform.colDbKey")}</Label>
                      <Select
                        id="tenant-db-key"
                        value={effectiveDbKey}
                        onChange={(event) => setSelectedDbKey(event.target.value)}
                      >
                        {configuredDbKeys.map((entry) => (
                          <option key={entry.dbKey} value={entry.dbKey}>
                            {entry.dbKey}
                            {entry.isDefault ? ` (${t("platform.defaultBadge")})` : ""}
                          </option>
                        ))}
                        {tenant.database &&
                        !configuredDbKeys.some((e) => e.dbKey === tenant.database?.dbKey) ? (
                          <option value={tenant.database.dbKey}>{tenant.database.dbKey}</option>
                        ) : null}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="tenant-db-status">{t("platform.dbRouteStatusLabel")}</Label>
                      <Select
                        id="tenant-db-status"
                        value={effectiveDbStatus}
                        onChange={(event) =>
                          setSelectedDbStatus(event.target.value as DatabaseStatusValue)
                        }
                      >
                        <option value="ACTIVE">{t("status.ACTIVE")}</option>
                        <option value="READ_ONLY">READ_ONLY</option>
                        <option value="SUSPENDED">{t("status.SUSPENDED")}</option>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="tenant-db-reason">{t("platform.reasonOptionalLabel")}</Label>
                      <Input
                        id="tenant-db-reason"
                        placeholder={t("platform.dbReasonPlaceholder")}
                        value={dbReason}
                        onChange={(event) => setDbReason(event.target.value)}
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={updateDatabaseMutation.isPending}
                    onClick={() => updateDatabaseMutation.mutate()}
                  >
                    {updateDatabaseMutation.isPending
                      ? t("actions.saving")
                      : t("platform.updateDatabaseButton")}
                  </Button>
                </CardContent>
              </Card>

              {/* Per-Tenant Platform Audit Logs */}
              <Card variant="worklist">
                <PlatformCardHeader
                  titleId="shop-audit-heading"
                  title={t("platform.shopAuditHistoryTitle")}
                />
                {auditLogsQuery.isLoading ? (
                  <div className="px-4 pb-4">
                    <TableSkeleton rows={4} columns={3} label={t("actions.loading")} />
                  </div>
                ) : (auditLogsQuery.data?.length ?? 0) === 0 ? (
                  <div className="px-4 pb-4">
                    <EmptyState
                      title={t("platform.noAuditLogsTitle")}
                      description={t("platform.noAuditLogsDesc")}
                    />
                  </div>
                ) : (
                  <ResponsiveTableWrapper
                    headingId="shop-audit-heading"
                    mode="stack"
                    flush
                    className="erp-table-edge"
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th scope="col">{t("platform.colTimestamp")}</th>
                          <th scope="col">{t("platform.colAction")}</th>
                          <th scope="col">{t("platform.colMetadata")}</th>
                          <th scope="col" className="max-lg:hidden">
                            {t("platform.colRequestId")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(auditLogsQuery.data ?? []).map((entry) => (
                          <tr key={entry.id}>
                            <td
                              data-label={t("platform.colTimestamp")}
                              className="whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                            >
                              {formatDisplayDateTime(entry.createdAt, locale)}
                            </td>
                            <td data-label={t("platform.colAction")} data-stack-primary>
                              <span className="grid gap-0.5">
                                <span className="text-[var(--text-primary)]">
                                  {humanizeAuditAction(entry.action)}
                                </span>
                                <span className="erp-type-caption font-mono whitespace-nowrap">
                                  {entry.action}
                                </span>
                              </span>
                            </td>
                            <td
                              data-label={t("platform.colMetadata")}
                              className="erp-type-caption max-w-[260px] truncate font-mono text-[var(--text-secondary)]"
                            >
                              {JSON.stringify(entry.metadata)}
                            </td>
                            <td
                              data-label={t("platform.colRequestId")}
                              className="erp-type-caption font-mono max-lg:hidden"
                            >
                              {entry.requestId}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
