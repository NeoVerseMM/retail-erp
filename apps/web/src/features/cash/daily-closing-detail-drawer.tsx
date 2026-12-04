"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, MetricStrip, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

type DailyClosingDetailDto = components["schemas"]["DailyClosingDetailDto"];

interface DailyClosingDetailDrawerProps {
  readonly open: boolean;
  readonly closingId: string | null;
  readonly onClose: () => void;
  readonly onUpdated: (updated: DailyClosingDetailDto) => void;
}

export function DailyClosingDetailDrawer({
  open,
  closingId,
  onClose,
  onUpdated,
}: DailyClosingDetailDrawerProps) {
  const { session: authSession, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReopen = hasPermission("cash.closing.reopen") && !isPosPinSession(authSession);
  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const detailQuery = useQuery({
    queryKey: ["daily-closing-detail", closingId],
    enabled: open && Boolean(closingId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/daily-closings/{id}", {
        params: { path: { id: closingId! } },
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
      onUpdated(updated);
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

  function handleReopenSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setReopenError(null);
    reopenMutation.mutate();
  }

  return (
    <>
      <SlideOverDrawer
        open={open}
        onClose={onClose}
        size="lg"
        testId="daily-closing-detail-drawer"
        title={
          detail
            ? `${detail.closingNumber} — ${detail.businessDate}`
            : t("cash.dailyClosing.detailTitle")
        }
        description={
          detail
            ? `${detail.branchCode} · ${detail.branchName} · ${t("cash.dailyClosing.confirmedByLabel")}: ${detail.confirmedByName}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />
        ) : detailQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.dailyClosingUi.errorLoadingDetailTitle")}</AlertTitle>
            <AlertDescription>{detailQuery.error.message}</AlertDescription>
          </Alert>
        ) : !detail ? (
          <EmptyState title={t("emptyStates.noRecords")} />
        ) : (
          <div className="erp-type-body space-y-4">
            <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={detail.status} label={localizeStatus(detail.status)} />
                {snapshot ? (
                  <StatusBadge
                    status={snapshot.metrics.managerReviewStatus}
                    label={`${t("cash.dailyClosing.managerReviewStatusLabel")}: ${localizeStatus(snapshot.metrics.managerReviewStatus)}`}
                  />
                ) : null}
                <span className="erp-type-caption text-[var(--text-secondary)]">
                  {t("cash.dailyClosing.reopenCountLabel")}: {detail.reopenCount} · v
                  {detail.version}
                </span>
              </div>
              {detail.status === "CONFIRMED" && canReopen ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="drawer-reopen-daily-closing-button"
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

            {detail.notes ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("cash.dailyClosing.closingNotesLabel")}
                </p>
                <p className="mt-1 text-[var(--text-primary)]">{detail.notes}</p>
              </div>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="erp-type-subsection-title">
                  {t("cash.dailyClosing.salesSectionTitle")}
                </p>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{t("dashboard.cashSales")}</span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.cashSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.mmqrSalesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.mmqrSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.kpaySalesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.kpaySales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.bankCardSalesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.bankCardSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.creditSalesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.creditSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.customerCollectionsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.customerCollections, currencyScale, currency)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="erp-type-subsection-title">
                  {t("cash.dailyClosing.cashEquationTitle")}
                </p>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.openingCashLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.openingCashTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.discountsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.discountsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.refundsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.refundsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.expensesLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.expensesTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.dailyClosing.supplierPaymentsLabel")}
                  </span>
                  <span className="erp-type-table-cell font-medium">
                    {formatMoneyDisplay(detail.supplierPaymentsTotal, currencyScale, currency)}
                  </span>
                </div>
              </div>
            </div>

            {snapshot && snapshot.cashierSummaries.length > 0 ? (
              <div className="space-y-2">
                <h3 id="drawer-cashier-summary-heading" className="erp-type-subsection-title">
                  {t("cash.dailyClosing.cashierSummaryTitle")}
                </h3>
                <ResponsiveTableWrapper
                  headingId="drawer-cashier-summary-heading"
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
              </div>
            ) : null}

            <div className="space-y-2">
              <h3 className="erp-type-subsection-title">
                {t("cash.dailyClosing.auditTimelineTitle")}
              </h3>
              <div className="space-y-2">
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
                        <StatusBadge status={snap.action} label={localizeStatus(snap.action)} />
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
              </div>
            </div>
          </div>
        )}
      </SlideOverDrawer>

      <ModalDialog
        open={reopenModalOpen}
        onClose={() => setReopenModalOpen(false)}
        title={t("cash.dailyClosing.reopenModalTitle")}
        description={t("cash.dailyClosing.reopenModalDesc")}
        testId="drawer-reopen-daily-closing-modal"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-4">
          {reopenError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.dailyClosingUi.cannotReopenTitle")}</AlertTitle>
              <AlertDescription>{reopenError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="drawer-reopen-closing-reason">
              {t("cash.dailyClosing.reopenReasonLabel")}
            </Label>
            <Textarea
              id="drawer-reopen-closing-reason"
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
              data-testid="drawer-submit-reopen-closing"
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {reopenMutation.isPending
                ? t("cash.dailyClosing.reopening")
                : t("cash.dailyClosing.reopenButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
