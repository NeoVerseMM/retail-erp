"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import {
  computeClosingVariancePreview,
  parseSimpleCashInput,
  sumNonCashPaymentsTotal,
} from "./cash-helpers";

type CashierSessionDto = components["schemas"]["CashierSessionDto"];

interface CashSessionCloseDialogProps {
  readonly open: boolean;
  readonly sessionId: string | null;
  readonly onClose: () => void;
  readonly onClosed: (closedSession: CashierSessionDto) => void;
}

export function CashSessionCloseDialog({
  open,
  sessionId,
  onClose,
  onClosed,
}: CashSessionCloseDialogProps) {
  const { session } = useAuth();
  const { t } = useI18n();

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [closeReason, setCloseReason] = useState<"HANDOVER" | "END_OF_DAY">("HANDOVER");
  const [actualCashInput, setActualCashInput] = useState("");
  const [varianceReason, setVarianceReason] = useState("");
  const [closingNote, setClosingNote] = useState("");
  const [designatedNextFloatInput, setDesignatedNextFloatInput] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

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

  function resetCloseForm(): void {
    setActualCashInput("");
    setVarianceReason("");
    setClosingNote("");
    setDesignatedNextFloatInput("");
    setSubmitError(null);
  }

  function handleCloseDialog(): void {
    if (closeMutation.isPending) {
      return;
    }
    resetCloseForm();
    onClose();
  }

  const summary = summaryQuery.data;
  const parsedActual = parseSimpleCashInput(
    actualCashInput,
    currencyScale,
    t("cash.actualCashLabel"),
  );
  const parsedNextFloat = designatedNextFloatInput.trim()
    ? parseSimpleCashInput(
        designatedNextFloatInput,
        currencyScale,
        t("cash.designatedNextFloatLabel"),
      )
    : null;
  const invalidNextFloatError =
    designatedNextFloatInput.trim() && parsedNextFloat && !parsedNextFloat.valid
      ? (parsedNextFloat.error ?? t("cash.closeDialog.invalidNextFloatError"))
      : null;

  const variancePreview =
    summary && parsedActual.valid && parsedActual.normalized !== null
      ? computeClosingVariancePreview(parsedActual.normalized, summary.expectedCash, currencyScale)
      : null;

  const nextFloatExceedsActual =
    parsedActual.valid &&
    parsedActual.normalized !== null &&
    parsedNextFloat?.valid &&
    parsedNextFloat.normalized !== null &&
    compareDecimal(parsedNextFloat.normalized, parsedActual.normalized) > 0;

  const closeMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error(t("cash.closeDialog.missingSessionIdError"));
      }
      if (!parsedActual.valid || parsedActual.normalized === null) {
        throw new Error(parsedActual.error ?? t("cash.closeDialog.enterActualCashError"));
      }
      if (variancePreview && !variancePreview.isBalanced && varianceReason.trim().length < 3) {
        throw new Error(t("cash.varianceReasonRequiredHint"));
      }
      if (closeReason === "END_OF_DAY" && designatedNextFloatInput.trim()) {
        if (!parsedNextFloat || !parsedNextFloat.valid || parsedNextFloat.normalized === null) {
          throw new Error(
            parsedNextFloat?.error ?? t("cash.closeDialog.invalidNextFloatShortError"),
          );
        }
        if (compareDecimal(parsedNextFloat.normalized, parsedActual.normalized) > 0) {
          throw new Error(t("cash.closeDialog.nextFloatExceedsError"));
        }
      }

      const body = {
        closeReason,
        actualClosingCash: parsedActual.normalized,
        ...(varianceReason.trim() ? { varianceReason: varianceReason.trim() } : {}),
        ...(closingNote.trim() ? { closingNote: closingNote.trim() } : {}),
        ...(closeReason === "END_OF_DAY" && parsedNextFloat?.valid && parsedNextFloat.normalized
          ? { designatedNextFloat: parsedNextFloat.normalized }
          : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/close", {
        params: {
          path: { id: sessionId },
          header: {
            "Idempotency-Key": idempotency.getKey("close-session", { sessionId, ...body }),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.closeDialog.unableCloseError")));
      }
      return data;
    },
    onSuccess: (closed) => {
      idempotency.clear("close-session");
      resetCloseForm();
      onClosed(closed);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : t("cash.closeDialog.unableCloseError"));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitError(null);
    closeMutation.mutate();
  }

  const breakdown = summary?.cashBreakdown;
  const nonCashTotal = summary
    ? sumNonCashPaymentsTotal(summary.paymentsByMethod, currencyScale)
    : "0";

  return (
    <ModalDialog
      open={open}
      onClose={handleCloseDialog}
      closeOnBackdropClick={!closeMutation.isPending}
      maxWidthClassName="max-w-2xl"
      title={`${t("cash.closeHandoverButton")}${summary ? ` — ${summary.session.sessionNumber}` : ""}`}
      description={t("cash.closeDialog.dialogDesc")}
      testId="cash-session-close-dialog"
    >
      {summaryQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t("actions.loading")} />
      ) : summaryQuery.isError ? (
        <div className="space-y-4">
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.closeDialog.unableLoadSummaryTitle")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{summaryQuery.error.message}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void summaryQuery.refetch()}
              >
                {t("actions.retry")}
              </Button>
            </AlertDescription>
          </Alert>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={handleCloseDialog}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      ) : summary ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          {submitError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.closeDialog.cannotCloseTitle")}</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}

          {/* Purpose selector: Handover vs End of Day */}
          <div className="space-y-1.5">
            <Label>{t("cash.closeReasonLabel")}</Label>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={closeReason === "HANDOVER"}
                onClick={() => setCloseReason("HANDOVER")}
                className={`rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                  closeReason === "HANDOVER"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                }`}
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("cash.handoverOptionTitle")}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {t("cash.handoverOptionDesc")}
                </p>
              </button>

              <button
                type="button"
                aria-pressed={closeReason === "END_OF_DAY"}
                onClick={() => setCloseReason("END_OF_DAY")}
                className={`rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                  closeReason === "END_OF_DAY"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                }`}
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("status.END_OF_DAY")}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {t("cash.endOfDayOptionDesc")}
                </p>
              </button>
            </div>
          </div>

          {/* Backend Authoritative Drawer Cash Breakdown */}
          {breakdown ? (
            <div
              data-testid="close-cash-breakdown"
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="font-semibold text-[var(--text-primary)]">
                  {t("cash.closeDialog.formulaBreakdownTitle", {
                    label: t("cash.expectedCashLabel"),
                  })}
                </p>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {t("cash.closeDialog.nonCashExcluded", {
                    amount: formatMoneyDisplay(nonCashTotal, currencyScale, currency),
                  })}
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">{t("table.openingFloat")}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(breakdown.openingFloat, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.plusCashSales")}
                  </span>
                  <span className="font-mono text-[var(--status-success-fg)] tabular-nums">
                    +{formatMoneyDisplay(breakdown.cashSales, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.plusCustomerCollections")}
                  </span>
                  <span className="font-mono text-[var(--status-success-fg)] tabular-nums">
                    +
                    {formatMoneyDisplay(breakdown.customerCashCollections, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.plusOtherCashIn")}
                  </span>
                  <span className="font-mono text-[var(--status-success-fg)] tabular-nums">
                    +{formatMoneyDisplay(breakdown.otherCashIn, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.minusCashRefunds")}
                  </span>
                  <span className="font-mono text-[var(--status-danger-fg)] tabular-nums">
                    -{formatMoneyDisplay(breakdown.cashRefunds, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.minusCashExpenses")}
                  </span>
                  <span className="font-mono text-[var(--status-danger-fg)] tabular-nums">
                    -{formatMoneyDisplay(breakdown.cashExpenses, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.minusSupplierPayments")}
                  </span>
                  <span className="font-mono text-[var(--status-danger-fg)] tabular-nums">
                    -{formatMoneyDisplay(breakdown.supplierCashPayments, currencyScale, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    {t("cash.closeDialog.minusCashDrops")}
                  </span>
                  <span className="font-mono text-[var(--status-danger-fg)] tabular-nums">
                    -{formatMoneyDisplay(breakdown.cashDrops, currencyScale, currency)}
                  </span>
                </div>
                {compareDecimal(breakdown.cashPaymentReversals, "0") > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">
                      {t("cash.closeDialog.minusPaymentReversals")}
                    </span>
                    <span className="font-mono text-[var(--status-danger-fg)] tabular-nums">
                      -{formatMoneyDisplay(breakdown.cashPaymentReversals, currencyScale, currency)}
                    </span>
                  </div>
                ) : null}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-semibold">
                <span>{t("cash.expectedCashLabel")}</span>
                <span className="font-mono text-sm tabular-nums">
                  {formatMoneyDisplay(breakdown.expectedClosingCash, currencyScale, currency)}
                </span>
              </div>
            </div>
          ) : null}

          {/* Simple Cash Count Input (NEVER pre-filled from expected cash) */}
          <div className="space-y-1.5">
            <Label htmlFor="close-actual-cash">
              {t("cash.actualCashLabel")} ({currency}) *
            </Label>
            <Input
              id="close-actual-cash"
              data-testid="close-actual-cash-input"
              inputMode="decimal"
              value={actualCashInput}
              onChange={(event) => setActualCashInput(event.target.value)}
              placeholder={
                currencyScale === 0
                  ? t("cash.closeDialog.actualCashPlaceholderInt")
                  : t("cash.closeDialog.actualCashPlaceholderDec")
              }
              className="h-11 font-mono text-base font-semibold tabular-nums"
              required
            />
            {actualCashInput.trim() && !parsedActual.valid && parsedActual.error ? (
              <p className="text-[11px] text-[var(--status-danger-fg)]">{parsedActual.error}</p>
            ) : null}
          </div>

          {/* Live Expected vs Actual vs Variance Reconciliation Strip */}
          <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {t("cash.expectedCashLabel")}
              </p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatMoneyDisplay(summary.expectedCash, currencyScale, currency)}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {t("cash.actualCashLabel")}
              </p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {variancePreview
                  ? formatMoneyDisplay(variancePreview.actualCash, currencyScale, currency)
                  : "—"}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {t("cash.varianceLabel")}
              </p>
              <p
                data-testid="close-variance-amount"
                className={`font-mono text-sm font-bold tabular-nums ${
                  !variancePreview
                    ? "text-[var(--text-muted)]"
                    : variancePreview.isBalanced
                      ? "text-[var(--status-success-fg)]"
                      : variancePreview.isShort
                        ? "text-[var(--status-danger-fg)]"
                        : "text-[var(--status-warning-fg)]"
                }`}
              >
                {!variancePreview
                  ? t("cash.closeDialog.enterActualCashPrompt")
                  : `${variancePreview.isOver ? "+" : ""}${formatMoneyDisplay(
                      variancePreview.variance,
                      currencyScale,
                      currency,
                    )}`}
              </p>
              {variancePreview ? (
                <p className="text-[10px] text-[var(--text-muted)]">
                  {variancePreview.isBalanced
                    ? t("cash.varianceBalanced")
                    : variancePreview.isShort
                      ? t("cash.varianceShort")
                      : t("cash.varianceOver")}
                </p>
              ) : null}
            </div>
          </div>

          {closeReason === "END_OF_DAY" ? (
            <div className="space-y-1.5">
              <Label htmlFor="close-designated-next-float">
                {t("cash.designatedNextFloatLabel")} ({currency})
              </Label>
              <Input
                id="close-designated-next-float"
                data-testid="close-designated-next-float-input"
                inputMode="decimal"
                value={designatedNextFloatInput}
                onChange={(event) => setDesignatedNextFloatInput(event.target.value)}
                placeholder={t("cash.closeDialog.nextFloatPlaceholder")}
                className="font-mono tabular-nums"
              />
              {invalidNextFloatError ? (
                <p className="text-[11px] text-[var(--status-danger-fg)]">
                  {invalidNextFloatError}
                </p>
              ) : nextFloatExceedsActual ? (
                <p className="text-[11px] text-[var(--status-danger-fg)]">
                  {t("cash.closeDialog.nextFloatExceedsHint")}
                </p>
              ) : (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {t("cash.designatedNextFloatHint")}
                </p>
              )}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="close-variance-reason">
              {t("cash.varianceReasonLabel")}{" "}
              {variancePreview && !variancePreview.isBalanced
                ? "*"
                : t("cash.closeDialog.optionalTag")}
            </Label>
            <Input
              id="close-variance-reason"
              data-testid="close-variance-reason-input"
              value={varianceReason}
              required={Boolean(variancePreview && !variancePreview.isBalanced)}
              minLength={variancePreview && !variancePreview.isBalanced ? 3 : undefined}
              maxLength={500}
              onChange={(event) => setVarianceReason(event.target.value)}
              placeholder={t("cash.varianceReasonRequiredHint")}
            />
            {variancePreview && !variancePreview.isBalanced ? (
              <p className="text-[11px] text-[var(--status-warning-fg)]">
                {t("cash.varianceReasonRequiredHint")}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="close-session-note">{t("cash.closingNoteLabel")}</Label>
            <Input
              id="close-session-note"
              value={closingNote}
              maxLength={500}
              onChange={(event) => setClosingNote(event.target.value)}
              placeholder={t("cash.closingNotePlaceholder")}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={closeMutation.isPending}
              onClick={handleCloseDialog}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              data-testid="close-session-submit"
              disabled={
                closeMutation.isPending ||
                !parsedActual.valid ||
                Boolean(invalidNextFloatError) ||
                Boolean(nextFloatExceedsActual)
              }
            >
              {closeMutation.isPending
                ? t("cash.closeDialog.closingButton")
                : t("cash.closeHandoverButton")}
            </Button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
