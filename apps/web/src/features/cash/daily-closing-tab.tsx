"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  Wallet,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { Textarea } from "@/components/ui/textarea";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches, type BranchSelectorCandidate } from "@/lib/branch-helpers";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";
import { getCurrentBusinessDateInTimezone } from "./cash-helpers";
import { DailyClosingDetailDrawer } from "./daily-closing-detail-drawer";

type DailyClosingStatusFilter = "" | "CONFIRMED" | "REOPENED";
interface BranchOption extends BranchSelectorCandidate {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isDefault?: boolean;
}

interface DailyClosingTabProps {
  readonly branches: readonly BranchOption[];
  readonly onInspectSession: (sessionId: string) => void;
}

export function DailyClosingTab({ branches, onInspectSession }: DailyClosingTabProps) {
  const queryClient = useQueryClient();
  const { session: authSession, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const c = t.cash;
  const cm = t.modules.cash;
  const dc = c.dailyClosing;
  const dcu = cm.dailyClosingUi;

  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;
  const tenantTimezone = authSession?.tenant?.timezone ?? "Asia/Yangon";
  const isPinSession = isPosPinSession(authSession);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const canConfirm = hasPermission("cash.closing.confirm") && !isPinSession;
  const canReopen = hasPermission("cash.closing.reopen") && !isPinSession;

  const activeBranches = filterActiveBranches(branches);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const effectiveBranchId =
    selectedBranchId ||
    authSession?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";

  const [businessDate, setBusinessDate] = useState(() =>
    getCurrentBusinessDateInTimezone(tenantTimezone),
  );

  // History filters
  const [historyStatus, setHistoryStatus] = useState<DailyClosingStatusFilter>("");
  const [historyPage, setHistoryPage] = useState(1);
  const [selectedCashierUserId, setSelectedCashierUserId] = useState<string | null>(null);
  const [inspectClosingId, setInspectClosingId] = useState<string | null>(null);

  // Confirm & Reopen modals
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [confirmNotes, setConfirmNotes] = useState("");
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: ["daily-closing-preview", effectiveBranchId, businessDate],
    enabled: Boolean(effectiveBranchId && businessDate),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/daily-closings/preview", {
        params: {
          query: {
            branchId: effectiveBranchId,
            businessDate,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, dcu.loadPreviewError));
      }
      return data;
    },
  });

  const historyQuery = useQuery({
    queryKey: ["daily-closings", { effectiveBranchId, historyStatus, historyPage }],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/daily-closings", {
        params: {
          query: {
            page: historyPage,
            limit: 15,
            sortOrder: "desc",
            ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
            ...(historyStatus ? { status: historyStatus } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, dcu.loadHistoryError));
      }
      return data;
    },
  });

  function invalidateDailyClosingQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
    void queryClient.invalidateQueries({ queryKey: ["daily-closing-detail"] });
    void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
  }

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId) {
        throw new Error(cm.openDialog.branchRequiredError);
      }
      const body = {
        branchId: effectiveBranchId,
        businessDate,
        ...(confirmNotes.trim() ? { notes: confirmNotes.trim() } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/daily-closings/confirm", {
        params: { header: { "Idempotency-Key": idempotency.getKey("confirm", body) } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, dcu.confirmClosingError));
      }
      return data;
    },
    onSuccess: (confirmed) => {
      idempotency.clear("confirm");
      setConfirmModalOpen(false);
      setConfirmNotes("");
      setConfirmError(null);
      pushToast({
        title: formatMessage(dcu.toastConfirmedClosing, {
          closingNumber: confirmed.closingNumber,
          businessDate: confirmed.businessDate,
        }),
        variant: "success",
      });
      invalidateDailyClosingQueries();
    },
    onError: (err) => {
      setConfirmError(err instanceof Error ? err.message : dcu.confirmClosingError);
    },
  });

  const reopenMutation = useMutation({
    mutationFn: async () => {
      const targetId = previewQuery.data?.closingId;
      if (!targetId) {
        throw new Error(dcu.noConfirmedClosingError);
      }
      const trimmed = reopenReason.trim();
      if (trimmed.length < 5) {
        throw new Error(dcu.reopenReasonMinError);
      }
      const body = { reason: trimmed };
      const { data, error } = await apiClient.POST("/api/v1/daily-closings/{id}/reopen", {
        params: {
          path: { id: targetId },
          header: { "Idempotency-Key": idempotency.getKey("reopen", { id: targetId, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, dcu.reopenClosingError));
      }
      return data;
    },
    onSuccess: (reopened) => {
      idempotency.clear("reopen");
      setReopenModalOpen(false);
      setReopenReason("");
      setReopenError(null);
      pushToast({
        title: formatMessage(dcu.toastReopenedClosing, {
          closingNumber: reopened.closingNumber,
        }),
        variant: "info",
      });
      invalidateDailyClosingQueries();
    },
    onError: (err) => {
      setReopenError(err instanceof Error ? err.message : dcu.reopenClosingError);
    },
  });

  const preview = previewQuery.data;
  const metrics = preview?.metrics;
  const actualClosing = metrics?.actualClosingCash ?? null;
  const cashVariance = metrics?.cashVariance ?? null;
  const hasNonZeroVariance = cashVariance != null && compareDecimal(cashVariance, "0") !== 0;

  const historyRows = historyQuery.data?.data ?? [];
  const historyMeta = historyQuery.data?.meta;

  function handleConfirmSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setConfirmError(null);
    confirmMutation.mutate();
  }

  function handleReopenSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setReopenError(null);
    reopenMutation.mutate();
  }

  return (
    <>
      <div className="space-y-4">
        {/* Control Bar */}
        <Card>
          <CardContent className="flex flex-wrap items-end justify-between gap-3 py-3.5">
            <div className="flex flex-wrap items-end gap-3">
              {activeBranches.length > 1 ? (
                <div className="space-y-1">
                  <Label htmlFor="dc-branch-select" className="text-[11px]">
                    {cm.branchFilterLabel}
                  </Label>
                  <Select
                    id="dc-branch-select"
                    value={effectiveBranchId}
                    onChange={(event) => setSelectedBranchId(event.target.value)}
                    className="h-9 w-48 text-xs"
                  >
                    {activeBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="dc-business-date" className="text-[11px]">
                  {dc.businessDateLabel}
                </Label>
                <Input
                  id="dc-business-date"
                  type="date"
                  value={businessDate}
                  onChange={(event) => setBusinessDate(event.target.value)}
                  className="h-9 w-40 font-mono text-xs"
                />
              </div>

              {preview ? (
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <StatusBadge status={preview.status} label={localizeStatus(preview.status)} />
                  <StatusBadge
                    status={preview.metrics.managerReviewStatus}
                    label={`${dc.managerReviewStatusLabel}: ${localizeStatus(preview.metrics.managerReviewStatus)}`}
                  />
                  {preview.closingNumber ? (
                    <span className="font-mono text-xs font-semibold text-[var(--text-secondary)]">
                      {preview.closingNumber}
                    </span>
                  ) : null}
                  <span className="text-[11px] text-[var(--text-muted)]">({preview.timezone})</span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void previewQuery.refetch()}
                disabled={previewQuery.isFetching}
                className="gap-1.5"
              >
                <RefreshCw
                  className={`size-3.5 ${previewQuery.isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>{dc.refreshButton}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5"
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>{dc.printButton}</span>
              </Button>

              {preview?.status !== "CONFIRMED" && canConfirm ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="confirm-daily-closing-button"
                  disabled={!preview?.canConfirm}
                  onClick={() => {
                    setConfirmError(null);
                    setConfirmModalOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>
                    {preview?.status === "REOPENED" ? dc.reconfirmButton : dc.confirmButton}
                  </span>
                </Button>
              ) : null}

              {preview?.status === "CONFIRMED" && preview.closingId && canReopen ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="reopen-daily-closing-button"
                  onClick={() => {
                    setReopenError(null);
                    setReopenModalOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>{dc.reopenButton}</span>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Session Mode & Status Alerts */}
        {isPinSession ? (
          <Alert className="print:hidden">
            <Lock className="size-4" aria-hidden="true" />
            <AlertTitle>{t.counter.posPinBadge}</AlertTitle>
            <AlertDescription>{dc.passwordSessionOnlyNote}</AlertDescription>
          </Alert>
        ) : null}

        {preview?.status === "CONFIRMED" ? (
          <Alert data-testid="daily-closing-locked-alert">
            <Lock className="size-4" aria-hidden="true" />
            <AlertTitle>{localizeStatus("CONFIRMED")}</AlertTitle>
            <AlertDescription>{dc.blockedAlreadyConfirmedDesc}</AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("OPEN_CASHIER_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-open-sessions-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{dc.blockedOpenSessionsTitle}</AlertTitle>
            <AlertDescription>{dc.blockedOpenSessionsDesc}</AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("REJECTED_CASHIER_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-rejected-sessions-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{dc.blockedRejectedSessionsTitle}</AlertTitle>
            <AlertDescription>{dc.blockedRejectedSessionsDesc}</AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("UNAPPROVED_VARIANCE_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-variance-review-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{dcu.unapprovedVariancesTitle}</AlertTitle>
            <AlertDescription>{dc.warningUnreviewedSessions}</AlertDescription>
          </Alert>
        ) : null}

        {preview &&
        preview.status !== "CONFIRMED" &&
        preview.warnings.includes("UNREVIEWED_SESSIONS_EXIST") ? (
          <Alert>
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertDescription>{dc.warningUnreviewedSessions}</AlertDescription>
          </Alert>
        ) : null}

        {preview &&
        preview.status !== "CONFIRMED" &&
        preview.warnings.includes("VARIANCE_REQUIRES_NOTES") ? (
          <Alert>
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertDescription>{dc.warningVarianceNotes}</AlertDescription>
          </Alert>
        ) : null}

        {previewQuery.isLoading ? (
          <TableSkeleton rows={6} columns={4} label={t.actions.loading} />
        ) : previewQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{dcu.errorLoadingReportTitle}</AlertTitle>
            <AlertDescription>
              {previewQuery.error instanceof Error ? previewQuery.error.message : dcu.unknownError}
            </AlertDescription>
          </Alert>
        ) : !preview || !metrics ? null : (
          <div className="space-y-4">
            {/* Top Metric Strip */}
            <MetricStrip
              ariaLabel={dc.title}
              items={[
                {
                  id: "dc-total-sales",
                  label: dc.totalSalesLabel,
                  value: formatMoneyDisplay(metrics.totalSales, currencyScale, currency),
                  detail: formatMessage(dcu.invoicesCountDetail, { count: metrics.salesCount }),
                  tone: "accent",
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "dc-expected-cash",
                  label: c.expectedCashLabel,
                  value: formatMoneyDisplay(metrics.expectedClosingCash, currencyScale, currency),
                  detail: formatMessage(dcu.sessionsCountDetail, { count: metrics.sessionCount }),
                  icon: <Wallet className="size-4" />,
                },
                {
                  id: "dc-actual-cash",
                  label: c.actualCashLabel,
                  value:
                    actualClosing != null
                      ? formatMoneyDisplay(actualClosing, currencyScale, currency)
                      : cm.detailDrawer.pendingCloseLabel,
                  detail:
                    metrics.openSessionCount > 0
                      ? formatMessage(dcu.openShiftsDetail, { count: metrics.openSessionCount })
                      : dcu.countedDrawerTotalDetail,
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "dc-variance",
                  label: c.varianceLabel,
                  value:
                    cashVariance != null
                      ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                      : "—",
                  detail:
                    cashVariance == null
                      ? dcu.closeAllShiftsDetail
                      : hasNonZeroVariance
                        ? compareDecimal(cashVariance, "0") < 0
                          ? c.varianceShort
                          : c.varianceOver
                        : c.varianceBalanced,
                  tone:
                    cashVariance == null
                      ? "neutral"
                      : hasNonZeroVariance
                        ? compareDecimal(cashVariance, "0") < 0
                          ? "danger"
                          : "warning"
                        : "success",
                  icon: <CreditCard className="size-4" />,
                },
              ]}
            />

            {/* Breakdown Cards */}
            <div className="grid gap-4 lg:grid-cols-12">
              <Card className="lg:col-span-6">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">{dc.salesSectionTitle}</CardTitle>
                  <CardDescription>{dc.subtitle}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {[
                    { label: dc.totalSalesLabel, value: metrics.totalSales, bold: true },
                    { label: dc.cashSalesLabel, value: metrics.cashSales },
                    { label: dc.mmqrSalesLabel, value: metrics.mmqrSales },
                    { label: dc.kpaySalesLabel, value: metrics.kpaySales },
                    { label: dc.bankCardSalesLabel, value: metrics.bankCardSales },
                    { label: dc.otherSalesLabel, value: metrics.otherSales },
                    { label: dc.creditSalesLabel, value: metrics.creditSales },
                    { label: dc.discountsLabel, value: metrics.discountsTotal },
                    {
                      label: `${dc.refundsLabel} (${metrics.refundsCount})`,
                      value: metrics.refundsTotal,
                    },
                    { label: dc.customerCollectionsLabel, value: metrics.customerCollections },
                    {
                      label: dc.customerCashCollectionsLabel,
                      value: metrics.customerCashCollections,
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between border-b border-[var(--border-subtle)]/60 py-1 last:border-b-0"
                    >
                      <span
                        className={
                          row.bold
                            ? "font-semibold text-[var(--text-primary)]"
                            : "text-[var(--text-secondary)]"
                        }
                      >
                        {row.label}
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          row.bold
                            ? "font-bold text-[var(--text-primary)]"
                            : "font-medium text-[var(--text-primary)]"
                        }`}
                      >
                        {formatMoneyDisplay(row.value, currencyScale, currency)}
                      </span>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <div className="space-y-4 lg:col-span-6">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">{dc.cashEquationTitle}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {[
                      { label: dc.openingCashLabel, value: metrics.openingCashTotal },
                      { label: dc.drawerCashInLabel, value: metrics.drawerCashInTotal },
                      { label: dc.drawerCashOutLabel, value: metrics.drawerCashOutTotal },
                      { label: dc.cashDropsLabel, value: metrics.cashDropsTotal },
                      { label: dc.otherCashInLabel, value: metrics.otherCashInTotal },
                      {
                        label: c.expectedCashLabel,
                        value: metrics.expectedClosingCash,
                        bold: true,
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between border-b border-[var(--border-subtle)]/60 py-1 last:border-b-0"
                      >
                        <span
                          className={
                            row.bold
                              ? "font-semibold text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)]"
                          }
                        >
                          {row.label}
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            row.bold ? "font-bold text-[var(--text-primary)]" : "font-medium"
                          }`}
                        >
                          {formatMoneyDisplay(row.value, currencyScale, currency)}
                        </span>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">
                      {dc.nonCashSectionTitle}
                    </CardTitle>
                    <CardDescription>{dc.nonCashSectionDesc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {metrics.nonCashReconciliation.length === 0 ? (
                      <p className="text-[var(--text-muted)]">{dc.noNonCashTenders}</p>
                    ) : (
                      metrics.nonCashReconciliation.map((pm) => (
                        <div
                          key={pm.paymentMethod}
                          className="erp-surface-subtle flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
                        >
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">
                              {localizeStatus(pm.paymentMethod)}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {formatMessage(dcu.txCountDetail, { count: pm.count })}
                            </p>
                          </div>
                          <span className="font-mono text-sm font-bold tabular-nums">
                            {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                          </span>
                        </div>
                      ))
                    )}

                    <div className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">
                          {dc.expensesLabel} ({metrics.expensesCount})
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoneyDisplay(metrics.expensesTotal, currencyScale, currency)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {dc.drawerCashExpensesNote}{" "}
                        {formatMoneyDisplay(metrics.cashExpensesDrawer, currencyScale, currency)} ·{" "}
                        {dc.offDrawerCashNote}{" "}
                        {formatMoneyDisplay(metrics.cashExpensesOffDrawer, currencyScale, currency)}
                      </p>

                      <div className="flex justify-between pt-1">
                        <span className="text-[var(--text-secondary)]">
                          {dc.supplierPaymentsLabel} ({metrics.supplierPaymentsCount})
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoneyDisplay(
                            metrics.supplierPaymentsTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {dc.drawerCashExpensesNote}{" "}
                        {formatMoneyDisplay(
                          metrics.cashSupplierPaymentsDrawer,
                          currencyScale,
                          currency,
                        )}{" "}
                        · {dc.offDrawerCashNote}{" "}
                        {formatMoneyDisplay(
                          metrics.cashSupplierPaymentsOffDrawer,
                          currencyScale,
                          currency,
                        )}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Cashier-Wise Summary */}
            <Card variant="worklist">
              <CardHeader className="pb-2">
                <CardTitle id="dc-cashier-summary-heading" className="text-sm font-semibold">
                  {dc.cashierSummaryTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {preview.cashierSummaries.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t.emptyStates.noRecords} />
                  </div>
                ) : (
                  <ResponsiveTableWrapper
                    headingId="dc-cashier-summary-heading"
                    mode="scroll"
                    flush
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{cm.colCashier}</th>
                          <th>{dcu.colShifts}</th>
                          <th className="text-end">{dcu.colSales}</th>
                          <th className="text-end">{dcu.colCash}</th>
                          <th className="text-end">{dcu.colMmqrKpay}</th>
                          <th className="text-end">{c.expectedCashLabel}</th>
                          <th className="text-end">{c.actualCashLabel}</th>
                          <th className="text-end">{c.varianceLabel}</th>
                          <th className="w-8" aria-label={t.actions.viewDetails} />
                        </tr>
                      </thead>
                      <tbody>
                        {preview.cashierSummaries.map((cs) => {
                          const csActual = cs.actualClosingCash ?? null;
                          const csVar = cs.cashVariance ?? null;
                          const csHasVar = csVar != null && compareDecimal(csVar, "0") !== 0;
                          return (
                            <tr
                              key={cs.cashierUserId}
                              className="erp-row-clickable"
                              data-selected={
                                selectedCashierUserId === cs.cashierUserId ? "true" : undefined
                              }
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  setSelectedCashierUserId(cs.cashierUserId);
                                }
                              }}
                            >
                              <td className="text-xs font-semibold">{cs.cashierName}</td>
                              <td className="font-mono text-xs text-[var(--text-secondary)]">
                                {cs.sessionNumbers.join(", ")}
                              </td>
                              <td className="text-end font-mono text-xs tabular-nums">
                                {formatMoneyDisplay(cs.salesTotal, currencyScale, currency)} (
                                {cs.salesCount})
                              </td>
                              <td className="text-end font-mono text-xs tabular-nums">
                                {formatMoneyDisplay(cs.cashSales, currencyScale, currency)}
                              </td>
                              <td className="text-end font-mono text-xs tabular-nums">
                                {formatMoneyDisplay(cs.mmqrSales, currencyScale, currency)} /{" "}
                                {formatMoneyDisplay(cs.kpaySales, currencyScale, currency)}
                              </td>
                              <td className="text-end font-mono text-xs tabular-nums">
                                {formatMoneyDisplay(
                                  cs.expectedClosingCash,
                                  currencyScale,
                                  currency,
                                )}
                              </td>
                              <td className="text-end font-mono text-xs tabular-nums">
                                {csActual != null
                                  ? formatMoneyDisplay(csActual, currencyScale, currency)
                                  : "—"}
                              </td>
                              <td
                                className={`text-end font-mono text-xs font-semibold tabular-nums ${
                                  csVar == null
                                    ? "text-[var(--text-muted)]"
                                    : csHasVar
                                      ? compareDecimal(csVar, "0") < 0
                                        ? "text-[var(--status-danger-fg)]"
                                        : "text-[var(--status-warning-fg)]"
                                      : "text-[var(--status-success-fg)]"
                                }`}
                              >
                                {csVar != null
                                  ? formatMoneyDisplay(csVar, currencyScale, currency)
                                  : "—"}
                              </td>
                              <RowChevronCell
                                label={`${t.actions.viewDetails}: ${cs.cashierName}`}
                                onOpen={() => setSelectedCashierUserId(cs.cashierUserId)}
                                dataLabel={t.actions.viewDetails}
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </CardContent>
            </Card>

            {/* Cashier Sessions on Date */}
            <Card variant="worklist" className="print:hidden">
              <CardHeader className="pb-2">
                <CardTitle id="dc-sessions-date-heading" className="text-sm font-semibold">
                  {dc.sessionsListTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {preview.sessions.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t.emptyStates.noRecords} />
                  </div>
                ) : (
                  <ResponsiveTableWrapper headingId="dc-sessions-date-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{cm.colSessionNumber}</th>
                          <th>{cm.colCashier}</th>
                          <th>{cm.colDrawer}</th>
                          <th>{t.table.status}</th>
                          <th className="text-end">{c.openingFloatLabel}</th>
                          <th className="text-end">{c.expectedCashLabel}</th>
                          <th className="text-end">{c.actualCashLabel}</th>
                          <th className="text-end">{c.varianceLabel}</th>
                          <th className="w-8" aria-label={t.actions.viewDetails} />
                        </tr>
                      </thead>
                      <tbody>
                        {preview.sessions.map((row) => (
                          <tr
                            key={row.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (!isInteractiveRowTarget(event.target)) {
                                onInspectSession(row.id);
                              }
                            }}
                          >
                            <td className="font-mono text-xs font-semibold">{row.sessionNumber}</td>
                            <td className="text-xs">{row.cashierName}</td>
                            <td className="text-xs">{row.cashDrawerName}</td>
                            <td>
                              <StatusBadge status={row.status} label={localizeStatus(row.status)} />
                            </td>
                            <td className="text-end font-mono text-xs tabular-nums">
                              {formatMoneyDisplay(row.openingFloat, currencyScale, currency)}
                            </td>
                            <td className="text-end font-mono text-xs tabular-nums">
                              {row.expectedClosingCash != null
                                ? formatMoneyDisplay(
                                    row.expectedClosingCash,
                                    currencyScale,
                                    currency,
                                  )
                                : "—"}
                            </td>
                            <td className="text-end font-mono text-xs tabular-nums">
                              {row.actualClosingCash != null
                                ? formatMoneyDisplay(row.actualClosingCash, currencyScale, currency)
                                : "—"}
                            </td>
                            <td className="text-end font-mono text-xs font-semibold tabular-nums">
                              {row.cashVariance != null
                                ? formatMoneyDisplay(row.cashVariance, currencyScale, currency)
                                : "—"}
                            </td>
                            <RowChevronCell
                              label={`${t.actions.viewDetails}: ${row.sessionNumber}`}
                              onOpen={() => onInspectSession(row.id)}
                              dataLabel={t.actions.viewDetails}
                            />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Daily Closing History */}
        <Card variant="worklist" className="print:hidden">
          <CardHeader className="pb-2">
            <CardTitle id="dc-history-heading" className="text-sm font-semibold">
              {dc.historyTitle}
            </CardTitle>
          </CardHeader>
          <FilterToolbar
            embedded
            summaryText={formatMessage(dcu.closingsCountSummary, {
              count: historyMeta?.totalItems ?? historyRows.length,
            })}
            filters={
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: "", label: dcu.allFilterLabel },
                    { value: "CONFIRMED", label: localizeStatus("CONFIRMED") },
                    { value: "REOPENED", label: localizeStatus("REOPENED") },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={historyStatus === opt.value}
                    onClick={() => {
                      setHistoryStatus(opt.value);
                      setHistoryPage(1);
                    }}
                    className="erp-chip"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            }
          />
          <CardContent className="p-0">
            {historyQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={4} columns={7} label={t.actions.loading} />
              </div>
            ) : historyRows.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t.emptyStates.noRecords} />
              </div>
            ) : (
              <>
                <ResponsiveTableWrapper headingId="dc-history-heading" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{dc.closingNumberLabel}</th>
                        <th>{dc.businessDateLabel}</th>
                        <th>{t.table.status}</th>
                        <th>{dc.confirmedByLabel}</th>
                        <th className="text-end">{dc.totalSalesLabel}</th>
                        <th className="text-end">{c.actualCashLabel}</th>
                        <th className="text-end">{c.varianceLabel}</th>
                        <th className="text-end">{dc.reopenCountLabel}</th>
                        <th className="w-8" aria-label={dc.viewSnapshotButton} />
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map((row) => (
                        <tr
                          key={row.id}
                          className="erp-row-clickable"
                          data-selected={inspectClosingId === row.id ? "true" : undefined}
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              setInspectClosingId(row.id);
                            }
                          }}
                        >
                          <td className="font-mono text-xs font-semibold">{row.closingNumber}</td>
                          <td className="font-mono text-xs">{row.businessDate}</td>
                          <td>
                            <StatusBadge status={row.status} label={localizeStatus(row.status)} />
                          </td>
                          <td className="text-xs">{row.confirmedByName}</td>
                          <td className="text-end font-mono text-xs tabular-nums">
                            {formatMoneyDisplay(row.totalSales, currencyScale, currency)}
                          </td>
                          <td className="text-end font-mono text-xs tabular-nums">
                            {formatMoneyDisplay(row.actualClosingCash, currencyScale, currency)}
                          </td>
                          <td className="text-end font-mono text-xs font-semibold tabular-nums">
                            {formatMoneyDisplay(row.cashVariance, currencyScale, currency)}
                          </td>
                          <td className="text-end font-mono text-xs tabular-nums">
                            {row.reopenCount}
                          </td>
                          <RowChevronCell
                            testId={`inspect-daily-closing-${row.id}`}
                            label={`${dc.viewSnapshotButton}: ${row.closingNumber}`}
                            onOpen={() => setInspectClosingId(row.id)}
                            dataLabel={dc.viewSnapshotButton}
                          />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {historyMeta && historyMeta.totalPages > 1 ? (
                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                    <span>
                      {formatMessage(cm.paginationPageOf, {
                        page: historyMeta.page,
                        totalPages: historyMeta.totalPages,
                      })}
                    </span>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!historyMeta.hasPreviousPage}
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                      >
                        {cm.previousButton}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!historyMeta.hasNextPage}
                        onClick={() => setHistoryPage((p) => p + 1)}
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
      </div>

      {/* Sibling Confirm Modal */}
      <ModalDialog
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        title={dc.confirmModalTitle}
        description={dc.confirmModalDesc}
        testId="confirm-daily-closing-modal"
      >
        <form onSubmit={handleConfirmSubmit} className="space-y-4 text-xs">
          {confirmError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{dcu.cannotConfirmTitle}</AlertTitle>
              <AlertDescription>{confirmError}</AlertDescription>
            </Alert>
          ) : null}

          {metrics ? (
            <div className="erp-surface-subtle grid grid-cols-2 gap-2 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{dc.businessDateLabel}</p>
                <p className="font-mono font-semibold">{businessDate}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{c.varianceLabel}</p>
                <p className="font-mono font-bold">
                  {cashVariance != null
                    ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                    : "—"}
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="dc-confirm-notes">{dc.closingNotesLabel}</Label>
            {hasNonZeroVariance ? (
              <p className="text-[11px] font-medium text-[var(--status-warning-fg)]">
                {dc.closingNotesRequiredHint}
              </p>
            ) : null}
            <Textarea
              id="dc-confirm-notes"
              required={hasNonZeroVariance}
              minLength={hasNonZeroVariance ? 3 : undefined}
              rows={3}
              value={confirmNotes}
              onChange={(event) => setConfirmNotes(event.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setConfirmModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              disabled={
                confirmMutation.isPending || (hasNonZeroVariance && confirmNotes.trim().length < 3)
              }
              data-testid="submit-confirm-daily-closing"
            >
              {confirmMutation.isPending ? dc.confirming : dc.confirmButton}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sibling Reopen Modal */}
      <ModalDialog
        open={reopenModalOpen}
        onClose={() => setReopenModalOpen(false)}
        title={dc.reopenModalTitle}
        description={dc.reopenModalDesc}
        testId="reopen-daily-closing-modal"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-4 text-xs">
          {reopenError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{dcu.cannotReopenTitle}</AlertTitle>
              <AlertDescription>{reopenError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="dc-reopen-reason">{dc.reopenReasonLabel}</Label>
            <Textarea
              id="dc-reopen-reason"
              required
              minLength={5}
              rows={3}
              value={reopenReason}
              onChange={(event) => setReopenReason(event.target.value)}
              placeholder={dc.reopenReasonPlaceholder}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReopenModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              disabled={reopenMutation.isPending || reopenReason.trim().length < 5}
              data-testid="submit-reopen-daily-closing"
            >
              {reopenMutation.isPending ? dc.reopening : dc.reopenButton}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <DailyClosingDetailDrawer
        open={Boolean(inspectClosingId)}
        closingId={inspectClosingId}
        onClose={() => setInspectClosingId(null)}
        onUpdated={() => invalidateDailyClosingQueries()}
      />

      {(() => {
        const inspectedCashier = selectedCashierUserId
          ? (preview?.cashierSummaries.find((cs) => cs.cashierUserId === selectedCashierUserId) ??
            null)
          : null;
        return (
          <SlideOverDrawer
            open={Boolean(inspectedCashier)}
            onClose={() => setSelectedCashierUserId(null)}
            title={inspectedCashier ? inspectedCashier.cashierName : t.common.recordDetails}
            description={businessDate}
            testId="daily-closing-cashier-detail-drawer"
            size="md"
            footer={
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedCashierUserId(null)}
                >
                  {t.common.close}
                </Button>
              </div>
            }
          >
            {inspectedCashier ? (
              <DetailSummaryGrid>
                <DetailField label={cm.colCashier} value={inspectedCashier.cashierName} />
                <DetailField
                  label={dcu.colShifts}
                  value={inspectedCashier.sessionNumbers.join(", ")}
                  mono
                />
                <DetailField
                  label={dcu.colSales}
                  mono
                  value={`${formatMoneyDisplay(inspectedCashier.salesTotal, currencyScale, currency)} (${inspectedCashier.salesCount})`}
                />
                <DetailField
                  label={dcu.colCash}
                  mono
                  value={formatMoneyDisplay(inspectedCashier.cashSales, currencyScale, currency)}
                />
                <DetailField
                  label={dcu.colMmqrKpay}
                  mono
                  value={`${formatMoneyDisplay(inspectedCashier.mmqrSales, currencyScale, currency)} / ${formatMoneyDisplay(inspectedCashier.kpaySales, currencyScale, currency)}`}
                />
                <DetailField
                  label={c.expectedCashLabel}
                  mono
                  value={formatMoneyDisplay(
                    inspectedCashier.expectedClosingCash,
                    currencyScale,
                    currency,
                  )}
                />
                <DetailField
                  label={c.actualCashLabel}
                  mono
                  value={
                    inspectedCashier.actualClosingCash != null
                      ? formatMoneyDisplay(
                          inspectedCashier.actualClosingCash,
                          currencyScale,
                          currency,
                        )
                      : "—"
                  }
                />
                <DetailField
                  label={c.varianceLabel}
                  mono
                  value={
                    inspectedCashier.cashVariance != null
                      ? formatMoneyDisplay(inspectedCashier.cashVariance, currencyScale, currency)
                      : "—"
                  }
                />
              </DetailSummaryGrid>
            ) : null}
          </SlideOverDrawer>
        );
      })()}
    </>
  );
}
