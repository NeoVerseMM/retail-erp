"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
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
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const c = t.cash;
  const dc = c.dailyClosing;

  const canReopen = hasPermission("cash.closing.reopen") && !isPosPinSession(authSession);
  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["daily-closing-detail", closingId],
    enabled: open && Boolean(closingId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/daily-closings/{id}", {
        params: { path: { id: closingId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load daily closing details."));
      }
      return data;
    },
  });

  const reopenMutation = useMutation({
    mutationFn: async () => {
      if (!closingId) {
        throw new Error("No daily closing selected.");
      }
      const trimmed = reopenReason.trim();
      if (trimmed.length < 5) {
        throw new Error("Reopen reason must be at least 5 characters.");
      }
      const { data, error } = await apiClient.POST("/api/v1/daily-closings/{id}/reopen", {
        params: {
          path: { id: closingId },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: { reason: trimmed },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to reopen daily closing."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReopenModalOpen(false);
      setReopenReason("");
      setReopenError(null);
      pushToast({
        title: `Reopened ${updated.closingNumber} (${updated.businessDate}).`,
        variant: "info",
      });
      void detailQuery.refetch();
      onUpdated(updated);
    },
    onError: (err) => {
      setReopenError(err instanceof Error ? err.message : "Failed to reopen daily closing.");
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
        title={detail ? `${detail.closingNumber} — ${detail.businessDate}` : dc.detailTitle}
        description={
          detail
            ? `${detail.branchCode} · ${detail.branchName} · ${dc.confirmedByLabel}: ${detail.confirmedByName}`
            : undefined
        }
      >
        {detailQuery.isLoading ? (
          <TableSkeleton rows={6} columns={3} label={t.actions.loading} />
        ) : !detail ? (
          <EmptyState title={t.emptyStates.noRecords} />
        ) : (
          <div className="space-y-4 text-xs">
            <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={detail.status} label={localizeStatus(detail.status)} />
                {snapshot ? (
                  <StatusBadge
                    status={snapshot.metrics.managerReviewStatus}
                    label={`${dc.managerReviewStatusLabel}: ${localizeStatus(snapshot.metrics.managerReviewStatus)}`}
                  />
                ) : null}
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {dc.reopenCountLabel}: {detail.reopenCount} · v{detail.version}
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
                  className="gap-1.5"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>{dc.reopenButton}</span>
                </Button>
              ) : null}
            </div>

            {detail.notes ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {dc.closingNotesLabel}
                </p>
                <p className="mt-1 text-[var(--text-primary)]">{detail.notes}</p>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">{dc.totalSalesLabel}</p>
                <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.totalSales, currencyScale, currency)}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">{c.expectedCashLabel}</p>
                <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.expectedClosingCash, currencyScale, currency)}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">{c.actualCashLabel}</p>
                <p className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.actualClosingCash, currencyScale, currency)}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="text-[11px] text-[var(--text-muted)]">{c.varianceLabel}</p>
                <p
                  className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                    varianceCmp === 0
                      ? "text-[var(--status-success-fg)]"
                      : varianceCmp < 0
                        ? "text-[var(--status-danger-fg)]"
                        : "text-[var(--status-warning-fg)]"
                  }`}
                >
                  {formatMoneyDisplay(detail.cashVariance, currencyScale, currency)}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="font-semibold text-[var(--text-primary)]">{dc.salesSectionTitle}</p>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.cashSalesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.cashSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.mmqrSalesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.mmqrSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.kpaySalesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.kpaySales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.bankCardSalesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.bankCardSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.creditSalesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.creditSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {dc.customerCollectionsLabel}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.customerCollections, currencyScale, currency)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <p className="font-semibold text-[var(--text-primary)]">{dc.cashEquationTitle}</p>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.openingCashLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.openingCashTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.discountsLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.discountsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.refundsLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.refundsTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.expensesLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.expensesTotal, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{dc.supplierPaymentsLabel}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(detail.supplierPaymentsTotal, currencyScale, currency)}
                  </span>
                </div>
              </div>
            </div>

            {snapshot && snapshot.cashierSummaries.length > 0 ? (
              <div className="space-y-2">
                <h3
                  id="drawer-cashier-summary-heading"
                  className="font-semibold text-[var(--text-primary)]"
                >
                  {dc.cashierSummaryTitle}
                </h3>
                <ResponsiveTableWrapper
                  headingId="drawer-cashier-summary-heading"
                  mode="scroll"
                  flush
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Cashier</th>
                        <th className="text-end">Sales</th>
                        <th className="text-end">{c.expectedCashLabel}</th>
                        <th className="text-end">{c.actualCashLabel}</th>
                        <th className="text-end">{c.varianceLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.cashierSummaries.map((cs) => (
                        <tr key={cs.cashierUserId}>
                          <td className="font-medium">{cs.cashierName}</td>
                          <td className="text-end font-mono tabular-nums">
                            {formatMoneyDisplay(cs.salesTotal, currencyScale, currency)}
                          </td>
                          <td className="text-end font-mono tabular-nums">
                            {formatMoneyDisplay(cs.expectedClosingCash, currencyScale, currency)}
                          </td>
                          <td className="text-end font-mono tabular-nums">
                            {cs.actualClosingCash != null
                              ? formatMoneyDisplay(cs.actualClosingCash, currencyScale, currency)
                              : "—"}
                          </td>
                          <td className="text-end font-mono font-semibold tabular-nums">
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
              <h3 className="font-semibold text-[var(--text-primary)]">{dc.auditTimelineTitle}</h3>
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
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(snap.createdAt).toLocaleString()}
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
        title={dc.reopenModalTitle}
        description={dc.reopenModalDesc}
        testId="drawer-reopen-daily-closing-modal"
      >
        <form onSubmit={handleReopenSubmit} className="space-y-4">
          {reopenError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Cannot reopen closing</AlertTitle>
              <AlertDescription>{reopenError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="drawer-reopen-closing-reason">{dc.reopenReasonLabel}</Label>
            <Textarea
              id="drawer-reopen-closing-reason"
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
              data-testid="drawer-submit-reopen-closing"
            >
              {reopenMutation.isPending ? dc.reopening : dc.reopenButton}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
