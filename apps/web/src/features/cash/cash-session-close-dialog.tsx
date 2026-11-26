"use client";

import type { components } from "@retail-erp/api-client";
import { generateSafeUuid } from "@retail-erp/shared-utils";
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
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { computeClosingVariancePreview, computeDenominationLinesPreview } from "./cash-helpers";
import { DenominationCounter } from "./denomination-counter";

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
  const c = t.cash;

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [closeReason, setCloseReason] = useState<"HANDOVER" | "END_OF_DAY">("HANDOVER");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [varianceReason, setVarianceReason] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);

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
    enabled: open,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/denominations");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load cash denominations."));
      }
      return data;
    },
  });

  const summary = summaryQuery.data;
  const denoms = denomsQuery.data ?? [];
  const countPreview = computeDenominationLinesPreview(denoms, quantities, currencyScale);
  const variancePreview = summary
    ? computeClosingVariancePreview(countPreview.totalAmount, summary.expectedCash, currencyScale)
    : null;

  const closeMutation = useMutation({
    mutationFn: async () => {
      if (!sessionId) {
        throw new Error("Missing cashier session ID.");
      }
      if (variancePreview && !variancePreview.isBalanced && varianceReason.trim().length < 3) {
        throw new Error(c.varianceReasonRequiredHint);
      }

      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/close", {
        params: {
          path: { id: sessionId },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          closeReason,
          denominations: countPreview.lines.map((l) => ({
            value: l.value,
            quantity: l.quantity,
          })),
          ...(varianceReason.trim() ? { varianceReason: varianceReason.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to close cashier session."));
      }
      return data;
    },
    onSuccess: (closed) => {
      setQuantities({});
      setVarianceReason("");
      setSubmitError(null);
      onClosed(closed);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : "Unable to close cashier session.");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitError(null);
    closeMutation.mutate();
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!closeMutation.isPending) {
          onClose();
        }
      }}
      closeOnBackdropClick={!closeMutation.isPending}
      maxWidthClassName="max-w-2xl"
      title={`${c.closeHandoverButton}${summary ? ` — ${summary.session.sessionNumber}` : ""}`}
      description="Count every physical denomination in the drawer carefully. Cash variance is always preserved transparently."
      testId="cash-session-close-dialog"
    >
      {summaryQuery.isLoading || denomsQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t.actions.loading} />
      ) : summary && variancePreview ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          {submitError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>Cannot close session</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}

          {/* Purpose selector: Handover vs End of Day */}
          <div className="space-y-1.5">
            <Label>{c.closeReasonLabel}</Label>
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
                  {c.handoverOptionTitle}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {c.handoverOptionDesc}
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
                  {c.endOfDayOptionTitle}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  {c.endOfDayOptionDesc}
                </p>
              </button>
            </div>
          </div>

          {/* Blind Closing Denomination Counter (never pre-filled from expected cash) */}
          <DenominationCounter
            denominations={denoms}
            quantities={quantities}
            onChange={(val, qty) => setQuantities((prev) => ({ ...prev, [val]: qty }))}
            currency={currency}
            currencyScale={currencyScale}
            totalLabel={c.actualCashLabel}
            disabled={closeMutation.isPending}
            testIdPrefix="close-denom"
          />

          {/* Live Expected vs Actual vs Variance Reconciliation Strip */}
          <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {c.expectedCashLabel}
              </p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatMoneyDisplay(variancePreview.expectedCash, currencyScale, currency)}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {c.actualCashLabel}
              </p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatMoneyDisplay(variancePreview.actualCash, currencyScale, currency)}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">{c.varianceLabel}</p>
              <p
                data-testid="close-variance-amount"
                className={`font-mono text-sm font-bold tabular-nums ${
                  variancePreview.isBalanced
                    ? "text-[var(--status-success-fg)]"
                    : variancePreview.isShort
                      ? "text-[var(--status-danger-fg)]"
                      : "text-[var(--status-warning-fg)]"
                }`}
              >
                {variancePreview.isOver ? "+" : ""}
                {formatMoneyDisplay(variancePreview.variance, currencyScale, currency)}
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">
                {variancePreview.isBalanced
                  ? c.varianceBalanced
                  : variancePreview.isShort
                    ? c.varianceShort
                    : c.varianceOver}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="close-variance-reason">
              {c.varianceReasonLabel} {!variancePreview.isBalanced ? "*" : "(optional)"}
            </Label>
            <Input
              id="close-variance-reason"
              value={varianceReason}
              required={!variancePreview.isBalanced}
              minLength={!variancePreview.isBalanced ? 3 : undefined}
              maxLength={500}
              onChange={(event) => setVarianceReason(event.target.value)}
              placeholder={c.varianceReasonRequiredHint}
            />
            {!variancePreview.isBalanced ? (
              <p className="text-[11px] text-[var(--status-warning-fg)]">
                {c.varianceReasonRequiredHint}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={closeMutation.isPending}
              onClick={onClose}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              data-testid="close-session-submit"
              disabled={closeMutation.isPending}
            >
              {closeMutation.isPending ? "Closing..." : c.closeHandoverButton}
            </Button>
          </div>
        </form>
      ) : null}
    </ModalDialog>
  );
}
