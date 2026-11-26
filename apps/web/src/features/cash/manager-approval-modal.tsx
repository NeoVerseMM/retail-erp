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
  | "RECEIPT_REPRINT";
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
  const c = t.cash;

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
        throw new Error(extractApiErrorMessage(error, "Failed to load eligible managers."));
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
        throw new Error("Select an approving manager.");
      }
      if (!validatePosPinInput(approverPin)) {
        throw new Error("Enter a 4 to 8 digit numeric Manager POS PIN.");
      }
      const trimmedReason = effectiveReason.trim();
      if (trimmedReason.length < 3) {
        throw new Error("Reason must be at least 3 characters.");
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
        throw new Error(extractApiErrorMessage(error, "Manager PIN authorization failed."));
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
      setErrorMsg(err instanceof Error ? err.message : "Manager PIN authorization failed.");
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
      title={title ?? c.managerApprovalTitle}
      description={description}
      testId="manager-approval-modal"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {approversQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>Error</AlertTitle>
            <AlertDescription>{approversQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {!approversQuery.isLoading && approvers.length === 0 ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{c.managerApprovalTitle}</AlertTitle>
            <AlertDescription>{c.noEligibleApproversWarning}</AlertDescription>
          </Alert>
        ) : null}

        {errorMsg ? (
          <Alert variant="destructive" role="alert" data-testid="manager-approval-error">
            <AlertTitle>Authorization failed</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="approval-manager-select">{c.managerSelectLabel}</Label>
          <Select
            id="approval-manager-select"
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            value={effectiveMembershipId}
            onChange={(event) => setSelectedMembershipId(event.target.value)}
          >
            {approvers.map((approver) => (
              <option key={approver.membershipId} value={approver.membershipId}>
                {approver.displayName}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="approval-manager-pin">{c.managerPinLabel}</Label>
          <Input
            id="approval-manager-pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            minLength={4}
            maxLength={8}
            placeholder="4–8 digits"
            value={approverPin}
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            onChange={(event) => setApproverPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
            required
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="approval-reason-input">{c.approvalReasonLabel}</Label>
          <Input
            id="approval-reason-input"
            minLength={3}
            maxLength={500}
            value={effectiveReason}
            disabled={authorizeMutation.isPending}
            onChange={(event) => setReasonDraft(event.target.value)}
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
          >
            {t.common.cancel}
          </Button>
          <Button
            type="submit"
            data-testid="manager-approval-submit"
            disabled={approvers.length === 0 || authorizeMutation.isPending}
            className="gap-1.5"
          >
            <KeyRound className="size-4 shrink-0" aria-hidden="true" />
            <span>{authorizeMutation.isPending ? "Verifying..." : c.authorizeButton}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
