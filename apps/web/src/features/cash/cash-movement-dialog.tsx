"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { useAuth } from "@/providers/auth-provider";
import { ManagerApprovalModal } from "./manager-approval-modal";

type CashierSessionSummaryDto = components["schemas"]["CashierSessionSummaryDto"];

interface CashMovementDialogProps {
  readonly open: boolean;
  readonly sessionId: string | null;
  readonly branchId: string;
  readonly onClose: () => void;
  readonly onRecorded: (summary: CashierSessionSummaryDto) => void;
}

export function CashMovementDialog({
  open,
  sessionId,
  branchId,
  onClose,
  onRecorded,
}: CashMovementDialogProps) {
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();

  const canDirectCashDrop = hasPermission("cash.session.review");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [movementType, setMovementType] = useState<"CASH_DROP" | "OTHER_CASH_IN">("CASH_DROP");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [pendingNormalizedAmount, setPendingNormalizedAmount] = useState("");
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const recordMutation = useMutation({
    mutationFn: async (input: {
      readonly normalizedAmount: string;
      readonly approvalToken?: string;
    }) => {
      if (!sessionId) {
        throw new Error(t("cash.movement.noOpenSessionError"));
      }
      const body = {
        type: movementType,
        amount: input.normalizedAmount,
        reason: reason.trim(),
        ...(input.approvalToken ? { approvalToken: input.approvalToken } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/{id}/cash-movements", {
        params: {
          path: { id: sessionId },
          header: {
            "Idempotency-Key": idempotency.getKey("cash-movement", { sessionId, ...body }),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.movement.unableRecordError")));
      }
      return data;
    },
    onSuccess: (updatedSummary) => {
      idempotency.clear("cash-movement");
      setAmount("");
      setReason("");
      setSubmitError(null);
      setApprovalOpen(false);
      onRecorded(updatedSummary);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : t("cash.movement.unableRecordError"));
    },
  });

  function validateAndNormalize(): string | null {
    try {
      const dec = toDecimal(amount.trim());
      const rounded = roundMoney(dec, currencyScale);
      if (!dec.isFinite() || compareDecimal(dec, "0") <= 0 || !dec.equals(rounded)) {
        setSubmitError(t("cash.movement.positiveAmountError", { scale: currencyScale }));
        return null;
      }
      if (reason.trim().length < 3) {
        setSubmitError(t("errors.reasonMinLength"));
        return null;
      }
      return rounded;
    } catch {
      setSubmitError(t("cash.movement.validNumericAmountError"));
      return null;
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitError(null);
    const normalized = validateAndNormalize();
    if (!normalized || !sessionId) {
      return;
    }

    if (movementType === "CASH_DROP" && !canDirectCashDrop) {
      setPendingNormalizedAmount(normalized);
      setApprovalOpen(true);
      return;
    }

    recordMutation.mutate({ normalizedAmount: normalized });
  }

  return (
    <>
      <ModalDialog
        open={open}
        onClose={() => {
          if (!recordMutation.isPending) {
            onClose();
          }
        }}
        closeOnBackdropClick={!recordMutation.isPending}
        maxWidthClassName="max-w-md"
        title={t("cash.cashMovementButton")}
        description={t("cash.movement.dialogDesc")}
        testId="cash-movement-dialog"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {submitError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.movement.failedTitle")}</AlertTitle>
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-type">{t("table.movementType")}</Label>
            <Select
              id="cash-mov-type"
              value={movementType}
              onChange={(event) =>
                setMovementType(event.target.value as "CASH_DROP" | "OTHER_CASH_IN")
              }
              className="min-h-[max(2rem,var(--target-size))]"
            >
              <option value="CASH_DROP">{localizeStatus("CASH_DROP")}</option>
              <option value="OTHER_CASH_IN">{localizeStatus("OTHER_CASH_IN")}</option>
            </Select>
          </div>

          {movementType === "CASH_DROP" && !canDirectCashDrop ? (
            <Alert>
              <AlertTitle>{t("cash.managerApprovalTitle")}</AlertTitle>
              <AlertDescription>{t("cash.movement.pinRequiredNote")}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-amount">
              {t("table.amount")} ({currency})
            </Label>
            <Input
              id="cash-mov-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={t("cash.movement.amountPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))] tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cash-mov-reason">{t("cash.approvalReasonLabel")}</Label>
            <Input
              id="cash-mov-reason"
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={
                movementType === "CASH_DROP"
                  ? t("cash.movement.cashDropPlaceholder")
                  : t("cash.movement.otherCashInPlaceholder")
              }
              className="min-h-[max(2rem,var(--target-size))]"
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={recordMutation.isPending}
              onClick={onClose}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              data-testid="cash-movement-submit"
              disabled={recordMutation.isPending || !sessionId}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {recordMutation.isPending ? t("actions.recording") : t("actions.submit")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Rendered outside the movement form so approval submit never bubbles into parent form */}
      {sessionId && branchId ? (
        <ManagerApprovalModal
          open={approvalOpen}
          onClose={() => setApprovalOpen(false)}
          action="CASH_DROP"
          branchId={branchId}
          binding={{ cashierSessionId: sessionId, amount: pendingNormalizedAmount }}
          description={t("cash.movement.authorizeDropDesc", {
            amount: pendingNormalizedAmount,
            currency,
          })}
          defaultReason={reason}
          onApproved={(approval) => {
            setApprovalOpen(false);
            recordMutation.mutate({
              normalizedAmount: pendingNormalizedAmount,
              approvalToken: approval.approvalToken,
            });
          }}
        />
      ) : null}
    </>
  );
}
