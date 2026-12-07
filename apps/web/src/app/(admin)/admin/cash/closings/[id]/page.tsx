"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  EmptyState,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Textarea } from "@/components/ui/textarea";
import { getCustomPaymentMethodLabel } from "@/features/settings/payment-methods-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

function DailyClosingDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />;
}

export default function DailyClosingDetailPage() {
  return (
    <Suspense fallback={<DailyClosingDetailFallback />}>
      <DailyClosingDetailContent />
    </Suspense>
  );
}

function DailyClosingDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session: authSession, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { paymentMethods, getPosChipLabel, isMethodEnabled } = useTenantPaymentMethods();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const closingId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/cash?tab=daily-closing",
  );

  const canDailyClosingRead =
    hasPermission("cash.closing.confirm") ||
    hasPermission("cash.closing.reopen") ||
    hasPermission("cash.session.view_all") ||
    hasPermission("reports.read");
  const canReopen = hasPermission("cash.closing.reopen") && !isPosPinSession(authSession);
  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const detailQuery = useQuery({
    queryKey: ["daily-closing-detail", closingId],
    enabled: canDailyClosingRead && Boolean(closingId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/daily-closings/{id}", {
        params: { path: { id: closingId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.dailyClosingUi.loadDetailError")));
      }
      return data;
    },
  });

  const reopenMutation = useMutation({
    mutationFn: async () => {
      if (!closingId) {
        throw new Error(t("cash.dailyClosingUi.noClosingSelectedError"));
      }
      const trimmed = reopenReason.trim();
      if (trimmed.length < 5) {
        throw new Error(t("cash.dailyClosingUi.reopenReasonMinError"));
      }
      const body = { reason: trimmed };
      const { data, error } = await apiClient.POST("/api/v1/daily-closings/{id}/reopen", {
        params: {
          path: { id: closingId },
          header: { "Idempotency-Key": idempotency.getKey("reopen", { id: closingId, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.dailyClosingUi.reopenClosingError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("reopen");
      setReopenModalOpen(false);
      setReopenReason("");
      setReopenError(null);
      pushToast({
        title: t("cash.dailyClosingUi.toastReopenedDetail", {
          closingNumber: updated.closingNumber,
          businessDate: updated.businessDate,
        }),
        variant: "info",
      });
      void detailQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closings"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
    },
    onError: (err) => {
      setReopenError(
        err instanceof Error ? err.message : t("cash.dailyClosingUi.reopenClosingError"),
      );
    },
  });

  const detail = detailQuery.data;
  const snapshot = detail?.snapshot ?? null;
  const varianceCmp = detail ? compareDecimal(detail.cashVariance, "0") : 0;

  const breadcrumbs = [
    { label: t("pages.cash.title"), href: returnTo },
    { label: detail ? detail.closingNumber : t("detailNav.closingDetails") },
  ];

  if (!canDailyClosingRead) {
    return (
      <div className="space-y-3" data-testid="daily-closing-detail-page">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.closingDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.cash.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="cash.closing.confirm or reports.read" />
      </div>
    );
  }

  function handleReopenSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setReopenError(null);
    reopenMutation.mutate();
  }

  return (
    <div className="space-y-3" data-testid="daily-closing-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={
          detail
            ? `${detail.closingNumber} — ${detail.businessDate}`
            : t("detailNav.closingDetails")
        }
        subtitle={
          detail
            ? `${detail.branchCode} · ${detail.branchName} · ${t("cash.dailyClosing.confirmedByLabel")}: ${detail.confirmedByName} · ${t("cash.dailyClosing.reopenCountLabel")}: ${detail.reopenCount} · v${detail.version}`
            : undefined
        }
        badge={
          detail ? (
            <>
              <StatusBadge status={detail.status} size="md" />
              {snapshot ? (
                <StatusBadge
                  status={snapshot.metrics.managerReviewStatus}
                  label={`${t("cash.dailyClosing.managerReviewStatusLabel")}: ${localizeStatus(snapshot.metrics.managerReviewStatus)}`}
                />
              ) : null}
            </>
          ) : undefined
        }
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.cash.title") })}
        breadcrumbs={breadcrumbs}
        actions={
          detail && detail.status === "CONFIRMED" && canReopen ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="reopen-daily-closing-detail-button"
              onClick={() => {
                setReopenError(null);
                setReopenModalOpen(true);
              }}
              className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{t("cash.dailyClosing.reopenButton")}</span>
            </Button>
          ) : undefined
        }
      />

      {detailQuery.isLoading ? (
        <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />
      ) : detailQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("cash.dailyClosingUi.errorLoadingDetailTitle")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{detailQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !detail ? (
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="erp-type-body space-y-4">
          {detail.notes ? (
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle>{t("cash.dailyClosing.closingNotesLabel")}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-[var(--text-primary)]">{detail.notes}</p>
              </CardContent>
            </Card>
          ) : null}

          <MetricStrip
            ariaLabel={t("cash.dailyClosing.detailTitle")}
            columnsClassName="grid-cols-2 sm:grid-cols-4"
            items={[
              {
                id: "dcd-total-sales",
                label: t("cash.dailyClosing.totalSalesLabel"),
                value: formatMoneyDisplay(detail.totalSales, currencyScale, currency),
              },
              {
                id: "dcd-expected-cash",
                label: t("cash.expectedCashLabel"),
                value: formatMoneyDisplay(detail.expectedClosingCash, currencyScale, currency),
              },
              {
                id: "dcd-actual-cash",
                label: t("cash.actualCashLabel"),
                value: formatMoneyDisplay(detail.actualClosingCash, currencyScale, currency),
              },
              {
                id: "dcd-cash-variance",
                label: t("cash.varianceLabel"),
                value: formatMoneyDisplay(detail.cashVariance, currencyScale, currency),
                tone: varianceCmp === 0 ? "success" : varianceCmp < 0 ? "danger" : "warning",
              },
            ]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("cash.dailyClosing.salesSectionTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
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

                  const salesRows: Array<{ label: string; value: string }> = [
                    {
                      label: customCash
                        ? t("cash.dailyClosing.methodSalesLabel", { method: customCash })
                        : t("dashboard.cashSales"),
                      value: detail.cashSales,
                    },
                    ...(isMethodEnabled("MMQR") || compareDecimal(detail.mmqrSales, "0") > 0
                      ? [
                          {
                            label: customMmqr
                              ? t("cash.dailyClosing.methodSalesLabel", { method: customMmqr })
                              : t("cash.dailyClosing.mmqrSalesLabel"),
                            value: detail.mmqrSales,
                          },
                        ]
                      : []),
                    ...(isMethodEnabled("KPAY") || compareDecimal(detail.kpaySales, "0") > 0
                      ? [
                          {
                            label: customKpay
                              ? t("cash.dailyClosing.methodSalesLabel", { method: customKpay })
                              : t("cash.dailyClosing.kpaySalesLabel"),
                            value: detail.kpaySales,
                          },
                        ]
                      : []),
                    ...(bankEnabled || cardEnabled || compareDecimal(detail.bankCardSales, "0") > 0
                      ? [{ label: bankCardLabel, value: detail.bankCardSales }]
                      : []),
                    {
                      label: t("cash.dailyClosing.creditSalesLabel"),
                      value: detail.creditSales,
                    },
                    {
                      label: t("cash.dailyClosing.customerCollectionsLabel"),
                      value: detail.customerCollections,
                    },
                  ];
                  return salesRows.map((row) => (
                    <div key={row.label} className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">{row.label}</span>
                      <span className="erp-type-table-cell font-medium tabular-nums">
                        {formatMoneyDisplay(row.value, currencyScale, currency)}
                      </span>
                    </div>
                  ));
                })()}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>{t("cash.dailyClosing.cashEquationTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.openingCashLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium tabular-nums">
                    {formatMoneyDisplay(detail.openingCashTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.discountsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium tabular-nums">
                    {formatMoneyDisplay(detail.discountsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.refundsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium tabular-nums">
                    {formatMoneyDisplay(detail.refundsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.expensesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium tabular-nums">
                    {formatMoneyDisplay(detail.expensesTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.supplierPaymentsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium tabular-nums">
                    {formatMoneyDisplay(detail.supplierPaymentsTotal, currencyScale, currency)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {snapshot && snapshot.cashierSummaries.length > 0 ? (
            <Card variant="worklist">
              <CardHeader className="pb-2">
                <CardTitle id="closing-detail-cashier-summary-heading">
                  {t("cash.dailyClosing.cashierSummaryTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper
                  headingId="closing-detail-cashier-summary-heading"
                  mode="stack"
                  flush
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.cashier")}</th>
                        <th className="text-end">{t("cash.dailyClosingUi.colSales")}</th>
                        <th className="text-end">{t("cash.expectedCashLabel")}</th>
                        <th className="text-end">{t("cash.actualCashLabel")}</th>
                        <th className="text-end">{t("cash.varianceLabel")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.cashierSummaries.map((cs) => (
                        <tr key={cs.cashierUserId}>
                          <td
                            data-label={t("table.cashier")}
                            data-stack-primary
                            className="font-medium"
                          >
                            {cs.cashierName}
                          </td>
                          <td data-label={t("cash.dailyClosingUi.colSales")} className="text-end">
                            {formatMoneyDisplay(cs.salesTotal, currencyScale, currency)}
                          </td>
                          <td data-label={t("cash.expectedCashLabel")} className="text-end">
                            {formatMoneyDisplay(cs.expectedClosingCash, currencyScale, currency)}
                          </td>
                          <td data-label={t("cash.actualCashLabel")} className="text-end">
                            {cs.actualClosingCash != null
                              ? formatMoneyDisplay(cs.actualClosingCash, currencyScale, currency)
                              : "—"}
                          </td>
                          <td
                            data-label={t("cash.varianceLabel")}
                            className="text-end font-semibold"
                          >
                            {cs.cashVariance != null
                              ? formatMoneyDisplay(cs.cashVariance, currencyScale, currency)
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>{t("cash.dailyClosing.auditTimelineTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {detail.snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--text-muted)]">
                        v{snap.snapshotVersion}
                      </span>
                      <StatusBadge status={snap.action} />
                      <span className="font-medium text-[var(--text-primary)]">
                        {snap.actorName}
                      </span>
                    </div>
                    <span className="erp-type-caption">
                      {formatDisplayDateTime(snap.createdAt, locale)}
                    </span>
                  </div>
                  {snap.reason ? (
                    <p className="mt-1 text-[var(--text-secondary)]">{snap.reason}</p>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <ModalDialog
        open={reopenModalOpen}
        onClose={() => setReopenModalOpen(false)}
        title={t("cash.dailyClosing.reopenModalTitle")}
        description={t("cash.dailyClosing.reopenModalDesc")}
        testId="reopen-daily-closing-detail-modal"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-4">
          {reopenError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.dailyClosingUi.cannotReopenTitle")}</AlertTitle>
              <AlertDescription>{reopenError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="detail-reopen-closing-reason">
              {t("cash.dailyClosing.reopenReasonLabel")}
            </Label>
            <Textarea
              id="detail-reopen-closing-reason"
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
              data-testid="detail-submit-reopen-closing"
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {reopenMutation.isPending
                ? t("cash.dailyClosing.reopening")
                : t("cash.dailyClosing.reopenButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
