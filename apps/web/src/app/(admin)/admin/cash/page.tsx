"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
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
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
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
import { SessionDetailDrawer } from "@/features/cash/session-detail-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CashTab = "my-session" | "sessions" | "daily-closing" | "setup";
type SessionStatusFilter = "" | "OPEN" | "CLOSED" | "REVIEWED" | "REJECTED";
type CashierSessionDto = components["schemas"]["CashierSessionDto"];

export default function CashManagementPage() {
  const { t } = useI18n();
  return (
    <Suspense
      fallback={<TableSkeleton rows={6} columns={4} label={t.modules.cash.loadingCashManagement} />}
    >
      <CashManagementPageContent />
    </Suspense>
  );
}

function CashManagementPageContent() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const c = t.cash;
  const cm = t.modules.cash;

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

  const [tabOverride, setTabOverride] = useState<CashTab | null>(null);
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
  const activeTab = tabOverride ?? requestedTab ?? defaultTab;

  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [openDialogOpen, setOpenDialogOpen] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);

  // Sessions & Review filters
  const [listBranchId, setListBranchId] = useState("");
  const [statusFilter, setStatusFilter] = useState<SessionStatusFilter>("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const [inspectSessionId, setInspectSessionId] = useState<string | null>(null);
  const [selectedCashMovementId, setSelectedCashMovementId] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: hasAnyCashAccess && hasPermission("branches.read"),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cm.loadBranchesError));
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
    enabled: canOperate && Boolean(effectiveBranchId),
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
        throw new Error(extractApiErrorMessage(error, cm.loadCurrentSessionError));
      }
      return data;
    },
  });

  const currentSession: CashierSessionDto | null = currentQuery.data?.session ?? null;
  const pendingHandover = currentQuery.data?.pendingHandover ?? null;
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
        throw new Error(extractApiErrorMessage(error, cm.loadSessionSummaryError));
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
        throw new Error(extractApiErrorMessage(error, cm.loadSessionsError));
      }
      return data;
    },
  });

  if (!hasAnyCashAccess) {
    return <PermissionDeniedAlert permission="cash.session.operate or cash.session.view_all" />;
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

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t.domains.sales}
        title={t.pages.cash.title}
        subtitle={t.pages.cash.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {branches.length > 1 && activeTab === "my-session" ? (
              <Select
                aria-label={t.pos.branchSelector}
                value={effectiveBranchId}
                onChange={(event) => setSelectedBranchId(event.target.value)}
                className="h-7 min-h-7 w-40 text-xs"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            ) : null}

            {hasPermission("sales.create") ? (
              <Link
                href="/admin/pos"
                className="inline-flex min-h-7 items-center gap-1.5 rounded-[var(--radius-button)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
              >
                <ShoppingCart className="size-3.5" aria-hidden="true" />
                <span>{c.openPosButton}</span>
              </Link>
            ) : null}
          </div>
        }
      />

      {/* Module Tabs */}
      <div role="tablist" aria-label={t.pages.cash.title} className="erp-tablist">
        {canOperate ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-my-session"
            aria-selected={activeTab === "my-session"}
            onClick={() => setTabOverride("my-session")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <Wallet className="size-3.5" aria-hidden="true" />
            <span>{c.tabMySession}</span>
          </button>
        ) : null}

        {canOperate || canViewAll || canReview ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-sessions"
            aria-selected={activeTab === "sessions"}
            onClick={() => setTabOverride("sessions")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <ClipboardCheck className="size-3.5" aria-hidden="true" />
            <span>{c.tabSessionsReview}</span>
          </button>
        ) : null}

        {canDailyClosingRead ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-daily-closing"
            aria-selected={activeTab === "daily-closing"}
            onClick={() => setTabOverride("daily-closing")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <CalendarCheck2 className="size-3.5" aria-hidden="true" />
            <span>{c.tabDailyClosing}</span>
          </button>
        ) : null}

        {canSetup ? (
          <button
            type="button"
            role="tab"
            data-testid="cash-tab-setup"
            aria-selected={activeTab === "setup"}
            onClick={() => setTabOverride("setup")}
            className="erp-tab inline-flex items-center gap-1.5"
          >
            <Settings2 className="size-3.5" aria-hidden="true" />
            <span>{c.tabCounterSetup}</span>
          </button>
        ) : null}
      </div>

      {/* Tab 1: My Session */}
      {activeTab === "my-session" ? (
        currentQuery.isLoading ? (
          <TableSkeleton rows={4} columns={4} label={t.actions.loading} />
        ) : currentQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{cm.errorLoadingCurrentTitle}</AlertTitle>
            <AlertDescription>{currentQuery.error.message}</AlertDescription>
          </Alert>
        ) : !currentSession ? (
          <div className="space-y-4">
            {drawerOccupancy.otherOpenSessions.length > 0 ? (
              <Alert variant="destructive" role="alert" data-testid="my-session-other-open-alert">
                <AlertTriangle className="size-4" aria-hidden="true" />
                <AlertTitle>{c.drawerOpenByOtherTitle}</AlertTitle>
                <AlertDescription className="space-y-1.5">
                  <ul className="space-y-1 text-xs">
                    {drawerOccupancy.otherOpenSessions.map((openItem) => (
                      <li key={openItem.sessionId}>
                        <span className="font-mono font-semibold">{openItem.cashDrawerCode}</span> —{" "}
                        {openItem.cashDrawerName}:{" "}
                        <span className="font-mono font-semibold">{openItem.sessionNumber}</span> ·{" "}
                        {cm.openedByLabel}{" "}
                        <span className="font-semibold">{openItem.cashierName}</span> (
                        {formatDisplayDateTime(openItem.openedAt, locale)})
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs">{c.drawerOpenByOtherDesc}</p>
                </AlertDescription>
              </Alert>
            ) : null}

            {pendingHandover ? (
              <Alert data-testid="my-session-pending-handover-alert">
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                <AlertTitle>{c.pendingHandoverTitle}</AlertTitle>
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
                    title={c.drawerOpenByOtherTitle}
                    description={c.drawerOpenByOtherDesc}
                    actionLabel={canViewAll || canReview ? c.manageOpenSessionsButton : undefined}
                    onAction={
                      canViewAll || canReview ? () => setTabOverride("sessions") : undefined
                    }
                  />
                ) : (
                  <EmptyState
                    title={c.noOpenSessionTitle}
                    description={c.noOpenSessionDesc}
                    actionLabel={c.openSessionButton}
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
                    <span className="font-mono text-sm font-bold text-[var(--text-primary)]">
                      {currentSession.sessionNumber}
                    </span>
                    <StatusBadge
                      status={currentSession.status}
                      label={localizeStatus(currentSession.status)}
                    />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {formatMessage(cm.activeSessionOpenedMeta, {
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
                    <span>{c.cashMovementButton}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="cash-close-handover-button"
                    onClick={() => setCloseDialogOpen(true)}
                    className="erp-touch-primary gap-1.5"
                  >
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>{c.closeHandoverButton}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            <MetricStrip
              ariaLabel={cm.activeSessionSummaryAria}
              items={[
                {
                  id: "cash-opening-float",
                  label: c.openingFloatLabel,
                  value: formatMoneyDisplay(currentSession.openingFloat, currencyScale, currency),
                  detail: cm.openingFloatDetail,
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "cash-expected-drawer",
                  label: c.expectedCashLabel,
                  value: formatMoneyDisplay(
                    summary?.expectedCash ?? currentSession.openingFloat,
                    currencyScale,
                    currency,
                  ),
                  detail: cm.expectedCashDetail,
                  tone: "accent",
                  icon: <Wallet className="size-4" />,
                },
                {
                  id: "cash-net-movements",
                  label: c.cashInOutLabel,
                  value: netMovementsStr,
                  detail: formatMessage(cm.drawerEntriesCount, {
                    count: summary?.movements.length ?? 0,
                  }),
                  icon: <ArrowLeftRight className="size-4" />,
                },
                {
                  id: "cash-noncash-total",
                  label: c.nonCashTotalLabel,
                  value: formatMoneyDisplay(nonCashTotalStr, currencyScale, currency),
                  detail: cm.nonCashTotalDetail,
                  tone: "success",
                  icon: <CreditCard className="size-4" />,
                },
              ]}
            />

            <div className="grid gap-4 lg:grid-cols-12">
              <Card variant="worklist" className="lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">{c.movementsTitle}</CardTitle>
                  <CardDescription>{cm.movementsDesc}</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  {currentSummaryQuery.isLoading ? (
                    <div className="p-4">
                      <TableSkeleton rows={4} columns={4} label={t.actions.loading} />
                    </div>
                  ) : (summary?.movements ?? []).length === 0 ? (
                    <div className="p-4">
                      <EmptyState title={t.emptyStates.noRecords} />
                    </div>
                  ) : (
                    <>
                      <h3 id="my-session-movements-heading" className="sr-only">
                        {c.movementsTitle}
                      </h3>
                      <ResponsiveTableWrapper
                        headingId="my-session-movements-heading"
                        mode="scroll"
                        flush
                      >
                        <table className="responsive-table">
                          <thead>
                            <tr>
                              <th>{cm.colTime}</th>
                              <th>{cm.colType}</th>
                              <th>{cm.colReasonSource}</th>
                              <th className="text-end">{t.table.amount}</th>
                              <th className="w-8" aria-label={t.actions.viewDetails} />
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
                                <td className="text-xs whitespace-nowrap text-[var(--text-secondary)]">
                                  {formatDisplayDateTime(mov.occurredAt, locale)}
                                </td>
                                <td>
                                  <StatusBadge
                                    status={mov.movementType}
                                    label={localizeStatus(mov.movementType)}
                                  />
                                </td>
                                <td className="max-w-[180px] text-xs text-[var(--text-secondary)]">
                                  <span className="erp-cell-clamp">
                                    {mov.reason ?? mov.sourceType}
                                  </span>
                                </td>
                                <td
                                  className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                                    mov.direction === "IN"
                                      ? "text-[var(--status-success-fg)]"
                                      : "text-[var(--status-danger-fg)]"
                                  }`}
                                >
                                  {mov.direction === "IN" ? "+" : "-"}
                                  {formatMoneyDisplay(mov.amount, currencyScale, currency)}
                                </td>
                                <RowChevronCell
                                  label={`${t.actions.viewDetails}: ${localizeStatus(mov.movementType)}`}
                                  onOpen={() => setSelectedCashMovementId(mov.id)}
                                  dataLabel={t.actions.viewDetails}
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
                  <CardTitle className="text-sm font-semibold">{c.nonCashBreakdownTitle}</CardTitle>
                  <CardDescription>{c.nonCashNote}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {(summary?.paymentsByMethod ?? []).length === 0 ? (
                    <p className="text-[var(--text-muted)]">{cm.noPaymentsPosted}</p>
                  ) : (
                    (summary?.paymentsByMethod ?? []).map((pm) => (
                      <div
                        key={pm.paymentMethod}
                        className="erp-surface-subtle flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-[var(--text-primary)]">
                            {localizeStatus(pm.paymentMethod)}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {formatMessage(cm.receiptsCount, { count: pm.count })}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { value: "", label: cm.allStatusesChip },
                  { value: "OPEN", label: localizeStatus("OPEN") },
                  { value: "CLOSED", label: localizeStatus("CLOSED") },
                  { value: "REVIEWED", label: localizeStatus("REVIEWED") },
                  { value: "REJECTED", label: localizeStatus("REJECTED") },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={statusFilter === opt.value}
                  onClick={() => {
                    setStatusFilter(opt.value);
                    setPage(1);
                  }}
                  className="erp-chip"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <FilterToolbar
            embedded
            summaryText={formatMessage(cm.sessionsCount, {
              count: sessionsMeta?.totalItems ?? sessions.length,
            })}
            filters={
              <div className="flex flex-wrap items-center gap-2">
                {branches.length > 1 ? (
                  <>
                    <Label htmlFor="filter-sess-branch" className="sr-only">
                      {cm.branchFilterLabel}
                    </Label>
                    <Select
                      id="filter-sess-branch"
                      value={listBranchId}
                      className="w-40"
                      onChange={(event) => {
                        setListBranchId(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">{t.common.allBranches}</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </Select>
                  </>
                ) : null}

                <Input
                  type="date"
                  aria-label={cm.fromDateLabel}
                  className="w-36"
                  value={fromDate}
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    setPage(1);
                  }}
                />
                <Input
                  type="date"
                  aria-label={cm.toDateLabel}
                  className="w-36"
                  value={toDate}
                  onChange={(event) => {
                    setToDate(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
            }
          />

          <CardContent className="p-0">
            <h2 id="cash-sessions-list-heading" className="sr-only">
              {c.tabSessionsReview}
            </h2>
            {sessionsListQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={7} label={t.actions.loading} />
              </div>
            ) : sessionsListQuery.isError ? (
              <div className="p-4">
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{cm.errorLoadingSessionsTitle}</AlertTitle>
                  <AlertDescription>{sessionsListQuery.error.message}</AlertDescription>
                </Alert>
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t.emptyStates.noRecords} />
              </div>
            ) : (
              <>
                <ResponsiveTableWrapper
                  headingId="cash-sessions-list-heading"
                  mode="scroll"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{cm.colSessionNumber}</th>
                        <th>{cm.colCashier}</th>
                        <th>{cm.colDrawer}</th>
                        <th>{t.table.date}</th>
                        <th>{t.table.status}</th>
                        <th className="text-end">{c.openingFloatLabel}</th>
                        <th className="text-end">{c.expectedCashLabel}</th>
                        <th className="text-end">{c.actualCashLabel}</th>
                        <th className="text-end">{c.varianceLabel}</th>
                        <th className="w-8" aria-label={t.actions.viewDetails} />
                      </tr>
                    </thead>
                    <tbody>
                      {sessions.map((row) => {
                        const cashVariance = row.cashVariance ?? null;
                        const expectedClosingCash = row.expectedClosingCash ?? null;
                        const actualClosingCash = row.actualClosingCash ?? null;
                        const hasVar =
                          cashVariance !== null && compareDecimal(cashVariance, "0") !== 0;
                        return (
                          <tr
                            key={row.id}
                            className="erp-row-clickable"
                            data-selected={inspectSessionId === row.id ? "true" : undefined}
                            onClick={(event) => {
                              if (!isInteractiveRowTarget(event.target)) {
                                setInspectSessionId(row.id);
                              }
                            }}
                          >
                            <td className="font-mono text-xs font-semibold whitespace-nowrap">
                              {row.sessionNumber}
                            </td>
                            <td className="text-xs whitespace-nowrap">{row.cashierName}</td>
                            <td className="text-xs whitespace-nowrap">{row.cashDrawerName}</td>
                            <td className="font-mono text-xs whitespace-nowrap">
                              {row.businessDate}
                            </td>
                            <td>
                              <StatusBadge status={row.status} label={localizeStatus(row.status)} />
                            </td>
                            <td className="text-end font-mono text-xs whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(row.openingFloat, currencyScale, currency)}
                            </td>
                            <td className="text-end font-mono text-xs whitespace-nowrap tabular-nums">
                              {expectedClosingCash !== null
                                ? formatMoneyDisplay(expectedClosingCash, currencyScale, currency)
                                : "—"}
                            </td>
                            <td className="text-end font-mono text-xs whitespace-nowrap tabular-nums">
                              {actualClosingCash !== null
                                ? formatMoneyDisplay(actualClosingCash, currencyScale, currency)
                                : "—"}
                            </td>
                            <td
                              className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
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
                              label={`${t.actions.viewDetails}: ${row.sessionNumber}`}
                              onOpen={() => setInspectSessionId(row.id)}
                              dataLabel={t.actions.viewDetails}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {sessionsMeta && sessionsMeta.totalPages > 1 ? (
                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                    <span>
                      {formatMessage(cm.paginationPageOf, {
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
                      >
                        {cm.previousButton}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!sessionsMeta.hasNextPage}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        {cm.nextButton}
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
      {activeTab === "daily-closing" ? (
        <DailyClosingTab branches={branches} onInspectSession={setInspectSessionId} />
      ) : null}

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
            title: formatMessage(cm.toastOpenedSession, {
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
        onClose={() => setCloseDialogOpen(false)}
        onClosed={(closed) => {
          setCloseDialogOpen(false);
          pushToast({
            title: formatMessage(cm.toastClosedSession, {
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
            title: formatMessage(cm.toastUpdatedDrawerBalance, {
              amount: formatMoneyDisplay(updated.expectedCash, currencyScale, currency),
            }),
            variant: "success",
          });
          invalidateCashQueries();
        }}
      />

      <SessionDetailDrawer
        open={Boolean(inspectSessionId)}
        sessionId={inspectSessionId}
        onClose={() => setInspectSessionId(null)}
        onUpdated={() => {
          invalidateCashQueries();
        }}
      />

      <SlideOverDrawer
        open={Boolean(inspectedCashMovement)}
        onClose={() => setSelectedCashMovementId(null)}
        title={
          inspectedCashMovement
            ? localizeStatus(inspectedCashMovement.movementType)
            : t.common.recordDetails
        }
        description={
          inspectedCashMovement
            ? formatDisplayDateTime(inspectedCashMovement.occurredAt, locale)
            : undefined
        }
        testId="cash-movement-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedCashMovementId(null)}
            >
              {t.common.close}
            </Button>
          </div>
        }
      >
        {inspectedCashMovement ? (
          <DetailSummaryGrid>
            <DetailField
              label={cm.colType}
              value={
                <StatusBadge
                  status={inspectedCashMovement.movementType}
                  label={localizeStatus(inspectedCashMovement.movementType)}
                />
              }
            />
            <DetailField
              label={cm.colTime}
              value={formatDisplayDateTime(inspectedCashMovement.occurredAt, locale)}
            />
            <DetailField
              label={t.table.amount}
              mono
              value={`${inspectedCashMovement.direction === "IN" ? "+" : "-"}${formatMoneyDisplay(
                inspectedCashMovement.amount,
                currencyScale,
                currency,
              )}`}
            />
            <DetailField label={t.table.reference} value={inspectedCashMovement.sourceType} mono />
            {inspectedCashMovement.reason ? (
              <DetailField
                label={cm.colReasonSource}
                value={inspectedCashMovement.reason}
                fullWidth
              />
            ) : null}
          </DetailSummaryGrid>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
