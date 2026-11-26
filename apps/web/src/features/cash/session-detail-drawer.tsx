"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardEdit } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { computeDenominationLinesPreview, sumNonCashPaymentsTotal } from "./cash-helpers";
import { DenominationCounter } from "./denomination-counter";

type CashierSessionDto = components["schemas"]["CashierSessionDto"];

interface SessionDetailDrawerProps {
  readonly open: boolean;
  readonly sessionId: string | null;
  readonly onClose: () => void;
  readonly onUpdated: (updated: CashierSessionDto) => void;
}

export function SessionDetailDrawer({
  open,
  sessionId,
  onClose,
  onUpdated,
}: SessionDetailDrawerProps) {
  const { session: authSession, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const c = t.cash;

  const canReview = hasPermission("cash.session.review");
  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reviewNotes, setReviewNotes] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionQuantities, setCorrectionQuantities] = useState<Record<string, number>>({});
  const [correctionReason, setCorrectionReason] = useState("");

  const summaryQuery = useQuery({
    queryKey: ["cashier-session-summary", sessionId],
    enabled: open && Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/{id}/summary", {
        params: { path: { id: sessionId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load session summary."));
      }
      return data;
    },
  });

  const denomsQuery = useQuery({
    queryKey: ["cash-denominations"],
    enabled: open && correctionModalOpen,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/denominations");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load denominations."));
      }
      return data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error("No session selected.");
      }
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/review", {
        params: { path: { id: sessionId } },
        body: { ...(reviewNotes.trim() ? { notes: reviewNotes.trim() } : {}) },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to approve session review."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReviewNotes("");
      setActionError(null);
      pushToast({
        title: `Reviewed and confirmed ${updated.sessionNumber}.`,
        variant: "success",
      });
      void summaryQuery.refetch();
      onUpdated(updated);
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to review session.");
    },
  });

  const correctionMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error("No session selected.");
      }
      const denoms = denomsQuery.data ?? [];
      const preview = computeDenominationLinesPreview(denoms, correctionQuantities, currencyScale);
      if (correctionReason.trim().length < 3) {
        throw new Error("Correction reason must be at least 3 characters.");
      }
      const { data, error } = await apiClient.POST(
        "/api/v1/cashier-sessions/{id}/closing-corrections",
        {
          params: { path: { id: sessionId } },
          body: {
            denominations: preview.lines.map((l) => ({
              value: l.value,
              quantity: l.quantity,
            })),
            reason: correctionReason.trim(),
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to record closing correction."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setCorrectionModalOpen(false);
      setCorrectionQuantities({});
      setCorrectionReason("");
      setActionError(null);
      pushToast({
        title: `Closing correction recorded on ${updated.sessionNumber}.`,
        variant: "info",
      });
      void summaryQuery.refetch();
      onUpdated(updated);
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to apply correction.");
    },
  });

  const summary = summaryQuery.data;
  const sessionRow = summary?.session;
  const isSelfOperated = Boolean(sessionRow) && sessionRow?.cashierUserId === authSession?.user.id;
  const canPerformManagerActions =
    Boolean(sessionRow) && canReview && sessionRow?.status === "CLOSED";

  const nonCashTotal = summary
    ? sumNonCashPaymentsTotal(summary.paymentsByMethod, currencyScale)
    : "0";

  function handleCorrectionSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setActionError(null);
    correctionMutation.mutate();
  }

  return (
    <>
      <SlideOverDrawer
        open={open}
        onClose={onClose}
        size="lg"
        testId="cash-session-detail-drawer"
        title={
          sessionRow ? `${sessionRow.sessionNumber} — ${sessionRow.cashierName}` : "Session Detail"
        }
        description={
          sessionRow
            ? `${sessionRow.branchCode} (${sessionRow.cashDrawerName}) · ${sessionRow.businessDate}`
            : undefined
        }
      >
        {summaryQuery.isLoading ? (
          <TableSkeleton rows={6} columns={3} label={t.actions.loading} />
        ) : !summary || !sessionRow ? (
          <EmptyState title={t.emptyStates.noRecords} />
        ) : (
          <div className="space-y-4 text-xs">
            {actionError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Session review error</AlertTitle>
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            ) : null}

            {/* Reconciliation Summary Cards */}
            <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{t.table.status}</p>
                <div className="mt-1">
                  <StatusBadge
                    status={sessionRow.status}
                    label={localizeStatus(sessionRow.status)}
                  />
                </div>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{c.openingFloatLabel}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(sessionRow.openingFloat, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{c.expectedCashLabel}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(
                    sessionRow.expectedClosingCash ?? summary.expectedCash,
                    currencyScale,
                    currency,
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">{c.varianceLabel}</p>
                {(() => {
                  const cashVariance = sessionRow.cashVariance ?? null;
                  return (
                    <p
                      className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                        cashVariance === null
                          ? "text-[var(--text-muted)]"
                          : compareDecimal(cashVariance, "0") === 0
                            ? "text-[var(--status-success-fg)]"
                            : compareDecimal(cashVariance, "0") < 0
                              ? "text-[var(--status-danger-fg)]"
                              : "text-[var(--status-warning-fg)]"
                      }`}
                    >
                      {cashVariance !== null
                        ? formatMoneyDisplay(cashVariance, currencyScale, currency)
                        : "Pending close"}
                    </p>
                  );
                })()}
              </div>
            </div>

            {sessionRow.actualClosingCash != null || sessionRow.varianceReason ? (
              <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                {sessionRow.actualClosingCash != null ? (
                  <p>
                    <span className="font-semibold">{c.actualCashLabel}: </span>
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(sessionRow.actualClosingCash, currencyScale, currency)}
                    </span>
                    {sessionRow.closeReason ? ` (${localizeStatus(sessionRow.closeReason)})` : ""}
                  </p>
                ) : null}
                {sessionRow.varianceReason ? (
                  <p>
                    <span className="font-semibold">{c.varianceReasonLabel}: </span>
                    <span>{sessionRow.varianceReason}</span>
                  </p>
                ) : null}
                {sessionRow.handoverDifference != null ? (
                  <p>
                    <span className="font-semibold">Handover difference: </span>
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(sessionRow.handoverDifference, currencyScale, currency)}
                    </span>
                    {sessionRow.handoverNote ? ` — ${sessionRow.handoverNote}` : ""}
                  </p>
                ) : null}
                {sessionRow.reviewNotes ? (
                  <p>
                    <span className="font-semibold">Review note: </span>
                    <span>{sessionRow.reviewNotes}</span>
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Non-Cash & Digital Methods Breakdown */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  {c.nonCashBreakdownTitle}
                </h3>
                <span className="font-mono text-xs font-semibold text-[var(--accent-interactive)] tabular-nums">
                  {c.nonCashTotalLabel}: {formatMoneyDisplay(nonCashTotal, currencyScale, currency)}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">{c.nonCashNote}</p>
              {summary.paymentsByMethod.length === 0 ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] p-2.5 text-[var(--text-muted)]">
                  No payments recorded in this session.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-3">
                  {summary.paymentsByMethod.map((pm) => (
                    <div
                      key={pm.paymentMethod}
                      className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2"
                    >
                      <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {localizeStatus(pm.paymentMethod)} ({pm.count})
                      </p>
                      <p className="font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cash Movements */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                {c.movementsTitle} ({summary.movements.length})
              </h3>
              {summary.movements.length === 0 ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] p-2.5 text-[var(--text-muted)]">
                  No physical cash movements recorded.
                </p>
              ) : (
                <div className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                  {summary.movements.map((mov) => (
                    <div key={mov.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <StatusBadge
                            status={mov.movementType}
                            label={localizeStatus(mov.movementType)}
                          />
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {new Date(mov.occurredAt).toLocaleTimeString()}
                          </span>
                        </div>
                        {mov.reason ? (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                            {mov.reason}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                          mov.direction === "IN"
                            ? "text-[var(--status-success-fg)]"
                            : "text-[var(--status-danger-fg)]"
                        }`}
                      >
                        {mov.direction === "IN" ? "+" : "-"}
                        {formatMoneyDisplay(mov.amount, currencyScale, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Count Audit History */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                {c.countsHistoryTitle} ({summary.counts.length})
              </h3>
              <div className="space-y-2">
                {summary.counts.map((cnt) => (
                  <details
                    key={cnt.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium">
                      <span>
                        {localizeStatus(cnt.countType)} · {new Date(cnt.countedAt).toLocaleString()}
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatMoneyDisplay(cnt.totalAmount, currencyScale, currency)}
                      </span>
                    </summary>
                    {cnt.notes ? (
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{cnt.notes}</p>
                    ) : null}
                    <div className="mt-2 grid grid-cols-2 gap-1 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] sm:grid-cols-3">
                      {cnt.lines
                        .filter((l) => l.quantity > 0)
                        .map((l) => (
                          <span key={l.id} className="tabular-nums">
                            {formatMoneyDisplay(l.denominationValue, currencyScale, currency)} ×{" "}
                            {l.quantity} ={" "}
                            {formatMoneyDisplay(l.lineTotal, currencyScale, currency)}
                          </span>
                        ))}
                    </div>
                  </details>
                ))}
              </div>
            </div>

            {/* Manager Review & Closing Correction Controls */}
            {canPerformManagerActions ? (
              <section className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <h3 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                  Manager Reconciliation & Approval
                </h3>
                {isSelfOperated ? (
                  <Alert>
                    <AlertTitle>{c.managerApprovalTitle}</AlertTitle>
                    <AlertDescription>{c.selfReviewBlockedHint}</AlertDescription>
                  </Alert>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="review-session-notes">{c.reviewNotesLabel}</Label>
                      <Input
                        id="review-session-notes"
                        value={reviewNotes}
                        onChange={(event) => setReviewNotes(event.target.value)}
                        placeholder="Verified physical count & digital settlement slips"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="session-closing-correction-trigger"
                        onClick={() => setCorrectionModalOpen(true)}
                        className="gap-1.5"
                      >
                        <ClipboardEdit className="size-3.5" aria-hidden="true" />
                        <span>{c.correctionButton}</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        data-testid="session-review-approve-button"
                        disabled={reviewMutation.isPending}
                        onClick={() => reviewMutation.mutate()}
                        className="gap-1.5"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>
                          {reviewMutation.isPending ? "Approving..." : c.reviewApproveButton}
                        </span>
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            ) : null}
          </div>
        )}
      </SlideOverDrawer>

      {/* Sibling Closing Correction Modal (outside drawer forms) */}
      <ModalDialog
        open={correctionModalOpen}
        onClose={() => {
          if (!correctionMutation.isPending) {
            setCorrectionModalOpen(false);
          }
        }}
        closeOnBackdropClick={!correctionMutation.isPending}
        maxWidthClassName="max-w-xl"
        title={c.correctionButton}
        description="Appends an auditable CLOSING_CORRECTION count and updates variance without erasing original history."
        testId="cash-closing-correction-modal"
      >
        <form onSubmit={handleCorrectionSubmit} className="space-y-4">
          <DenominationCounter
            denominations={denomsQuery.data ?? []}
            quantities={correctionQuantities}
            onChange={(val, qty) => setCorrectionQuantities((prev) => ({ ...prev, [val]: qty }))}
            currency={currency}
            currencyScale={currencyScale}
            totalLabel={c.actualCashLabel}
            disabled={correctionMutation.isPending}
            testIdPrefix="corr-denom"
          />

          <div className="space-y-1.5">
            <Label htmlFor="correction-reason">{c.correctionReasonLabel}</Label>
            <Input
              id="correction-reason"
              value={correctionReason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setCorrectionReason(event.target.value)}
              placeholder="Found uncounted 5,000 note under drawer tray"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={correctionMutation.isPending}
              onClick={() => setCorrectionModalOpen(false)}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              data-testid="correction-submit-button"
              disabled={correctionMutation.isPending}
            >
              {correctionMutation.isPending ? "Saving..." : c.correctionButton}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
