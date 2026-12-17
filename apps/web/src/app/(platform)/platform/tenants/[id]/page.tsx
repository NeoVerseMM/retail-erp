"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CreditCard, Database, Lock, RefreshCw, ShieldAlert, Users } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  computeQuotaPercent,
  generateTemporaryOwnerPassword,
} from "@/features/platform/platform-helpers";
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

  return (
    <div className="space-y-4" data-testid="platform-tenant-detail-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
        title={tenant ? tenant.name : t("platform.shopDetailTitle")}
        subtitle={tenant ? `${tenant.domainCode} · ${tenant.slug}` : undefined}
        badge={
          tenant ? (
            <>
              <StatusBadge status={tenant.status} size="md" />
              {tenant.database ? (
                <StatusBadge
                  status={tenant.database.status}
                  label={`${tenant.database.dbKey} (${tenant.database.status})`}
                />
              ) : null}
            </>
          ) : undefined
        }
        backHref="/platform/tenants"
        backLabel={t("platform.backToShopsLabel")}
        breadcrumbs={[
          { label: t("platform.navTenants"), href: "/platform/tenants" },
          { label: tenant ? tenant.name : t("platform.shopDetailTitle") },
        ]}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void tenantQuery.refetch();
              void usageQuery.refetch();
              void auditLogsQuery.refetch();
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>{t("actions.refresh")}</span>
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
            <MetricStrip
              ariaLabel={t("platform.usageTelemetryHeading")}
              items={[
                {
                  label: t("platform.usageStaffSeats"),
                  value: usage.planMaxUsers
                    ? `${usage.activeUsersCount + usage.invitedUsersCount} / ${usage.planMaxUsers}`
                    : String(usage.activeUsersCount),
                  detail:
                    userQuotaPct !== null
                      ? t("platform.quotaUtilizationPct", { pct: userQuotaPct })
                      : t("platform.suspendedUsersCount", { count: usage.suspendedUsersCount }),
                  tone:
                    userQuotaPct !== null && userQuotaPct >= 90
                      ? "warning"
                      : usage.planMaxUsers === null
                        ? "danger"
                        : "neutral",
                },
                {
                  label: t("platform.usageBranches"),
                  value: usage.planMaxBranches
                    ? `${usage.activeBranchesCount} / ${usage.planMaxBranches}`
                    : String(usage.activeBranchesCount),
                  detail:
                    branchQuotaPct !== null
                      ? t("platform.quotaUtilizationPct", { pct: branchQuotaPct })
                      : t("platform.totalBranchesCount", { count: usage.totalBranchesCount }),
                  tone: branchQuotaPct !== null && branchQuotaPct >= 90 ? "warning" : "neutral",
                },
                {
                  label: t("platform.usageCatalogAndCustomers"),
                  value: `${usage.activeProductsCount} / ${usage.activeCustomersCount}`,
                  detail: t("platform.productsAndCustomersDetail"),
                  tone: "accent",
                },
                {
                  label: t("platform.usageSales30d"),
                  value: formatMoneyDisplay(
                    usage.grossSalesLast30Days,
                    usage.currencyScale,
                    usage.currency,
                  ),
                  detail: t("platform.invoices30dDetail", {
                    recent: usage.finalizedInvoicesLast30DaysCount,
                    total: usage.totalInvoicesCount,
                    openShifts: usage.openCashierSessionsCount,
                  }),
                  tone: "success",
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

          {/* Shop Overview Summary */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>{t("platform.shopProfileSummaryTitle")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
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

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Subscription Plan Assignment */}
            <Card data-testid="platform-subscription-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("platform.subscriptionControlTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.subscriptionControlDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {subError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                    <AlertDescription>{subError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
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
                  <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40 px-3 py-2 text-xs text-[var(--text-secondary)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={tenant.activeSubscription.billingCycle} size="sm" />
                      <span>
                        {tenant.activeSubscription.endsAt
                          ? t("platform.subscriptionEndsAtLabel", {
                              date: formatDisplayDateTime(tenant.activeSubscription.endsAt, locale),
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
            <Card data-testid="platform-lifecycle-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldAlert
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("platform.lifecycleControlTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.lifecycleControlDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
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
                      onChange={(event) => setNextStatus(event.target.value as TenantStatusValue)}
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

            {/* Database Shard Routing Control (Phase 4) */}
            <Card data-testid="platform-database-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("platform.databaseRoutingTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.databaseRoutingDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {dbError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("errors.operationFailed")}</AlertTitle>
                    <AlertDescription>{dbError}</AlertDescription>
                  </Alert>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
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

            {/* Owner Account Password Recovery (P0-3) */}
            <Card data-testid="platform-owner-password-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                  <span>{t("platform.ownerPasswordRecoveryTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.ownerPasswordRecoveryDesc")}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleResetOwnerPassword} className="space-y-3">
                  {ownerResetError ? (
                    <Alert variant="destructive" role="alert">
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
                    <Label htmlFor="owner-reset-reason">{t("platform.reasonOptionalLabel")}</Label>
                    <Input
                      id="owner-reset-reason"
                      placeholder={t("platform.ownerResetReasonPlaceholder")}
                      value={ownerResetReason}
                      onChange={(event) => setOwnerResetReason(event.target.value)}
                    />
                  </div>

                  <Button type="submit" size="sm" disabled={resetOwnerPasswordMutation.isPending}>
                    {resetOwnerPasswordMutation.isPending
                      ? t("users.resettingPasswordButton")
                      : t("platform.resetOwnerPasswordButton")}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Per-Tenant Platform Audit Logs */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>{t("platform.shopAuditHistoryTitle")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {auditLogsQuery.isLoading ? (
                <TableSkeleton rows={4} columns={3} label={t("actions.loading")} />
              ) : (auditLogsQuery.data?.length ?? 0) === 0 ? (
                <EmptyState
                  title={t("platform.noAuditLogsTitle")}
                  description={t("platform.noAuditLogsDesc")}
                />
              ) : (
                <ResponsiveTableWrapper headingId="shop-audit-heading" mode="stack" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("platform.colTimestamp")}</th>
                        <th>{t("platform.colAction")}</th>
                        <th>{t("platform.colMetadata")}</th>
                        <th>{t("platform.colRequestId")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(auditLogsQuery.data ?? []).map((entry) => (
                        <tr key={entry.id}>
                          <td
                            data-label={t("platform.colTimestamp")}
                            data-stack-primary
                            className="tabular-nums"
                          >
                            {formatDisplayDateTime(entry.createdAt, locale)}
                          </td>
                          <td data-label={t("platform.colAction")} className="font-mono text-xs">
                            {entry.action}
                          </td>
                          <td
                            data-label={t("platform.colMetadata")}
                            className="max-w-[360px] truncate font-mono text-xs text-[var(--text-secondary)]"
                          >
                            {JSON.stringify(entry.metadata)}
                          </td>
                          <td
                            data-label={t("platform.colRequestId")}
                            className="font-mono text-xs text-[var(--text-muted)]"
                          >
                            {entry.requestId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
