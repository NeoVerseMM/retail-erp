"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { validatePosPinInput } from "./cash-helpers";

type ApprovalAction =
  | "CASH_DROP"
  | "OPENING_FLOAT_OVERRIDE"
  | "SALE_VOID"
  | "SALES_RETURN"
  | "PAYMENT_REVERSAL"
  | "CREDIT_LIMIT_OVERRIDE"
  | "RECEIPT_REPRINT"
  | "THREE_WAY_MATCH_OVERRIDE";
type ManagerApprovalResponseDto = components["schemas"]["ManagerApprovalResponseDto"];

interface ManagerApprovalModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly action: ApprovalAction;
  readonly branchId: string;
  readonly binding: Readonly<Record<string, string>>;
  readonly title?: string;
  readonly description: string;
  readonly defaultReason?: string;
  readonly onApproved: (approval: ManagerApprovalResponseDto) => void | Promise<void>;
}

export function ManagerApprovalModal({
  open,
  onClose,
  action,
  branchId,
  binding,
  title,
  description,
  defaultReason = "",
  onApproved,
}: ManagerApprovalModalProps) {
  const { t } = useI18n();

  const [selectedMembershipId, setSelectedMembershipId] = useState("");
  const [approverPin, setApproverPin] = useState("");
  const [reasonDraft, setReasonDraft] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const approversQuery = useQuery({
    queryKey: ["approval-approvers", branchId, action],
    enabled: open && Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/approvals/approvers", {
        params: { query: { branchId, action } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.approval.loadApproversError")));
      }
      return data;
    },
  });

  const approvers = approversQuery.data ?? [];
  const effectiveMembershipId = selectedMembershipId || approvers[0]?.membershipId || "";
  const effectiveReason = reasonDraft ?? defaultReason;

  const authorizeMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveMembershipId) {
        throw new Error(t("cash.approval.selectManagerError"));
      }
      if (!validatePosPinInput(approverPin)) {
        throw new Error(t("cash.approval.invalidPinError"));
      }
      const trimmedReason = effectiveReason.trim();
      if (trimmedReason.length < 3) {
        throw new Error(t("errors.reasonMinLength"));
      }

      const { data, error } = await apiClient.POST("/api/v1/approvals", {
        body: {
          action,
          branchId,
          binding: { ...binding },
          approverMembershipId: effectiveMembershipId,
          approverPin,
          reason: trimmedReason,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.approval.failedError")));
      }
      return data;
    },
    onSuccess: async (approval) => {
      setErrorMsg(null);
      setApproverPin("");
      setReasonDraft(null);
      await onApproved(approval);
    },
    onError: (err) => {
      setApproverPin("");
      setErrorMsg(err instanceof Error ? err.message : t("cash.approval.failedError"));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMsg(null);
    authorizeMutation.mutate();
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!authorizeMutation.isPending) {
          setApproverPin("");
          setReasonDraft(null);
          setErrorMsg(null);
          onClose();
        }
      }}
      closeOnBackdropClick={!authorizeMutation.isPending}
      title={title ?? t("cash.managerApprovalTitle")}
      description={description}
      testId="manager-approval-modal"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {approversQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("errors.title")}</AlertTitle>
            <AlertDescription>{approversQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {!approversQuery.isLoading && approvers.length === 0 ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("cash.managerApprovalTitle")}</AlertTitle>
            <AlertDescription>{t("cash.noEligibleApproversWarning")}</AlertDescription>
          </Alert>
        ) : null}

        {errorMsg ? (
          <Alert variant="destructive" role="alert" data-testid="manager-approval-error">
            <AlertTitle>{t("cash.approval.failedTitle")}</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="approval-manager-select">{t("cash.managerSelectLabel")}</Label>
          <Select
            id="approval-manager-select"
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            value={effectiveMembershipId}
            onChange={(event) => setSelectedMembershipId(event.target.value)}
            className="min-h-[max(2rem,var(--target-size))]"
          >
            {approvers.map((approver) => (
              <option key={approver.membershipId} value={approver.membershipId}>
                {approver.displayName}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="approval-manager-pin">{t("cash.managerPinLabel")}</Label>
          <Input
            id="approval-manager-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            minLength={6}
            maxLength={8}
            placeholder={t("common.pinPlaceholder")}
            value={approverPin}
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            onChange={(event) => setApproverPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
            required
            className="min-h-[max(2rem,var(--target-size))] font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="approval-reason-input">{t("cash.approvalReasonLabel")}</Label>
          <Input
            id="approval-reason-input"
            minLength={3}
            maxLength={500}
            value={effectiveReason}
            disabled={authorizeMutation.isPending}
            onChange={(event) => setReasonDraft(event.target.value)}
            className="min-h-[max(2rem,var(--target-size))]"
            required
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={authorizeMutation.isPending}
            onClick={() => {
              setApproverPin("");
              setReasonDraft(null);
              setErrorMsg(null);
              onClose();
            }}
            className="min-h-[max(2rem,var(--target-size))]"
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            data-testid="manager-approval-submit"
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            className="min-h-[max(2rem,var(--target-size))] gap-1.5"
          >
            <KeyRound className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {authorizeMutation.isPending ? t("actions.verifying") : t("cash.authorizeButton")}
            </span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
