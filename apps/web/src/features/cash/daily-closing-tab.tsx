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
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { getCustomPaymentMethodLabel } from "@/features/settings/payment-methods-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches, type BranchSelectorCandidate } from "@/lib/branch-helpers";
import { formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";
import { getCurrentBusinessDateInTimezone } from "./cash-helpers";

type DailyClosingStatusFilter = "" | "CONFIRMED" | "REOPENED";
interface BranchOption extends BranchSelectorCandidate {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isDefault?: boolean;
}

interface DailyClosingTabProps {
  readonly branches: readonly BranchOption[];
}

export function DailyClosingTab({ branches }: DailyClosingTabProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session: authSession, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { paymentMethods, getMethodLabel, getPosChipLabel, isMethodEnabled } =
    useTenantPaymentMethods();
  const { pushToast } = useToast();

  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;
  const tenantTimezone = authSession?.tenant?.timezone ?? "Asia/Yangon";
  const isPinSession = isPosPinSession(authSession);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const canConfirm = hasPermission("cash.closing.confirm") && !isPinSession;
  const canReopen = hasPermission("cash.closing.reopen") && !isPinSession;

  const activeBranches = filterActiveBranches(branches);
  const [selectedBranchId, setSelectedBranchId] = useState(
    () => searchParams.get("dcBranchId") ?? "",
  );
  const effectiveBranchId =
    selectedBranchId ||
    authSession?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";

  const [businessDate, setBusinessDate] = useState(
    () => searchParams.get("dcDate") || getCurrentBusinessDateInTimezone(tenantTimezone),
  );

  // History filters
  const rawHistoryStatus = searchParams.get("dcStatus");
  const [historyStatus, setHistoryStatus] = useState<DailyClosingStatusFilter>(() =>
    rawHistoryStatus === "CONFIRMED" || rawHistoryStatus === "REOPENED" ? rawHistoryStatus : "",
  );
  const [historyPage, setHistoryPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get("dcPage") ?? "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  });
  const [selectedCashierUserId, setSelectedCashierUserId] = useState<string | null>(null);

  const tabParams = new URLSearchParams();
  tabParams.set("tab", "daily-closing");
  if (selectedBranchId) tabParams.set("dcBranchId", selectedBranchId);
  if (businessDate) tabParams.set("dcDate", businessDate);
  if (historyStatus) tabParams.set("dcStatus", historyStatus);
  if (historyPage > 1) tabParams.set("dcPage", String(historyPage));
  const currentTabQuery = tabParams.toString();
  const currentReturnTo = buildReturnTo("/admin/cash", currentTabQuery);
  const prevQueryRef = useRef(searchParams.toString());

  useEffect(() => {
    if (prevQueryRef.current !== currentTabQuery) {
      prevQueryRef.current = currentTabQuery;
      router.replace(currentReturnTo, { scroll: false });
    }
  }, [currentReturnTo, currentTabQuery, router]);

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
        throw new Error(extractApiErrorMessage(error, t("cash.dailyClosingUi.loadPreviewError")));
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
        throw new Error(extractApiErrorMessage(error, t("cash.dailyClosingUi.loadHistoryError")));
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
        throw new Error(t("cash.openDialog.branchRequiredError"));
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
        throw new Error(
          extractApiErrorMessage(error, t("cash.dailyClosingUi.confirmClosingError")),
        );
      }
      return data;
    },
    onSuccess: (confirmed) => {
      idempotency.clear("confirm");
      setConfirmModalOpen(false);
      setConfirmNotes("");
      setConfirmError(null);
      pushToast({
        title: t("cash.dailyClosingUi.toastConfirmedClosing", {
          closingNumber: confirmed.closingNumber,
          businessDate: confirmed.businessDate,
        }),
        variant: "success",
      });
      invalidateDailyClosingQueries();
    },
    onError: (err) => {
      setConfirmError(
        err instanceof Error ? err.message : t("cash.dailyClosingUi.confirmClosingError"),
      );
    },
  });

  const reopenMutation = useMutation({
    mutationFn: async () => {
      const targetId = previewQuery.data?.closingId;
      if (!targetId) {
        throw new Error(t("cash.dailyClosingUi.noConfirmedClosingError"));
      }
      const trimmed = reopenReason.trim();
      if (trimmed.length < 5) {
        throw new Error(t("cash.dailyClosingUi.reopenReasonMinError"));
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
        throw new Error(extractApiErrorMessage(error, t("cash.dailyClosingUi.reopenClosingError")));
      }
      return data;
    },
    onSuccess: (reopened) => {
      idempotency.clear("reopen");
      setReopenModalOpen(false);
      setReopenReason("");
      setReopenError(null);
      pushToast({
        title: t("cash.dailyClosingUi.toastReopenedClosing", {
          closingNumber: reopened.closingNumber,
        }),
        variant: "info",
      });
      invalidateDailyClosingQueries();
    },
    onError: (err) => {
      setReopenError(
        err instanceof Error ? err.message : t("cash.dailyClosingUi.reopenClosingError"),
      );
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
                  <Label htmlFor="dc-branch-select">{t("table.branch")}</Label>
                  <Select
                    id="dc-branch-select"
                    value={effectiveBranchId}
                    onChange={(event) => setSelectedBranchId(event.target.value)}
                    className="h-9 w-48"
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
                <Label htmlFor="dc-business-date">{t("table.businessDate")}</Label>
                <Input
                  id="dc-business-date"
                  type="date"
                  value={businessDate}
                  onChange={(event) => setBusinessDate(event.target.value)}
                  className="min-h-9 h-9 w-40 tabular-nums"
                />
              </div>

              {preview ? (
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <StatusBadge status={preview.status} label={localizeStatus(preview.status)} />
                  <StatusBadge
                    status={preview.metrics.managerReviewStatus}
                    label={`${t("cash.dailyClosing.managerReviewStatusLabel")}: ${localizeStatus(preview.metrics.managerReviewStatus)}`}
                  />
                  {preview.closingNumber ? (
                    <span className="erp-type-body-strong font-mono text-[var(--text-secondary)]">
                      {preview.closingNumber}
                    </span>
                  ) : null}
                  <span className="erp-type-caption">({preview.timezone})</span>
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
                className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
              >
                <RefreshCw
                  className={`size-3.5 ${previewQuery.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
                  aria-hidden="true"
                />
                <span>{t("cash.dailyClosing.refreshButton")}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>{t("cash.dailyClosing.printButton")}</span>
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
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>
                    {preview?.status === "REOPENED"
                      ? t("cash.dailyClosing.reconfirmButton")
                      : t("cash.dailyClosing.confirmButton")}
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
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>{t("cash.dailyClosing.reopenButton")}</span>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Session Mode & Status Alerts */}
        {isPinSession ? (
          <Alert className="print:hidden">
            <Lock className="size-4" aria-hidden="true" />
            <AlertTitle>{t("status.POS_PIN")}</AlertTitle>
            <AlertDescription>{t("cash.dailyClosing.passwordSessionOnlyNote")}</AlertDescription>
          </Alert>
        ) : null}

        {preview?.status === "CONFIRMED" ? (
          <Alert data-testid="daily-closing-locked-alert">
            <Lock className="size-4" aria-hidden="true" />
            <AlertTitle>{localizeStatus("CONFIRMED")}</AlertTitle>
            <AlertDescription>
              {t("cash.dailyClosing.blockedAlreadyConfirmedDesc")}
            </AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("OPEN_CASHIER_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-open-sessions-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{t("cash.dailyClosing.blockedOpenSessionsTitle")}</AlertTitle>
            <AlertDescription>{t("cash.dailyClosing.blockedOpenSessionsDesc")}</AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("REJECTED_CASHIER_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-rejected-sessions-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{t("cash.dailyClosing.blockedRejectedSessionsTitle")}</AlertTitle>
            <AlertDescription>
              {t("cash.dailyClosing.blockedRejectedSessionsDesc")}
            </AlertDescription>
          </Alert>
        ) : null}

        {preview && preview.blockingReasons.includes("UNAPPROVED_VARIANCE_SESSIONS_EXIST") ? (
          <Alert variant="destructive" data-testid="daily-closing-variance-review-alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>{t("cash.dailyClosingUi.unapprovedVariancesTitle")}</AlertTitle>
            <AlertDescription>{t("cash.dailyClosing.warningUnreviewedSessions")}</AlertDescription>
          </Alert>
        ) : null}

        {preview &&
        preview.status !== "CONFIRMED" &&
        preview.warnings.includes("UNREVIEWED_SESSIONS_EXIST") ? (
          <Alert>
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertDescription>{t("cash.dailyClosing.warningUnreviewedSessions")}</AlertDescription>
          </Alert>
        ) : null}

        {preview &&
        preview.status !== "CONFIRMED" &&
        preview.warnings.includes("VARIANCE_REQUIRES_NOTES") ? (
          <Alert>
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertDescription>{t("cash.dailyClosing.warningVarianceNotes")}</AlertDescription>
          </Alert>
        ) : null}

        {previewQuery.isLoading ? (
          <TableSkeleton rows={6} columns={4} label={t("actions.loading")} />
        ) : previewQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.dailyClosingUi.errorLoadingReportTitle")}</AlertTitle>
            <AlertDescription>
              {previewQuery.error instanceof Error
                ? previewQuery.error.message
                : t("cash.dailyClosingUi.unknownError")}
            </AlertDescription>
          </Alert>
        ) : !preview || !metrics ? null : (
          <div className="space-y-4">
            {/* Top Metric Strip */}
            <MetricStrip
              ariaLabel={t("cash.dailyClosing.title")}
              items={[
                {
                  id: "dc-total-sales",
                  label: t("cash.dailyClosing.totalSalesLabel"),
                  value: formatMoneyDisplay(metrics.totalSales, currencyScale, currency),
                  detail: t("common.invoicesCount", { count: metrics.salesCount }),
                  tone: "accent",
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "dc-expected-cash",
                  label: t("cash.expectedCashLabel"),
                  value: formatMoneyDisplay(metrics.expectedClosingCash, currencyScale, currency),
                  detail: t("common.sessionsCount", { count: metrics.sessionCount }),
                  icon: <Wallet className="size-4" />,
                },
                {
                  id: "dc-actual-cash",
                  label: t("cash.actualCashLabel"),
                  value:
                    actualClosing != null
                      ? formatMoneyDisplay(actualClosing, currencyScale, currency)
                      : t("cash.detailDrawer.pendingCloseLabel"),
                  detail:
                    metrics.openSessionCount > 0
                      ? t("cash.dailyClosingUi.openShiftsDetail", {
                          count: metrics.openSessionCount,
                        })
                      : t("cash.dailyClosingUi.countedDrawerTotalDetail"),
                  icon: <Banknote className="size-4" />,
                },
                {
                  id: "dc-variance",
                  label: t("cash.varianceLabel"),
                  value:
                    cashVariance != null
                      ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                      : "—",
                  detail:
                    cashVariance == null
                      ? t("cash.dailyClosingUi.closeAllShiftsDetail")
                      : hasNonZeroVariance
                        ? compareDecimal(cashVariance, "0") < 0
                          ? t("cash.varianceShort")
                          : t("cash.varianceOver")
                        : t("cash.varianceBalanced"),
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
                  <CardTitle>{t("cash.dailyClosing.salesSectionTitle")}</CardTitle>
                  <CardDescription>{t("cash.dailyClosing.subtitle")}</CardDescription>
                </CardHeader>
                <CardContent className="erp-type-body space-y-2">
                  {(() => {
                    const customCash = getCustomPaymentMethodLabel(paymentMethods, "CASH");
                    const customMmqr = getCustomPaymentMethodLabel(paymentMethods, "MMQR");
                    const customKpay = getCustomPaymentMethodLabel(paymentMethods, "KPAY");
                    const bankEnabled = isMethodEnabled("BANK_TRANSFER");
                    const cardEnabled = isMethodEnabled("CARD");
                    const customBank = getCustomPaymentMethodLabel(paymentMethods, "BANK_TRANSFER");
                    const customCard = getCustomPaymentMethodLabel(paymentMethods, "CARD");
                    const bankCardCustomized =
                      Boolean(customBank || customCard) || bankEnabled !== cardEnabled;
                    const activeBankCardParts = [
                      ...(bankEnabled || (!bankEnabled && !cardEnabled)
                        ? [getPosChipLabel("BANK_TRANSFER")]
                        : []),
                      ...(cardEnabled || (!bankEnabled && !cardEnabled)
                        ? [getPosChipLabel("CARD")]
                        : []),
                    ];
                    const bankCardLabel = bankCardCustomized
                      ? t("cash.dailyClosing.methodSalesLabel", {
                          method: activeBankCardParts.join(" / "),
                        })
                      : t("cash.dailyClosing.bankCardSalesLabel");

                    const rows: Array<{ label: string; value: string; bold?: boolean }> = [
                      {
                        label: t("cash.dailyClosing.totalSalesLabel"),
                        value: metrics.totalSales,
                        bold: true,
                      },
                      {
                        label: customCash
                          ? t("cash.dailyClosing.methodSalesLabel", { method: customCash })
                          : t("dashboard.cashSales"),
                        value: metrics.cashSales,
                      },
                      ...(isMethodEnabled("MMQR") || compareDecimal(metrics.mmqrSales, "0") > 0
                        ? [
                            {
                              label: customMmqr
                                ? t("cash.dailyClosing.methodSalesLabel", { method: customMmqr })
                                : t("cash.dailyClosing.mmqrSalesLabel"),
                              value: metrics.mmqrSales,
                            },
                          ]
                        : []),
                      ...(isMethodEnabled("KPAY") || compareDecimal(metrics.kpaySales, "0") > 0
                        ? [
                            {
                              label: customKpay
                                ? t("cash.dailyClosing.methodSalesLabel", { method: customKpay })
                                : t("cash.dailyClosing.kpaySalesLabel"),
                              value: metrics.kpaySales,
                            },
                          ]
                        : []),
                      ...(bankEnabled ||
                      cardEnabled ||
                      compareDecimal(metrics.bankCardSales, "0") > 0
                        ? [{ label: bankCardLabel, value: metrics.bankCardSales }]
                        : []),
                      ...(isMethodEnabled("CREDIT_NOTE") ||
                      isMethodEnabled("OTHER") ||
                      compareDecimal(metrics.otherSales, "0") > 0
                        ? [
                            {
                              label: t("cash.dailyClosing.otherSalesLabel"),
                              value: metrics.otherSales,
                            },
                          ]
                        : []),
                      {
                        label: t("cash.dailyClosing.creditSalesLabel"),
                        value: metrics.creditSales,
                      },
                      {
                        label: t("cash.dailyClosing.discountsLabel"),
                        value: metrics.discountsTotal,
                      },
                      {
                        label: `${t("cash.dailyClosing.refundsLabel")} (${metrics.refundsCount})`,
                        value: metrics.refundsTotal,
                      },
                      {
                        label: t("cash.dailyClosing.customerCollectionsLabel"),
                        value: metrics.customerCollections,
                      },
                      {
                        label: t("cash.dailyClosing.customerCashCollectionsLabel"),
                        value: metrics.customerCashCollections,
                      },
                    ];
                    return rows;
                  })().map((row) => (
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
                        className={`erp-type-table-cell ${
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
                    <CardTitle>{t("cash.dailyClosing.cashEquationTitle")}</CardTitle>
                  </CardHeader>
                  <CardContent className="erp-type-body space-y-2">
                    {[
                      {
                        label: t("cash.dailyClosing.openingCashLabel"),
                        value: metrics.openingCashTotal,
                      },
                      {
                        label: t("cash.dailyClosing.drawerCashInLabel"),
                        value: metrics.drawerCashInTotal,
                      },
                      {
                        label: t("cash.dailyClosing.drawerCashOutLabel"),
                        value: metrics.drawerCashOutTotal,
                      },
                      {
                        label: t("cash.dailyClosing.cashDropsLabel"),
                        value: metrics.cashDropsTotal,
                      },
                      { label: t("status.OTHER_CASH_IN"), value: metrics.otherCashInTotal },
                      {
                        label: t("cash.expectedCashLabel"),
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
                          className={`erp-type-table-cell ${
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
                    <CardTitle>{t("cash.dailyClosing.nonCashSectionTitle")}</CardTitle>
                    <CardDescription>{t("cash.dailyClosing.nonCashSectionDesc")}</CardDescription>
                  </CardHeader>
                  <CardContent className="erp-type-body space-y-2">
                    {metrics.nonCashReconciliation.length === 0 ? (
                      <p className="text-[var(--text-muted)]">
                        {t("cash.dailyClosing.noNonCashTenders")}
                      </p>
                    ) : (
                      metrics.nonCashReconciliation.map((pm) => (
                        <div
                          key={pm.paymentMethod}
                          className="erp-surface-subtle flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2"
                        >
                          <div>
                            <p className="erp-type-body-strong">
                              {getMethodLabel(pm.paymentMethod)}
                            </p>
                            <p className="erp-type-caption">
                              {t("cash.dailyClosingUi.txCountDetail", { count: pm.count })}
                            </p>
                          </div>
                          <span className="erp-type-financial-amount">
                            {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                          </span>
                        </div>
                      ))
                    )}

                    <div className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-secondary)]">
                          {t("cash.dailyClosing.expensesLabel")} ({metrics.expensesCount})
                        </span>
                        <span className="erp-type-body-strong">
                          {formatMoneyDisplay(metrics.expensesTotal, currencyScale, currency)}
                        </span>
                      </div>
                      <p className="erp-type-caption">
                        {t("cash.dailyClosing.drawerCashExpensesNote")}{" "}
                        {formatMoneyDisplay(metrics.cashExpensesDrawer, currencyScale, currency)} ·{" "}
                        {t("cash.dailyClosing.offDrawerCashNote")}{" "}
                        {formatMoneyDisplay(metrics.cashExpensesOffDrawer, currencyScale, currency)}
                      </p>

                      <div className="flex justify-between pt-1">
                        <span className="text-[var(--text-secondary)]">
                          {t("cash.dailyClosing.supplierPaymentsLabel")} (
                          {metrics.supplierPaymentsCount})
                        </span>
                        <span className="erp-type-body-strong">
                          {formatMoneyDisplay(
                            metrics.supplierPaymentsTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <p className="erp-type-caption">
                        {t("cash.dailyClosing.drawerCashExpensesNote")}{" "}
                        {formatMoneyDisplay(
                          metrics.cashSupplierPaymentsDrawer,
                          currencyScale,
                          currency,
                        )}{" "}
                        · {t("cash.dailyClosing.offDrawerCashNote")}{" "}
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
                <CardTitle id="dc-cashier-summary-heading">
                  {t("cash.dailyClosing.cashierSummaryTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {preview.cashierSummaries.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("emptyStates.noRecords")} />
                  </div>
                ) : (
                  <ResponsiveTableWrapper headingId="dc-cashier-summary-heading" mode="stack" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.cashier")}</th>
                          <th>{t("cash.dailyClosingUi.colShifts")}</th>
                          <th className="text-end">{t("cash.dailyClosingUi.colSales")}</th>
                          <th className="text-end">{getPosChipLabel("CASH")}</th>
                          <th className="text-end">
                            {`${getPosChipLabel("MMQR")} / ${getPosChipLabel("KPAY")}`}
                          </th>
                          <th className="text-end">{t("cash.expectedCashLabel")}</th>
                          <th className="text-end">{t("cash.actualCashLabel")}</th>
                          <th className="text-end">{t("cash.varianceLabel")}</th>
                          <th className="w-8" aria-label={t("actions.viewDetails")} />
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
                              <td
                                data-label={t("table.cashier")}
                                data-stack-primary
                                className="font-semibold"
                              >
                                {cs.cashierName}
                              </td>
                              <td
                                data-label={t("cash.dailyClosingUi.colShifts")}
                                className="font-mono text-[var(--text-secondary)]"
                              >
                                {cs.sessionNumbers.join(", ")}
                              </td>
                              <td
                                data-label={t("cash.dailyClosingUi.colSales")}
                                className="text-end"
                              >
                                {formatMoneyDisplay(cs.salesTotal, currencyScale, currency)} (
                                {cs.salesCount})
                              </td>
                              <td data-label={getPosChipLabel("CASH")} className="text-end">
                                {formatMoneyDisplay(cs.cashSales, currencyScale, currency)}
                              </td>
                              <td
                                data-label={`${getPosChipLabel("MMQR")} / ${getPosChipLabel("KPAY")}`}
                                className="text-end"
                              >
                                {formatMoneyDisplay(cs.mmqrSales, currencyScale, currency)} /{" "}
                                {formatMoneyDisplay(cs.kpaySales, currencyScale, currency)}
                              </td>
                              <td data-label={t("cash.expectedCashLabel")} className="text-end">
                                {formatMoneyDisplay(
                                  cs.expectedClosingCash,
                                  currencyScale,
                                  currency,
                                )}
                              </td>
                              <td data-label={t("cash.actualCashLabel")} className="text-end">
                                {csActual != null
                                  ? formatMoneyDisplay(csActual, currencyScale, currency)
                                  : "—"}
                              </td>
                              <td
                                data-label={t("cash.varianceLabel")}
                                className={`text-end font-semibold ${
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
                                label={`${t("actions.viewDetails")}: ${cs.cashierName}`}
                                onOpen={() => setSelectedCashierUserId(cs.cashierUserId)}
                                dataLabel={t("actions.viewDetails")}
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
                <CardTitle id="dc-sessions-date-heading">
                  {t("cash.dailyClosing.sessionsListTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {preview.sessions.length === 0 ? (
                  <div className="p-4">
                    <EmptyState title={t("emptyStates.noRecords")} />
                  </div>
                ) : (
                  <ResponsiveTableWrapper headingId="dc-sessions-date-heading" mode="stack" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.sessionNumber")}</th>
                          <th>{t("table.cashier")}</th>
                          <th>{t("table.drawer")}</th>
                          <th>{t("table.status")}</th>
                          <th className="text-end">{t("table.openingFloat")}</th>
                          <th className="text-end">{t("cash.expectedCashLabel")}</th>
                          <th className="text-end">{t("cash.actualCashLabel")}</th>
                          <th className="text-end">{t("cash.varianceLabel")}</th>
                          <th className="w-8" aria-label={t("actions.viewDetails")} />
                        </tr>
                      </thead>
                      <tbody>
                        {preview.sessions.map((row) => {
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
                                className="font-mono font-semibold"
                              >
                                {row.sessionNumber}
                              </td>
                              <td data-label={t("table.cashier")}>{row.cashierName}</td>
                              <td data-label={t("table.drawer")}>{row.cashDrawerName}</td>
                              <td data-label={t("table.status")}>
                                <StatusBadge
                                  status={row.status}
                                  label={localizeStatus(row.status)}
                                />
                              </td>
                              <td data-label={t("table.openingFloat")} className="text-end">
                                {formatMoneyDisplay(row.openingFloat, currencyScale, currency)}
                              </td>
                              <td data-label={t("cash.expectedCashLabel")} className="text-end">
                                {row.expectedClosingCash != null
                                  ? formatMoneyDisplay(
                                      row.expectedClosingCash,
                                      currencyScale,
                                      currency,
                                    )
                                  : "—"}
                              </td>
                              <td data-label={t("cash.actualCashLabel")} className="text-end">
                                {row.actualClosingCash != null
                                  ? formatMoneyDisplay(
                                      row.actualClosingCash,
                                      currencyScale,
                                      currency,
                                    )
                                  : "—"}
                              </td>
                              <td
                                data-label={t("cash.varianceLabel")}
                                className="text-end font-semibold"
                              >
                                {row.cashVariance != null
                                  ? formatMoneyDisplay(row.cashVariance, currencyScale, currency)
                                  : "—"}
                              </td>
                              <RowChevronCell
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
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Daily Closing History */}
        <Card variant="worklist" className="print:hidden">
          <CardHeader className="pb-2">
            <CardTitle id="dc-history-heading">{t("cash.dailyClosing.historyTitle")}</CardTitle>
          </CardHeader>
          <FilterToolbar
            embedded
            summaryText={t("cash.dailyClosingUi.closingsCountSummary", {
              count: historyMeta?.totalItems ?? historyRows.length,
            })}
            filters={
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: "", label: t("filters.all") },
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
                <TableSkeleton rows={4} columns={7} label={t("actions.loading")} />
              </div>
            ) : historyRows.length === 0 ? (
              <div className="p-4">
                <EmptyState title={t("emptyStates.noRecords")} />
              </div>
            ) : (
              <>
                <ResponsiveTableWrapper headingId="dc-history-heading" mode="stack" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.closingNumber")}</th>
                        <th>{t("table.businessDate")}</th>
                        <th>{t("table.status")}</th>
                        <th>{t("cash.dailyClosing.confirmedByLabel")}</th>
                        <th className="text-end">{t("cash.dailyClosing.totalSalesLabel")}</th>
                        <th className="text-end">{t("cash.actualCashLabel")}</th>
                        <th className="text-end">{t("cash.varianceLabel")}</th>
                        <th className="text-end">{t("cash.dailyClosing.reopenCountLabel")}</th>
                        <th
                          className="w-8"
                          aria-label={t("cash.dailyClosing.viewSnapshotButton")}
                        />
                      </tr>
                    </thead>
                    <tbody>
                      {historyRows.map((row) => {
                        const closingDetailHref = appendReturnTo(
                          `/admin/cash/closings/${row.id}`,
                          currentReturnTo,
                        );
                        return (
                          <tr
                            key={row.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (!isInteractiveRowTarget(event.target)) {
                                router.push(closingDetailHref);
                              }
                            }}
                          >
                            <td
                              data-label={t("table.closingNumber")}
                              data-stack-primary
                              className="font-mono font-semibold"
                            >
                              {row.closingNumber}
                            </td>
                            <td data-label={t("table.businessDate")}>{row.businessDate}</td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={row.status} label={localizeStatus(row.status)} />
                            </td>
                            <td data-label={t("cash.dailyClosing.confirmedByLabel")}>
                              {row.confirmedByName}
                            </td>
                            <td
                              data-label={t("cash.dailyClosing.totalSalesLabel")}
                              className="text-end"
                            >
                              {formatMoneyDisplay(row.totalSales, currencyScale, currency)}
                            </td>
                            <td data-label={t("cash.actualCashLabel")} className="text-end">
                              {formatMoneyDisplay(row.actualClosingCash, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("cash.varianceLabel")}
                              className="text-end font-semibold"
                            >
                              {formatMoneyDisplay(row.cashVariance, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("cash.dailyClosing.reopenCountLabel")}
                              className="text-end"
                            >
                              {row.reopenCount}
                            </td>
                            <RowChevronCell
                              testId={`inspect-daily-closing-${row.id}`}
                              label={`${t("cash.dailyClosing.viewSnapshotButton")}: ${row.closingNumber}`}
                              href={closingDetailHref}
                              dataLabel={t("cash.dailyClosing.viewSnapshotButton")}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {historyMeta && historyMeta.totalPages > 1 ? (
                  <div className="erp-type-caption flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                    <span>
                      {t("pagination.pageOfTotal", {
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
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("pagination.previous")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!historyMeta.hasNextPage}
                        onClick={() => setHistoryPage((p) => p + 1)}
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
      </div>

      {/* Sibling Confirm Modal */}
      <ModalDialog
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        title={t("cash.dailyClosing.confirmModalTitle")}
        description={t("cash.dailyClosing.confirmModalDesc")}
        testId="confirm-daily-closing-modal"
      >
        <form onSubmit={handleConfirmSubmit} className="erp-type-body space-y-4">
          {confirmError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.dailyClosingUi.cannotConfirmTitle")}</AlertTitle>
              <AlertDescription>{confirmError}</AlertDescription>
            </Alert>
          ) : null}

          {metrics ? (
            <div className="erp-surface-subtle grid grid-cols-2 gap-2 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("table.businessDate")}</p>
                <p className="erp-type-table-cell font-semibold">{businessDate}</p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("cash.varianceLabel")}</p>
                <p className="erp-type-financial-amount">
                  {cashVariance != null
                    ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                    : "—"}
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="dc-confirm-notes">{t("cash.dailyClosing.closingNotesLabel")}</Label>
            {hasNonZeroVariance ? (
              <p className="erp-type-helper-text font-medium text-[var(--status-warning-fg)]">
                {t("cash.dailyClosing.closingNotesRequiredHint")}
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={
                confirmMutation.isPending || (hasNonZeroVariance && confirmNotes.trim().length < 3)
              }
              data-testid="submit-confirm-daily-closing"
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {confirmMutation.isPending
                ? t("cash.dailyClosing.confirming")
                : t("cash.dailyClosing.confirmButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sibling Reopen Modal */}
      <ModalDialog
        open={reopenModalOpen}
        onClose={() => setReopenModalOpen(false)}
        title={t("cash.dailyClosing.reopenModalTitle")}
        description={t("cash.dailyClosing.reopenModalDesc")}
        testId="reopen-daily-closing-modal"
      >
        <form onSubmit={handleReopenSubmit} className="erp-type-body space-y-4">
          {reopenError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.dailyClosingUi.cannotReopenTitle")}</AlertTitle>
              <AlertDescription>{reopenError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="dc-reopen-reason">{t("cash.dailyClosing.reopenReasonLabel")}</Label>
            <Textarea
              id="dc-reopen-reason"
              required
              minLength={5}
              rows={3}
              value={reopenReason}
              onChange={(event) => setReopenReason(event.target.value)}
              placeholder={t("cash.dailyClosing.reopenReasonPlaceholder")}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReopenModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={reopenMutation.isPending || reopenReason.trim().length < 5}
              data-testid="submit-reopen-daily-closing"
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {reopenMutation.isPending
                ? t("cash.dailyClosing.reopening")
                : t("cash.dailyClosing.reopenButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {(() => {
        const inspectedCashier = selectedCashierUserId
          ? (preview?.cashierSummaries.find((cs) => cs.cashierUserId === selectedCashierUserId) ??
            null)
          : null;
        return (
          <ModalDialog
            open={Boolean(inspectedCashier)}
            onClose={() => setSelectedCashierUserId(null)}
            title={inspectedCashier ? inspectedCashier.cashierName : t("common.recordDetails")}
            description={businessDate}
            testId="daily-closing-cashier-detail-modal"
            maxWidthClassName="max-w-lg"
          >
            {inspectedCashier ? (
              <div className="space-y-4">
                <DetailSummaryGrid>
                  <DetailField label={t("table.cashier")} value={inspectedCashier.cashierName} />
                  <DetailField
                    label={t("cash.dailyClosingUi.colShifts")}
                    value={inspectedCashier.sessionNumbers.join(", ")}
                    mono
                  />
                  <DetailField
                    label={t("cash.dailyClosingUi.colSales")}
                    value={`${formatMoneyDisplay(inspectedCashier.salesTotal, currencyScale, currency)} (${inspectedCashier.salesCount})`}
                  />
                  <DetailField
                    label={getPosChipLabel("CASH")}
                    value={formatMoneyDisplay(inspectedCashier.cashSales, currencyScale, currency)}
                  />
                  <DetailField
                    label={`${getPosChipLabel("MMQR")} / ${getPosChipLabel("KPAY")}`}
                    value={`${formatMoneyDisplay(inspectedCashier.mmqrSales, currencyScale, currency)} / ${formatMoneyDisplay(inspectedCashier.kpaySales, currencyScale, currency)}`}
                  />
                  <DetailField
                    label={t("cash.expectedCashLabel")}
                    value={formatMoneyDisplay(
                      inspectedCashier.expectedClosingCash,
                      currencyScale,
                      currency,
                    )}
                  />
                  <DetailField
                    label={t("cash.actualCashLabel")}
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
                    label={t("cash.varianceLabel")}
                    value={
                      inspectedCashier.cashVariance != null
                        ? formatMoneyDisplay(inspectedCashier.cashVariance, currencyScale, currency)
                        : "—"
                    }
                  />
                </DetailSummaryGrid>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedCashierUserId(null)}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {t("common.close")}
                  </Button>
                </div>
              </div>
            ) : null}
          </ModalDialog>
        );
      })()}
    </>
  );
}
