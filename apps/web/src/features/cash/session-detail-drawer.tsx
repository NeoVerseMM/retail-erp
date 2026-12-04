"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardEdit, Clock, XCircle } from "lucide-react";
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
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { CashSessionCloseDialog } from "./cash-session-close-dialog";
import { parseSimpleCashInput, sumNonCashPaymentsTotal } from "./cash-helpers";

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
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReview = hasPermission("cash.session.review");
  const canOperate = hasPermission("cash.session.operate");
  const currency = authSession?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = authSession?.tenant?.currencyScale ?? 0;

  const [reviewNotes, setReviewNotes] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [correctedActualCashInput, setCorrectedActualCashInput] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");

  function handleCloseDrawer(): void {
    setReviewNotes("");
    setActionError(null);
    setCloseModalOpen(false);
    setCorrectionModalOpen(false);
    setCorrectionError(null);
    setCorrectedActualCashInput("");
    setCorrectionReason("");
    onClose();
  }

  const summaryQuery = useQuery({
    queryKey: ["cashier-session-summary", sessionId],
    enabled: open && Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/{id}/summary", {
        params: { path: { id: sessionId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.loadSessionSummaryError")));
      }
      return data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async (decision: "APPROVED" | "REJECTED") => {
      if (!sessionId) {
        throw new Error(t("cash.detailDrawer.noSessionSelectedError"));
      }
      if (decision === "REJECTED" && reviewNotes.trim().length < 3) {
        throw new Error(t("cash.rejectReasonRequiredHint"));
      }
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/review", {
        params: { path: { id: sessionId } },
        body: {
          decision,
          ...(reviewNotes.trim() ? { notes: reviewNotes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.detailDrawer.submitReviewError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReviewNotes("");
      setActionError(null);
      pushToast({
        title: t(
          updated.status === "REJECTED"
            ? "cash.detailDrawer.toastRejectedSession"
            : "cash.detailDrawer.toastReviewedSession",
          { sessionNumber: updated.sessionNumber },
        ),
        variant: updated.status === "REJECTED" ? "info" : "success",
      });
      void summaryQuery.refetch();
      onUpdated(updated);
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : t("cash.detailDrawer.submitReviewError"));
    },
  });

  const parsedCorrectionCash = parseSimpleCashInput(
    correctedActualCashInput,
    currencyScale,
    t("cash.actualCashLabel"),
  );

  const correctionMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error(t("cash.detailDrawer.noSessionSelectedError"));
      }
      if (!parsedCorrectionCash.valid || parsedCorrectionCash.normalized === null) {
        throw new Error(
          parsedCorrectionCash.error ?? t("cash.detailDrawer.enterCorrectedCashError"),
        );
      }
      if (correctionReason.trim().length < 3) {
        throw new Error(t("cash.detailDrawer.correctionReasonError"));
      }
      const { data, error } = await apiClient.POST(
        "/api/v1/cashier-sessions/{id}/closing-corrections",
        {
          params: { path: { id: sessionId } },
          body: {
            actualClosingCash: parsedCorrectionCash.normalized,
            reason: correctionReason.trim(),
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, t("cash.detailDrawer.recordCorrectionError")),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setCorrectionModalOpen(false);
      setCorrectionError(null);
      setCorrectedActualCashInput("");
      setCorrectionReason("");
      setActionError(null);
      pushToast({
        title: t("cash.detailDrawer.toastCorrectionRecorded", {
          sessionNumber: updated.sessionNumber,
        }),
        variant: "info",
      });
      void summaryQuery.refetch();
      onUpdated(updated);
    },
    onError: (err) => {
      setCorrectionError(
        err instanceof Error ? err.message : t("cash.detailDrawer.applyCorrectionError"),
      );
    },
  });

  const summary = summaryQuery.data;
  const sessionRow = summary?.session;
  const activeMembership =
    authSession?.memberships?.find((m) => m.tenantId === authSession.tenant?.id) ?? null;
  const isOwnerAdmin = Boolean(activeMembership?.isOwner) && authSession?.sessionKind !== "POS_PIN";
  const isSelfOperated =
    Boolean(sessionRow) &&
    (sessionRow?.cashierUserId === authSession?.user.id ||
      sessionRow?.closedById === authSession?.user.id);
  const isBlockedBySelfReview = isSelfOperated && !isOwnerAdmin;
  const canPerformReviewDecision =
    Boolean(sessionRow) && canReview && sessionRow?.status === "CLOSED";
  const canApplyCorrection = Boolean(sessionRow) && canReview && sessionRow?.status !== "OPEN";
  const canCloseOpenSession =
    Boolean(sessionRow) &&
    sessionRow?.status === "OPEN" &&
    canOperate &&
    (sessionRow?.cashierUserId === authSession?.user.id || canReview);

  const nonCashTotal = summary
    ? sumNonCashPaymentsTotal(summary.paymentsByMethod, currencyScale)
    : "0";

  function handleCorrectionSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setCorrectionError(null);
    correctionMutation.mutate();
  }

  return (
    <>
      <SlideOverDrawer
        open={open}
        onClose={handleCloseDrawer}
        size="lg"
        testId="cash-session-detail-drawer"
        title={
          sessionRow
            ? `${sessionRow.sessionNumber} — ${sessionRow.cashierName}`
            : t("cash.detailDrawer.fallbackTitle")
        }
        description={
          sessionRow
            ? `${sessionRow.branchCode} (${sessionRow.cashDrawerName}) · ${sessionRow.businessDate}`
            : undefined
        }
      >
        {summaryQuery.isLoading ? (
          <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />
        ) : summaryQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.detailDrawer.errorLoadingTitle")}</AlertTitle>
            <AlertDescription>{summaryQuery.error.message}</AlertDescription>
          </Alert>
        ) : !summary || !sessionRow ? (
          <EmptyState title={t("emptyStates.noRecords")} />
        ) : (
          <div className="erp-type-body space-y-4">
            {actionError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("cash.detailDrawer.reviewErrorTitle")}</AlertTitle>
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            ) : null}

            {/* Reconciliation Summary Cards */}
            <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-4">
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("table.status")}</p>
                <div className="mt-1">
                  <StatusBadge
                    status={sessionRow.status}
                    label={localizeStatus(sessionRow.status)}
                  />
                </div>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("table.openingFloat")}</p>
                <p className="erp-type-financial-amount mt-1">
                  {formatMoneyDisplay(sessionRow.openingFloat, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("cash.expectedCashLabel")}
                </p>
                <p className="erp-type-financial-amount mt-1">
                  {formatMoneyDisplay(
                    sessionRow.expectedClosingCash ?? summary.expectedCash,
                    currencyScale,
                    currency,
                  )}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("cash.varianceLabel")}</p>
                {(() => {
                  const cashVariance = sessionRow.cashVariance ?? null;
                  return (
                    <p
                      className={`erp-type-financial-amount mt-1 ${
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
                        : t("cash.detailDrawer.pendingCloseLabel")}
                    </p>
                  );
                })()}
              </div>
            </div>

            {sessionRow.actualClosingCash != null ||
            sessionRow.varianceReason ||
            sessionRow.openingNote ||
            sessionRow.closingNote ||
            sessionRow.designatedNextFloat ||
            sessionRow.floatOverrideReason ||
            sessionRow.handoverDifference != null ||
            sessionRow.reviewNotes ? (
              <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                {sessionRow.openingNote ? (
                  <p>
                    <span className="font-semibold">{t("cash.openingNoteLabel")}: </span>
                    <span>{sessionRow.openingNote}</span>
                  </p>
                ) : null}
                {sessionRow.floatOverrideReason ? (
                  <p>
                    <span className="font-semibold">{t("cash.floatOverrideReasonLabel")}: </span>
                    <span>{sessionRow.floatOverrideReason}</span>
                  </p>
                ) : null}
                {sessionRow.actualClosingCash != null ? (
                  <p>
                    <span className="font-semibold">{t("cash.actualCashLabel")}: </span>
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.actualClosingCash, currencyScale, currency)}
                    </span>
                    {sessionRow.closeReason ? ` (${localizeStatus(sessionRow.closeReason)})` : ""}
                  </p>
                ) : null}
                {sessionRow.designatedNextFloat != null ? (
                  <p>
                    <span className="font-semibold">{t("cash.designatedNextFloatLabel")}: </span>
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.designatedNextFloat, currencyScale, currency)}
                    </span>
                  </p>
                ) : null}
                {sessionRow.varianceReason ? (
                  <p>
                    <span className="font-semibold">{t("cash.varianceReasonLabel")}: </span>
                    <span>{sessionRow.varianceReason}</span>
                  </p>
                ) : null}
                {sessionRow.closingNote ? (
                  <p>
                    <span className="font-semibold">{t("cash.closingNoteLabel")}: </span>
                    <span>{sessionRow.closingNote}</span>
                  </p>
                ) : null}
                {sessionRow.handoverDifference != null ? (
                  <p>
                    <span className="font-semibold">
                      {t("cash.detailDrawer.handoverDiffLabel")}{" "}
                    </span>
                    {sessionRow.handoverExpectedAmount != null ? (
                      <span className="tabular-nums">
                        {t("table.expected")}{" "}
                        {formatMoneyDisplay(
                          sessionRow.handoverExpectedAmount,
                          currencyScale,
                          currency,
                        )}{" "}
                        · {t("cash.detailDrawer.diffShortLabel")}{" "}
                      </span>
                    ) : null}
                    <span className="tabular-nums">
                      {formatMoneyDisplay(sessionRow.handoverDifference, currencyScale, currency)}
                    </span>
                    {sessionRow.handoverNote ? ` — ${sessionRow.handoverNote}` : ""}
                  </p>
                ) : null}
                {sessionRow.reviewDecision || sessionRow.reviewNotes ? (
                  <p>
                    <span className="font-semibold">
                      {t("cash.detailDrawer.reviewPrefix")}
                      {sessionRow.reviewDecision ? ` (${sessionRow.reviewDecision})` : ""}:{" "}
                    </span>
                    {sessionRow.reviewedByName ? <span>{sessionRow.reviewedByName} · </span> : null}
                    <span>{sessionRow.reviewNotes ?? "—"}</span>
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Non-Cash & Digital Methods Breakdown */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="erp-type-label text-[var(--text-secondary)]">
                  {t("cash.nonCashBreakdownTitle")}
                </h3>
                <span className="erp-type-label font-semibold text-[var(--accent-interactive)] tabular-nums">
                  {t("cash.nonCashTotalLabel")}:{" "}
                  {formatMoneyDisplay(nonCashTotal, currencyScale, currency)}
                </span>
              </div>
              <p className="erp-type-caption">{t("cash.nonCashNote")}</p>
              {summary.paymentsByMethod.length === 0 ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] p-2.5 text-[var(--text-muted)]">
                  {t("cash.detailDrawer.noPaymentsRecorded")}
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-3">
                  {summary.paymentsByMethod.map((pm) => (
                    <div
                      key={pm.paymentMethod}
                      className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2"
                    >
                      <p className="erp-type-label text-[var(--text-secondary)]">
                        {localizeStatus(pm.paymentMethod)} ({pm.count})
                      </p>
                      <p className="erp-type-financial-amount">
                        {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cash Movements */}
            <div className="space-y-1.5">
              <h3 className="erp-type-label text-[var(--text-secondary)]">
                {t("cash.movementsTitle")} ({summary.movements.length})
              </h3>
              {summary.movements.length === 0 ? (
                <p className="erp-surface-subtle rounded-[var(--radius-md)] p-2.5 text-[var(--text-muted)]">
                  {t("cash.detailDrawer.noMovementsRecorded")}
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
                          <span className="erp-type-caption">
                            {formatDisplayDateTime(mov.occurredAt, locale)}
                          </span>
                        </div>
                        {mov.reason ? (
                          <p className="erp-type-helper-text mt-0.5 break-words text-[var(--text-secondary)]">
                            {mov.reason}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={`erp-type-body-strong shrink-0 ${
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
              <h3 className="erp-type-label text-[var(--text-secondary)]">
                {t("cash.countsHistoryTitle")} ({summary.counts.length})
              </h3>
              <div className="space-y-2">
                {summary.counts.map((cnt) => (
                  <details
                    key={cnt.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <summary className="flex cursor-pointer items-center justify-between gap-2 font-medium">
                      <span>
                        {localizeStatus(cnt.countType)} ·{" "}
                        {formatDisplayDateTime(cnt.countedAt, locale)}
                      </span>
                      <span className="erp-type-body-strong">
                        {formatMoneyDisplay(cnt.totalAmount, currencyScale, currency)}
                      </span>
                    </summary>
                    {cnt.notes ? (
                      <p className="erp-type-helper-text mt-1 text-[var(--text-secondary)]">
                        {cnt.notes}
                      </p>
                    ) : null}
                    {cnt.lines.some((l) => l.quantity > 0) ? (
                      <div className="erp-type-caption mt-2 grid grid-cols-2 gap-1 border-t border-[var(--border-subtle)] pt-2 sm:grid-cols-3">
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
                    ) : null}
                  </details>
                ))}
              </div>
            </div>

            {/* Manager Review & Closing Correction Controls */}
            {canApplyCorrection ? (
              <section className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <h3 className="erp-type-label text-[var(--text-secondary)]">
                  {t("cash.detailDrawer.managerReconciliationHeading")}
                </h3>
                {canPerformReviewDecision && isBlockedBySelfReview ? (
                  <Alert>
                    <AlertTitle>{t("cash.managerApprovalTitle")}</AlertTitle>
                    <AlertDescription>{t("cash.selfReviewBlockedHint")}</AlertDescription>
                  </Alert>
                ) : null}

                {canPerformReviewDecision && !isBlockedBySelfReview ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="review-session-notes">{t("cash.reviewNotesLabel")}</Label>
                      <Input
                        id="review-session-notes"
                        data-testid="review-session-notes-input"
                        value={reviewNotes}
                        onChange={(event) => setReviewNotes(event.target.value)}
                        placeholder={t("cash.detailDrawer.reviewNotesPlaceholder")}
                        className="min-h-[max(2rem,var(--target-size))]"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="session-closing-correction-trigger"
                        onClick={() => {
                          setCorrectionError(null);
                          setCorrectionModalOpen(true);
                        }}
                        className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                      >
                        <ClipboardEdit className="size-3.5" aria-hidden="true" />
                        <span>{t("cash.correctionButton")}</span>
                      </Button>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid="session-review-reject-button"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate("REJECTED")}
                          className="min-h-[max(1.75rem,var(--target-size))] gap-1.5 text-[var(--status-danger-fg)]"
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                          <span>{t("cash.reviewRejectButton")}</span>
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          data-testid="session-review-approve-button"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate("APPROVED")}
                          className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>
                            {reviewMutation.isPending
                              ? t("actions.saving")
                              : t("cash.reviewApproveButton")}
                          </span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-start">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="session-closing-correction-trigger"
                      onClick={() => setCorrectionModalOpen(true)}
                      className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                    >
                      <ClipboardEdit className="size-3.5" aria-hidden="true" />
                      <span>{t("cash.correctionButton")}</span>
                    </Button>
                  </div>
                )}
              </section>
            ) : null}

            {canCloseOpenSession ? (
              <section className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h4 className="erp-type-subsection-title">{t("cash.closeHandoverButton")}</h4>
                    <p className="erp-type-helper-text text-[var(--text-secondary)]">
                      {sessionRow.cashierUserId === authSession?.user.id
                        ? t("cash.detailDrawer.closeSelfHint")
                        : t("cash.detailDrawer.closeOtherHint", {
                            cashierName: sessionRow.cashierName,
                          })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="session-detail-close-trigger"
                    onClick={() => setCloseModalOpen(true)}
                    className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
                  >
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>{t("cash.closeHandoverButton")}</span>
                  </Button>
                </div>
              </section>
            ) : null}
          </div>
        )}
      </SlideOverDrawer>

      <CashSessionCloseDialog
        open={closeModalOpen}
        sessionId={sessionRow?.id ?? null}
        onClose={() => setCloseModalOpen(false)}
        onClosed={(closed) => {
          setCloseModalOpen(false);
          pushToast({
            title: t("cash.closedSessionToast", { sessionNumber: closed.sessionNumber }),
            variant: "success",
          });
          void summaryQuery.refetch();
          onUpdated(closed);
        }}
      />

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
        title={t("cash.correctionButton")}
        description={t("cash.detailDrawer.correctionModalDesc")}
        testId="cash-closing-correction-modal"
      >
        <form onSubmit={handleCorrectionSubmit} className="space-y-4">
          {correctionError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.detailDrawer.correctionFailedTitle")}</AlertTitle>
              <AlertDescription>{correctionError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="correction-actual-cash">
              {t("cash.actualCashLabel")} ({currency}) *
            </Label>
            <Input
              id="correction-actual-cash"
              data-testid="correction-actual-cash-input"
              inputMode="decimal"
              value={correctedActualCashInput}
              onChange={(event) => setCorrectedActualCashInput(event.target.value)}
              placeholder={
                currencyScale === 0
                  ? t("cash.detailDrawer.correctionCashPlaceholderInt")
                  : t("cash.closeDialog.actualCashPlaceholderDec")
              }
              className="erp-type-financial-amount h-11"
              required
            />
            {correctedActualCashInput.trim() &&
            !parsedCorrectionCash.valid &&
            parsedCorrectionCash.error ? (
              <p className="erp-type-helper-text text-[var(--status-danger-fg)]">
                {parsedCorrectionCash.error}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="correction-reason">{t("cash.correctionReasonLabel")}</Label>
            <Input
              id="correction-reason"
              data-testid="correction-reason-input"
              value={correctionReason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setCorrectionReason(event.target.value)}
              placeholder={t("cash.detailDrawer.correctionReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={correctionMutation.isPending}
              onClick={() => setCorrectionModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              data-testid="correction-submit-button"
              disabled={correctionMutation.isPending || !parsedCorrectionCash.valid}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {correctionMutation.isPending ? t("actions.saving") : t("cash.correctionButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
