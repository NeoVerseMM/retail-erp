"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Banknote,
  CalendarCheck2,
  ClipboardCheck,
  Clock,
  CreditCard,
  Plus,
  Settings2,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { GlassDateRangePicker } from "@/components/liquid-glass";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { CashMovementDialog } from "@/features/cash/cash-movement-dialog";
import { CashSessionCloseDialog } from "@/features/cash/cash-session-close-dialog";
import { CashSessionOpenDialog } from "@/features/cash/cash-session-open-dialog";
import { CashSetupTab } from "@/features/cash/cash-setup-tab";
import { DailyClosingTab } from "@/features/cash/daily-closing-tab";
import {
  buildCashMovementBreakdown,
  resolveCounterDrawerOccupancy,
  sumNetCashMovements,
  sumNonCashPaymentsTotal,
} from "@/features/cash/cash-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CashTab = "my-session" | "sessions" | "daily-closing" | "setup";
type SessionStatusFilter = "" | "OPEN" | "CLOSED" | "REVIEWED" | "REJECTED";
type CashierSessionDto = components["schemas"]["CashierSessionDto"];

export default function CashManagementPage() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={<TableSkeleton rows={6} columns={4} label={t("cash.loadingCashManagement")} />}
    >
      <CashManagementPageContent />
    </Suspense>
  );
}

function CashManagementPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { getMethodLabel } = useTenantPaymentMethods();
  const { pushToast } = useToast();

  const canOperate = hasPermission("cash.session.operate");
  const canViewAll = hasPermission("cash.session.view_all");
  const canReview = hasPermission("cash.session.review");
  const canDailyClosingRead =
    hasPermission("cash.closing.confirm") ||
    hasPermission("cash.closing.reopen") ||
    canViewAll ||
    hasPermission("reports.read");
  const canSetup = hasPermission("cash.settings.manage") || hasPermission("pos.terminals.manage");
  const hasAnyCashAccess = canOperate || canViewAll || canReview || canDailyClosingRead || canSetup;

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [tabOverride, setTabOverride] = useState<{
    readonly param: string | null;
    readonly tab: CashTab;
  } | null>(null);
  const rawTabParam = searchParams.get("tab");
  const requestedTab: CashTab | null =
    rawTabParam === "my-session" && canOperate
      ? "my-session"
      : rawTabParam === "sessions" && (canOperate || canViewAll || canReview)
        ? "sessions"
        : rawTabParam === "daily-closing" && canDailyClosingRead
          ? "daily-closing"
          : rawTabParam === "setup" && canSetup
            ? "setup"
            : null;
  const defaultTab: CashTab = canOperate
    ? "my-session"
    : canViewAll || canReview
      ? "sessions"
      : canDailyClosingRead
        ? "daily-closing"
        : "setup";
  const activeTab =
    tabOverride && tabOverride.param === rawTabParam
      ? tabOverride.tab
      : (requestedTab ?? defaultTab);

  function selectCashTab(nextTab: CashTab): void {
    setTabOverride({ param: rawTabParam, tab: nextTab });
  }

  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [openDialogOpen, setOpenDialogOpen] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);

  // Sessions & Review filters (initialized from URL search params)
  const [listBranchId, setListBranchId] = useState(() => searchParams.get("branchId") ?? "");
  const rawStatusParam = searchParams.get("status");
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>(() =>
    rawStatusParam === "OPEN" ||
    rawStatusParam === "CLOSED" ||
    rawStatusParam === "REVIEWED" ||
    rawStatusParam === "REJECTED"
      ? rawStatusParam
      : "",
  );
  const [fromDate, setFromDate] = useState(() => searchParams.get("fromDate") ?? "");
  const [toDate, setToDate] = useState(() => searchParams.get("toDate") ?? "");
  const [page, setPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  });
  const [selectedCashMovementId, setSelectedCashMovementId] = useState<string | null>(null);

  const listParams = new URLSearchParams();
  if (activeTab !== defaultTab || rawTabParam) {
    listParams.set("tab", activeTab);
  }
  if (activeTab === "sessions") {
    listParams.set("tab", "sessions");
    if (listBranchId) listParams.set("branchId", listBranchId);
    if (statusFilter) listParams.set("status", statusFilter);
    if (fromDate) listParams.set("fromDate", fromDate);
    if (toDate) listParams.set("toDate", toDate);
    if (page > 1) listParams.set("page", String(page));
  }
  const currentQueryString = listParams.toString();
  const currentReturnTo = buildReturnTo("/admin/cash", currentQueryString);
  const prevQueryRef = useRef(currentQueryString);

  useEffect(() => {
    // DailyClosingTab manages its own query params when active
    if (activeTab === "daily-closing") {
      prevQueryRef.current = currentQueryString;
      return;
    }
    if (prevQueryRef.current !== currentQueryString) {
      prevQueryRef.current = currentQueryString;
      router.replace(currentReturnTo, { scroll: false });
    }
  }, [activeTab, currentQueryString, currentReturnTo, router]);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: hasAnyCashAccess && hasPermission("branches.read"),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const effectiveBranchId =
    selectedBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";

  const currentQuery = useQuery({
    queryKey: ["cashier-session-current", effectiveBranchId, session?.cashDrawerId ?? null],
    enabled: (canOperate || canReview || canViewAll) && Boolean(effectiveBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/current", {
        params: {
          query: {
            branchId: effectiveBranchId,
            ...(session?.cashDrawerId ? { cashDrawerId: session.cashDrawerId } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.loadCurrentSessionError")));
      }
      return data;
    },
  });

  const currentSession: CashierSessionDto | null = currentQuery.data?.session ?? null;
  const pendingHandover = currentQuery.data?.pendingHandover ?? null;
  const cashPolicy = currentQuery.data?.cashPolicy;
  const pendingReviewCount = currentQuery.data?.pendingReviewCount ?? 0;
  const activeDrawerCount = currentQuery.data?.activeDrawerCount ?? 0;
  const isCashierOnlyView = canOperate && !canViewAll && !canReview;
  const showDrawerColumn = activeDrawerCount !== 1;
  const drawerOccupancy = resolveCounterDrawerOccupancy(
    currentQuery.data,
    session?.cashDrawerId ?? null,
  );

  const currentSummaryQuery = useQuery({
    queryKey: ["cashier-session-summary", currentSession?.id],
    enabled: Boolean(currentSession?.id),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/{id}/summary", {
        params: { path: { id: currentSession!.id } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.loadSessionSummaryError")));
      }
      return data;
    },
  });

  const sessionsListQuery = useQuery({
    queryKey: ["cashier-sessions", { listBranchId, statusFilter, fromDate, toDate, page }],
    enabled: hasAnyCashAccess && activeTab === "sessions",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions", {
        params: {
          query: {
            page,
            limit: 20,
            sortOrder: "desc",
            ...(listBranchId ? { branchId: listBranchId } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.loadSessionsError")));
      }
      return data;
    },
  });

  if (!hasAnyCashAccess) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("pages.cash.title")}
          subtitle={t("pages.cash.subtitle")}
        />
        <PermissionDeniedAlert permission="cash.session.operate or cash.session.view_all" />
      </div>
    );
  }

  const summary = currentSummaryQuery.data;
  const movBreakdown = summary
    ? buildCashMovementBreakdown(summary.movements, currencyScale)
    : null;
  const netMovementsStr = movBreakdown ? sumNetCashMovements(movBreakdown, currencyScale) : "0";
  const nonCashTotalStr = summary
    ? sumNonCashPaymentsTotal(summary.paymentsByMethod, currencyScale)
    : "0";

  const sessions = sessionsListQuery.data?.data ?? [];
  const sessionsMeta = sessionsListQuery.data?.meta;
  const inspectedCashMovement = selectedCashMovementId
    ? ((summary?.movements ?? []).find((mov) => mov.id === selectedCashMovementId) ?? null)
    : null;

  function invalidateCashQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
    void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
    void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
  }

  const showCashBranchFilter = branches.length > 1 && activeTab === "my-session";
  const showPosCounterLink = hasPermission("sales.create");

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={t("pages.cash.title")}
        subtitle={t("pages.cash.subtitle")}
        actions={
          showCashBranchFilter || showPosCounterLink ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {showCashBranchFilter ? (
                <FilterDropdown
                  ariaLabel={t("table.branch")}
                  testId="cash-active-branch-filter"
                  defaultValue={effectiveBranchId}
                  value={effectiveBranchId}
                  options={branches.map((b) => ({
                    value: b.id,
                    label: `${b.code} — ${b.name}`,
                  }))}
                  onChange={setSelectedBranchId}
                />
              ) : null}

              {showPosCounterLink ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  <Link href="/admin/pos" data-erp-control>
                    <ShoppingCart className="size-3.5" aria-hidden="true" />
                    <span>{t("actions.openPosCounter")}</span>
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {/* Module Tabs */}
      <div
        role="tablist"
        aria-label={t("pages.cash.title")}
        className="erp-tablist erp-tablist--wrap gap-y-1.5"
      >
        {canOperate ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-my-session"
            aria-selected={activeTab === "my-session"}
            onClick={() => selectCashTab("my-session")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <Wallet className="size-3.5" aria-hidden="true" />
            <span>{t("cash.tabMySession")}</span>
          </button>
        ) : null}

        {canOperate || canViewAll || canReview ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-sessions"
            aria-selected={activeTab === "sessions"}
            onClick={() => selectCashTab("sessions")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <ClipboardCheck className="size-3.5" aria-hidden="true" />
            <span>{isCashierOnlyView ? t("cash.tabMyShifts") : t("cash.tabSessionsReview")}</span>
            {canReview && pendingReviewCount > 0 ? (
              <span
                data-testid="cash-pending-review-badge"
                className="erp-type-caption rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 font-semibold text-[var(--status-warning-fg)] tabular-nums"
              >
                {pendingReviewCount}
              </span>
            ) : null}
          </button>
        ) : null}

        {canDailyClosingRead ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-daily-closing"
            aria-selected={activeTab === "daily-closing"}
            onClick={() => selectCashTab("daily-closing")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <CalendarCheck2 className="size-3.5" aria-hidden="true" />
            <span>{t("cash.tabDailyClosing")}</span>
          </button>
        ) : null}

        {canSetup ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-setup"
            aria-selected={activeTab === "setup"}
            onClick={() => selectCashTab("setup")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <Settings2 className="size-3.5" aria-hidden="true" />
            <span>{t("cash.tabCounterSetup")}</span>
          </button>
        ) : null}
      </div>

      {/* Tab 1: My Session */}
      {activeTab === "my-session" ? (
        currentQuery.isLoading ? (
          <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
        ) : currentQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.errorLoadingCurrentTitle")}</AlertTitle>
            <AlertDescription>{currentQuery.error.message}</AlertDescription>
          </Alert>
        ) : !currentSession ? (
          <div className="space-y-4">
            {drawerOccupancy.otherOpenSessions.length > 0 ? (
              <Alert variant="destructive" role="alert" data-testid="my-session-other-open-alert">
                <AlertTitle>{t("cash.drawerOpenByOtherTitle")}</AlertTitle>
                <AlertDescription className="space-y-1.5">
                  <ul className="erp-type-body space-y-1">
                    {drawerOccupancy.otherOpenSessions.map((openItem) => (
                      <li key={openItem.sessionId}>
                        <span className="font-mono font-semibold">{openItem.cashDrawerCode}</span> —{" "}
                        {openItem.cashDrawerName}:{" "}
                        <span className="font-mono font-semibold">{openItem.sessionNumber}</span> ·{" "}
                        {t("cash.openedByLabel")}{" "}
                        <span className="font-semibold">{openItem.cashierName}</span> (
                        {formatDisplayDateTime(openItem.openedAt, locale)})
                      </li>
                    ))}
                  </ul>
                  <p className="erp-type-body">{t("cash.drawerOpenByOtherDesc")}</p>
                </AlertDescription>
              </Alert>
            ) : null}

            {pendingHandover ? (
              <Alert data-testid="my-session-pending-handover-alert">
                <AlertTitle>{t("cash.pendingHandoverTitle")}</AlertTitle>
                <AlertDescription>
                  {pendingHandover.cashDrawerName}: {pendingHandover.sessionNumber} (
                  {pendingHandover.cashierName}) —{" "}
                  {formatDisplayDateTime(pendingHandover.closedAt, locale)}
                </AlertDescription>
              </Alert>
            ) : null}

            <Card>
              <CardContent className="py-8">
                {drawerOccupancy.state === "OCCUPIED_NO_FREE_DRAWER" ? (
                  <EmptyState
                    title={t("cash.drawerOpenByOtherTitle")}
                    description={t("cash.drawerOpenByOtherDesc")}
                    actionLabel={
                      canViewAll || canReview ? t("cash.manageOpenSessionsButton") : undefined
                    }
                    onAction={canViewAll || canReview ? () => selectCashTab("sessions") : undefined}
                  />
                ) : (
                  <EmptyState
                    title={t("cash.noOpenSessionTitle")}
                    description={t("cash.noOpenSessionDesc")}
                    actionLabel={t("cash.openSessionButton")}
                    onAction={() => setOpenDialogOpen(true)}
                  />
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Session Header & Action Buttons */}
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="erp-type-subsection-title font-mono font-bold">
                      {currentSession.sessionNumber}
                    </span>
                    <StatusBadge
                      status={currentSession.status}
                      label={localizeStatus(currentSession.status)}
                    />
                  </div>
                  <p className="erp-type-caption text-[var(--text-secondary)]">
                    {t("cash.activeSessionOpenedMeta", {
                      drawerCode: currentSession.cashDrawerCode,
                      drawerName: currentSession.cashDrawerName,
                      openedAt: formatDisplayDateTime(currentSession.openedAt, locale),
                      businessDate: currentSession.businessDate,
                    })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="cash-record-movement-button"
                    onClick={() => setMovementDialogOpen(true)}
                    className="erp-touch-primary gap-1.5"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>{t("cash.cashMovementButton")}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="cash-close-handover-button"
                    onClick={() => setCloseDialogOpen(true)}
                    className="erp-touch-primary gap-1.5"
                  >
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>{t("cash.closeHandoverButton")}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <MetricStrip
              ariaLabel={t("cash.activeSessionSummaryAria")}
              items={[
                {
                  id: "cash-opening-float",
                  label: t("table.openingFloat"),
                  value: formatMoneyDisplay(currentSession.openingFloat, currencyScale, currency),
                  detail: t("cash.openingFloatDetail"),
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "cash-expected-drawer",
                  label: t("cash.expectedCashLabel"),
                  value:
                    summary?.blindCountActive || summary?.expectedCash === null
                      ? t("cash.blindCountHiddenValue")
                      : formatMoneyDisplay(
                          summary?.expectedCash ?? currentSession.openingFloat,
                          currencyScale,
                          currency,
                        ),
                  detail:
                    summary?.blindCountActive || summary?.expectedCash === null
                      ? t("cash.blindCountMetricDetail")
                      : t("cash.expectedCashDetail"),
                  icon: <Wallet className="size-4" />,
                },
                {
                  id: "cash-net-movements",
                  label: t("cash.cashInOutLabel"),
                  value: netMovementsStr,
                  detail: t("cash.drawerEntriesCount", {
                    count: summary?.movements.length ?? 0,
                  }),
                  icon: <ArrowLeftRight className="size-4" />,
                },
                {
                  id: "cash-noncash-total",
                  label: t("cash.nonCashTotalLabel"),
                  value: formatMoneyDisplay(nonCashTotalStr, currencyScale, currency),
                  detail: t("cash.nonCashTotalDetail"),
                  tone: "success",
                  icon: <CreditCard className="size-4" />,
                },
              ]}
            />

            <div className="grid gap-4 lg:grid-cols-12">
              <Card variant="worklist" className="lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle>{t("cash.movementsTitle")}</CardTitle>
                  <CardDescription>{t("cash.movementsDesc")}</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {currentSummaryQuery.isLoading ? (
                    <div className="p-4">
                      <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
                    </div>
                  ) : (summary?.movements ?? []).length === 0 ? (
                    <div className="p-4">
                      <EmptyState title={t("emptyStates.noRecords")} />
                    </div>
                  ) : (
                    <>
                      <h3 id="my-session-movements-heading" className="sr-only">
                        {t("cash.movementsTitle")}
                      </h3>
                      <ResponsiveTableWrapper
                        headingId="my-session-movements-heading"
                        mode="stack"
                        flush
                      >
                        <table className="responsive-table">
                          <thead>
                            <tr>
                              <th>{t("cash.colTime")}</th>
                              <th>{t("table.type")}</th>
                              <th>{t("cash.colReasonSource")}</th>
                              <th className="text-end">{t("table.amount")}</th>
                              <th className="w-8" aria-label={t("actions.viewDetails")} />
                            </tr>
                          </thead>
                          <tbody>
                            {(summary?.movements ?? []).map((mov) => (
                              <tr
                                key={mov.id}
                                className="erp-row-clickable"
                                data-selected={
                                  selectedCashMovementId === mov.id ? "true" : undefined
                                }
                                onClick={(event) => {
                                  if (!isInteractiveRowTarget(event.target)) {
                                    setSelectedCashMovementId(mov.id);
                                  }
                                }}
                              >
                                <td
                                  data-label={t("cash.colTime")}
                                  className="whitespace-nowrap text-[var(--text-secondary)]"
                                >
                                  {formatDisplayDateTime(mov.occurredAt, locale)}
                                </td>
                                <td data-label={t("table.type")} data-stack-primary>
                                  <StatusBadge
                                    status={mov.movementType}
                                    label={localizeStatus(mov.movementType)}
                                  />
                                </td>
                                <td
                                  data-label={t("cash.colReasonSource")}
                                  className="max-w-[180px] text-[var(--text-secondary)]"
                                >
                                  <span className="erp-cell-clamp">
                                    {mov.reason ?? localizeStatus(mov.sourceType)}
                                  </span>
                                </td>
                                <td
                                  data-label={t("table.amount")}
                                  className={`text-end font-semibold whitespace-nowrap ${
                                    mov.direction === "IN"
                                      ? "text-[var(--status-success-fg)]"
                                      : "text-[var(--status-danger-fg)]"
                                  }`}
                                >
                                  {mov.direction === "IN" ? "+" : "-"}
                                  {formatMoneyDisplay(mov.amount, currencyScale, currency)}
                                </td>
                                <RowChevronCell
                                  label={`${t("actions.viewDetails")}: ${localizeStatus(mov.movementType)}`}
                                  onOpen={() => setSelectedCashMovementId(mov.id)}
                                  dataLabel={t("actions.viewDetails")}
                                />
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </ResponsiveTableWrapper>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader className="pb-2">
                  <CardTitle>{t("cash.nonCashBreakdownTitle")}</CardTitle>
                  <CardDescription>{t("cash.nonCashNote")}</CardDescription>
                </CardHeader>
                <CardContent className="erp-type-body space-y-2.5">
                  {(summary?.paymentsByMethod ?? []).length === 0 ? (
                    <p className="text-[var(--text-muted)]">{t("cash.noPaymentsPosted")}</p>
                  ) : (
                    (summary?.paymentsByMethod ?? []).map((pm) => (
                      <div
                        key={pm.paymentMethod}
                        className="erp-surface-subtle flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
                      >
                        <div>
                          <p className="erp-type-body-strong">{getMethodLabel(pm.paymentMethod)}</p>
                          <p className="erp-type-caption">
                            {t("common.receiptsCount", { count: pm.count })}
                          </p>
                        </div>
                        <span className="erp-type-financial-amount">
                          {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                        </span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )
      ) : null}

      {/* Tab 2: Sessions & Review */}
      {activeTab === "sessions" ? (
        <Card variant="worklist">
          <FilterToolbar
            embedded
            summaryText={t("common.sessionsCount", {
              count: sessionsMeta?.totalItems ?? sessions.length,
            })}
            filters={
              <div className="flex flex-wrap items-center gap-2">
                {canReview && pendingReviewCount > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={statusFilter === "CLOSED" ? "default" : "outline"}
                    data-testid="cash-needs-review-chip"
                    onClick={() => {
                      setStatusFilter(statusFilter === "CLOSED" ? "" : "CLOSED");
                      setPage(1);
                    }}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {t("cash.pendingReviewChip", { count: pendingReviewCount })}
                  </Button>
                ) : null}

                <FilterDropdown<"" | "OPEN" | "CLOSED" | "REVIEWED" | "REJECTED">
                  ariaLabel={t("table.status")}
                  testId="cash-sessions-status-filter"
                  value={statusFilter}
                  options={[
                    { value: "", label: t("filters.allStatuses") },
                    { value: "OPEN", label: localizeStatus("OPEN") },
                    { value: "CLOSED", label: localizeStatus("CLOSED") },
                    { value: "REVIEWED", label: localizeStatus("REVIEWED") },
                    { value: "REJECTED", label: localizeStatus("REJECTED") },
                  ]}
                  onChange={(nextStatus) => {
                    setStatusFilter(nextStatus);
                    setPage(1);
                  }}
                />

                {branches.length > 1 ? (
                  <FilterDropdown
                    id="filter-sess-branch"
                    ariaLabel={t("table.branch")}
                    testId="cash-sessions-branch-filter"
                    value={listBranchId}
                    options={[
                      { value: "", label: t("common.allBranches") },
                      ...branches.map((b) => ({
                        value: b.id,
                        label: `${b.code} — ${b.name}`,
                      })),
                    ]}
                    onChange={(nextBranchId) => {
                      setListBranchId(nextBranchId);
                      setPage(1);
                    }}
                  />
                ) : null}

                <GlassDateRangePicker
                  ariaLabel={t("dashboard.dateRangeAriaLabel")}
                  fromDate={fromDate}
                  toDate={toDate}
                  onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                    setFromDate(nextFrom);
                    setToDate(nextTo);
                    setPage(1);
                  }}
                />
              </div>
            }
          />

          <CardContent className="p-0">
            <h2 id="cash-sessions-list-heading" className="sr-only">
              {t("cash.tabSessionsReview")}
            </h2>
            {sessionsListQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />
              </div>
            ) : sessionsListQuery.isError ? (
              <div className="p-4">
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("cash.errorLoadingSessionsTitle")}</AlertTitle>
                  <AlertDescription>{sessionsListQuery.error.message}</AlertDescription>
                </Alert>
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t("emptyStates.noRecords")} />
              </div>
            ) : (
              <>
                <ResponsiveTableWrapper
                  headingId="cash-sessions-list-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.sessionNumber")}</th>
                        <th>{t("table.cashier")}</th>
                        {showDrawerColumn ? <th>{t("table.drawer")}</th> : null}
                        <th>{t("table.date")}</th>
                        <th>{t("table.status")}</th>
                        <th className="text-end">{t("table.openingFloat")}</th>
                        <th className="text-end">{t("cash.expectedCashLabel")}</th>
                        <th className="text-end">{t("cash.actualCashLabel")}</th>
                        <th className="text-end">{t("cash.varianceLabel")}</th>
                        <th className="w-8" aria-label={t("actions.viewDetails")} />
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((row) => {
                        const cashVariance = row.cashVariance ?? null;
                        const expectedClosingCash = row.expectedClosingCash ?? null;
                        const actualClosingCash = row.actualClosingCash ?? null;
                        const hasVar =
                          cashVariance !== null && compareDecimal(cashVariance, "0") !== 0;
                        const sessionDetailHref = appendReturnTo(
                          `/admin/cash/sessions/${row.id}`,
                          currentReturnTo,
                        );
                        return (
                          <tr
                            key={row.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (!isInteractiveRowTarget(event.target)) {
                                router.push(sessionDetailHref);
                              }
                            }}
                          >
                            <td
                              data-label={t("table.sessionNumber")}
                              data-stack-primary
                              className="font-mono font-semibold whitespace-nowrap"
                            >
                              {row.sessionNumber}
                            </td>
                            <td data-label={t("table.cashier")}>{row.cashierName}</td>
                            {showDrawerColumn ? (
                              <td data-label={t("table.drawer")}>{row.cashDrawerName}</td>
                            ) : null}
                            <td data-label={t("table.date")} className="whitespace-nowrap">
                              {row.businessDate}
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={row.status} label={localizeStatus(row.status)} />
                            </td>
                            <td
                              data-label={t("table.openingFloat")}
                              className="text-end whitespace-nowrap"
                            >
                              {formatMoneyDisplay(row.openingFloat, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("cash.expectedCashLabel")}
                              className="text-end whitespace-nowrap"
                            >
                              {expectedClosingCash !== null
                                ? formatMoneyDisplay(expectedClosingCash, currencyScale, currency)
                                : "—"}
                            </td>
                            <td
                              data-label={t("cash.actualCashLabel")}
                              className="text-end whitespace-nowrap"
                            >
                              {actualClosingCash !== null
                                ? formatMoneyDisplay(actualClosingCash, currencyScale, currency)
                                : "—"}
                            </td>
                            <td
                              data-label={t("cash.varianceLabel")}
                              className={`text-end font-semibold whitespace-nowrap ${
                                cashVariance === null
                                  ? "text-[var(--text-muted)]"
                                  : hasVar
                                    ? compareDecimal(cashVariance, "0") < 0
                                      ? "text-[var(--status-danger-fg)]"
                                      : "text-[var(--status-warning-fg)]"
                                    : "text-[var(--status-success-fg)]"
                              }`}
                            >
                              {cashVariance !== null
                                ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                                : "—"}
                            </td>
                            <RowChevronCell
                              testId={`inspect-session-${row.id}`}
                              label={`${t("actions.viewDetails")}: ${row.sessionNumber}`}
                              href={sessionDetailHref}
                              dataLabel={t("actions.viewDetails")}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {sessionsMeta && sessionsMeta.totalPages > 1 ? (
                  <div className="erp-type-caption flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                    <span>
                      {t("pagination.pageOfTotal", {
                        page: sessionsMeta.page,
                        totalPages: sessionsMeta.totalPages,
                      })}
                    </span>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!sessionsMeta.hasPreviousPage}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("pagination.previous")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!sessionsMeta.hasNextPage}
                        onClick={() => setPage((p) => p + 1)}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("pagination.next")}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Tab 3: Daily Closing */}
      {activeTab === "daily-closing" ? <DailyClosingTab branches={branches} /> : null}

      {/* Tab 4: Counter Setup */}
      {activeTab === "setup" ? <CashSetupTab /> : null}

      {/* Dialogs */}
      <CashSessionOpenDialog
        open={openDialogOpen}
        branchId={effectiveBranchId}
        fixedDrawerId={session?.cashDrawerId ?? null}
        initialPendingHandover={pendingHandover}
        onClose={() => setOpenDialogOpen(false)}
        onOpened={(opened) => {
          setOpenDialogOpen(false);
          pushToast({
            title: t("cash.toastOpenedSession", {
              sessionNumber: opened.sessionNumber,
              amount: formatMoneyDisplay(opened.openingFloat, currencyScale, currency),
            }),
            variant: "success",
          });
          invalidateCashQueries();
        }}
      />

      <CashSessionCloseDialog
        open={closeDialogOpen}
        sessionId={currentSession?.id ?? null}
        defaultCloseReason={cashPolicy?.defaultCloseReason ?? "END_OF_DAY"}
        onClose={() => setCloseDialogOpen(false)}
        onClosed={(closed) => {
          setCloseDialogOpen(false);
          pushToast({
            title: t("cash.toastClosedSession", {
              sessionNumber: closed.sessionNumber,
            }),
            variant: "success",
          });
          invalidateCashQueries();
        }}
      />

      <CashMovementDialog
        open={movementDialogOpen}
        sessionId={currentSession?.id ?? null}
        branchId={currentSession?.branchId ?? effectiveBranchId}
        onClose={() => setMovementDialogOpen(false)}
        onRecorded={(updated) => {
          setMovementDialogOpen(false);
          pushToast({
            title:
              typeof updated.expectedCash === "string"
                ? t("cash.toastUpdatedDrawerBalance", {
                    amount: formatMoneyDisplay(updated.expectedCash, currencyScale, currency),
                  })
                : t("cash.toastCashMovementSaved"),
            variant: "success",
          });
          invalidateCashQueries();
        }}
      />

      <ModalDialog
        open={Boolean(inspectedCashMovement)}
        onClose={() => setSelectedCashMovementId(null)}
        title={
          inspectedCashMovement
            ? localizeStatus(inspectedCashMovement.movementType)
            : t("common.recordDetails")
        }
        description={
          inspectedCashMovement
            ? formatDisplayDateTime(inspectedCashMovement.occurredAt, locale)
            : undefined
        }
        testId="cash-movement-detail-modal"
        maxWidthClassName="max-w-lg"
      >
        {inspectedCashMovement ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("table.type")}
                value={<StatusBadge status={inspectedCashMovement.movementType} />}
              />
              <DetailField
                label={t("cash.colTime")}
                value={formatDisplayDateTime(inspectedCashMovement.occurredAt, locale)}
              />
              <DetailField
                label={t("table.amount")}
                value={`${inspectedCashMovement.direction === "IN" ? "+" : "-"}${formatMoneyDisplay(
                  inspectedCashMovement.amount,
                  currencyScale,
                  currency,
                )}`}
              />
              <DetailField
                label={t("table.reference")}
                value={localizeStatus(inspectedCashMovement.sourceType)}
              />
              {inspectedCashMovement.reason ? (
                <DetailField
                  label={t("cash.colReasonSource")}
                  value={inspectedCashMovement.reason}
                  fullWidth
                />
              ) : null}
            </DetailSummaryGrid>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedCashMovementId(null)}
                className="min-h-[max(1.75rem,var(--target-size))]"
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
