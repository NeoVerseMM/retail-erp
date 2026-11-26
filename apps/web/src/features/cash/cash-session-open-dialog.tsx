"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { useState, type FormEvent } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import {
  extractPendingHandoverFromConflictError,
  isApiErrorCode,
  needsFloatOverrideReason,
  parseSimpleCashInput,
} from "./cash-helpers";
import { ManagerApprovalModal } from "./manager-approval-modal";

type CashierSessionDto = components["schemas"]["CashierSessionDto"];
type PendingHandoverDto = components["schemas"]["PendingHandoverDto"];

interface CashSessionOpenDialogProps {
  readonly open: boolean;
  readonly branchId: string;
  readonly fixedDrawerId?: string | null;
  readonly initialPendingHandover?: PendingHandoverDto | null;
  readonly onClose: () => void;
  readonly onOpened: (session: CashierSessionDto) => void;
}

export function CashSessionOpenDialog({
  open,
  branchId,
  fixedDrawerId = null,
  initialPendingHandover = null,
  onClose,
  onOpened,
}: CashSessionOpenDialogProps) {
  const { session, hasPermission } = useAuth();
  const { t } = useI18n();
  const c = t.cash;

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [selectedDrawerId, setSelectedDrawerId] = useState("");
  const [openingFloatInput, setOpeningFloatInput] = useState("");
  const [openingNote, setOpeningNote] = useState("");
  const [floatOverrideReason, setFloatOverrideReason] = useState("");
  const [overrideApprovalToken, setOverrideApprovalToken] = useState<string | null>(null);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);
  const [handoverNote, setHandoverNote] = useState("");
  const [conflictHandover, setConflictHandover] = useState<{
    readonly sessionId: string;
    readonly sessionNumber: string;
  } | null>(null);
  const [requireHandoverNote, setRequireHandoverNote] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const drawersQuery = useQuery({
    queryKey: ["cash-drawers", branchId],
    enabled: open && Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/drawers", {
        params: { query: { branchId, includeInactive: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load cash drawers."));
      }
      return data;
    },
  });

  const drawers = drawersQuery.data ?? [];
  const effectiveDrawerId =
    fixedDrawerId ||
    selectedDrawerId ||
    (drawers.length === 1 ? (drawers[0]?.id ?? "") : (drawers[0]?.id ?? ""));

  const currentForDrawerQuery = useQuery({
    queryKey: ["cashier-session-current", branchId, effectiveDrawerId],
    enabled: open && Boolean(branchId) && Boolean(effectiveDrawerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/current", {
        params: { query: { branchId, cashDrawerId: effectiveDrawerId } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const pendingHandoverMeta =
    initialPendingHandover ?? currentForDrawerQuery.data?.pendingHandover ?? null;
  const activePendingHandover =
    conflictHandover ??
    (pendingHandoverMeta
      ? {
          sessionId: pendingHandoverMeta.sessionId,
          sessionNumber: pendingHandoverMeta.sessionNumber,
          cashierName: pendingHandoverMeta.cashierName,
          closedAt: pendingHandoverMeta.closedAt,
          handoverAcknowledgedByOutgoingAt: pendingHandoverMeta.handoverAcknowledgedByOutgoingAt,
        }
      : null);

  const floatSuggestion = activePendingHandover
    ? null
    : (currentForDrawerQuery.data?.openingFloatSuggestion ?? null);

  const parsedOpening = parseSimpleCashInput(openingFloatInput, currencyScale, c.openingFloatLabel);
  const isFloatOverridden = needsFloatOverrideReason(
    openingFloatInput,
    floatSuggestion,
    Boolean(activePendingHandover),
    currencyScale,
  );
  const canSelfOverrideFloat =
    hasPermission("cash.session.review") || hasPermission("cash.settings.manage");

  const openMutation = useMutation({
    mutationFn: async (approvalTokenOverride?: string) => {
      if (!branchId) {
        throw new Error("Branch is required.");
      }
      if (!effectiveDrawerId) {
        throw new Error("Select a cash drawer.");
      }
      if (!parsedOpening.valid || parsedOpening.normalized === null) {
        throw new Error(parsedOpening.error ?? "Enter a valid opening float amount.");
      }
      if (isFloatOverridden && floatOverrideReason.trim().length < 3) {
        throw new Error(c.floatOverrideReasonHint);
      }

      const tokenToSend = approvalTokenOverride ?? overrideApprovalToken;
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/open", {
        params: { header: { "Idempotency-Key": generateSafeUuid() } },
        body: {
          branchId,
          cashDrawerId: effectiveDrawerId,
          openingFloatAmount: parsedOpening.normalized,
          ...(openingNote.trim() ? { openingNote: openingNote.trim() } : {}),
          ...(isFloatOverridden && floatOverrideReason.trim()
            ? { floatOverrideReason: floatOverrideReason.trim() }
            : {}),
          ...(tokenToSend ? { overrideApprovalToken: tokenToSend } : {}),
          ...(activePendingHandover
            ? { handoverFromSessionId: activePendingHandover.sessionId }
            : {}),
          ...(handoverNote.trim() ? { handoverNote: handoverNote.trim() } : {}),
        },
      });
      if (error || !data) {
        const pendingConflict = extractPendingHandoverFromConflictError(error);
        if (pendingConflict) {
          setConflictHandover(pendingConflict);
        }
        if (isApiErrorCode(error, "HANDOVER_NOTE_REQUIRED")) {
          setRequireHandoverNote(true);
        }
        if (isApiErrorCode(error, "MANAGER_APPROVAL_REQUIRED")) {
          setApprovalModalOpen(true);
        }
        throw new Error(extractApiErrorMessage(error, "Unable to open cashier session."));
      }
      return data;
    },
    onSuccess: (created) => {
      setOpeningFloatInput("");
      setOpeningNote("");
      setFloatOverrideReason("");
      setOverrideApprovalToken(null);
      setHandoverNote("");
      setConflictHandover(null);
      setRequireHandoverNote(false);
      setSubmitError(null);
      onOpened(created);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : "Unable to open cashier session.");
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setSubmitError(null);
    openMutation.mutate(undefined);
  }

  return (
    <>
      <ModalDialog
        open={open}
        onClose={() => {
          if (!openMutation.isPending) {
            onClose();
          }
        }}
        closeOnBackdropClick={!openMutation.isPending}
        maxWidthClassName="max-w-xl"
        title={c.openSessionButton}
        description={c.openingFloatHelper}
        testId="cash-session-open-dialog"
      >
        {drawersQuery.isLoading ? (
          <TableSkeleton rows={4} columns={2} label={t.actions.loading} />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {submitError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Cannot open session</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            {activePendingHandover ? (
              <Alert data-testid="open-session-handover-alert">
                <Banknote className="size-4" aria-hidden="true" />
                <AlertTitle>{c.pendingHandoverTitle}</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>
                    {c.pendingHandoverDesc} ({activePendingHandover.sessionNumber})
                  </p>
                  {"cashierName" in activePendingHandover && activePendingHandover.cashierName ? (
                    <p className="text-[11px]">
                      Outgoing cashier: {activePendingHandover.cashierName}
                      {activePendingHandover.handoverAcknowledgedByOutgoingAt
                        ? ` · Handed over ${new Date(activePendingHandover.handoverAcknowledgedByOutgoingAt).toLocaleTimeString()}`
                        : ""}
                    </p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            {!fixedDrawerId && drawers.length > 1 ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-session-drawer">Cash Drawer</Label>
                <Select
                  id="open-session-drawer"
                  value={effectiveDrawerId}
                  onChange={(event) => {
                    setSelectedDrawerId(event.target.value);
                    setConflictHandover(null);
                    setOverrideApprovalToken(null);
                  }}
                >
                  {drawers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}

            {floatSuggestion &&
            floatSuggestion.source !== "NONE" &&
            compareDecimal(floatSuggestion.suggestedOpeningFloat, "0") >= 0 ? (
              <div
                data-testid="open-float-suggestion-banner"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {c.floatSuggestionTitle}:{" "}
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(
                        floatSuggestion.suggestedOpeningFloat,
                        currencyScale,
                        currency,
                      )}
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {floatSuggestion.source === "PREVIOUS_DESIGNATED_FLOAT"
                      ? `${c.carryForwardSourceLabel}${floatSuggestion.previousSessionNumber ? ` (${floatSuggestion.previousSessionNumber})` : ""}`
                      : c.drawerDefaultSourceLabel}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="use-suggested-float-button"
                  onClick={() => {
                    setOpeningFloatInput(floatSuggestion.suggestedOpeningFloat);
                    setFloatOverrideReason("");
                    setOverrideApprovalToken(null);
                  }}
                >
                  {c.useSuggestedFloatButton}
                </Button>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="open-float-amount">
                {c.openingFloatLabel} ({currency}) *
              </Label>
              <Input
                id="open-float-amount"
                data-testid="open-float-amount-input"
                inputMode="decimal"
                value={openingFloatInput}
                onChange={(event) => {
                  setOpeningFloatInput(event.target.value);
                  setOverrideApprovalToken(null);
                }}
                placeholder={currencyScale === 0 ? "e.g. 50000" : "e.g. 50000.00"}
                className="h-11 font-mono text-base font-semibold tabular-nums"
                required
              />
              {openingFloatInput.trim() && !parsedOpening.valid && parsedOpening.error ? (
                <p className="text-[11px] text-[var(--status-danger-fg)]">{parsedOpening.error}</p>
              ) : (
                <p className="text-[11px] text-[var(--text-muted)]">{c.openingFloatHelper}</p>
              )}
            </div>

            {isFloatOverridden ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-float-override-reason">{c.floatOverrideReasonLabel} *</Label>
                <Input
                  id="open-float-override-reason"
                  data-testid="open-float-override-reason-input"
                  value={floatOverrideReason}
                  required
                  minLength={3}
                  maxLength={500}
                  onChange={(event) => setFloatOverrideReason(event.target.value)}
                  placeholder={c.floatOverrideReasonHint}
                />
                <p className="text-[11px] text-[var(--status-warning-fg)]">
                  {c.floatOverrideReasonHint}
                  {!canSelfOverrideFloat && overrideApprovalToken
                    ? " Manager PIN authorization attached."
                    : ""}
                </p>
              </div>
            ) : null}

            {activePendingHandover ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-handover-note">
                  {c.handoverNoteLabel} {requireHandoverNote ? "*" : "(optional if exact match)"}
                </Label>
                <Input
                  id="open-handover-note"
                  value={handoverNote}
                  required={requireHandoverNote}
                  minLength={requireHandoverNote ? 3 : undefined}
                  maxLength={500}
                  onChange={(event) => setHandoverNote(event.target.value)}
                  placeholder={c.handoverNoteHint}
                />
                <p className="text-[11px] text-[var(--text-muted)]">{c.handoverNoteHint}</p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="open-session-note">{c.openingNoteLabel}</Label>
              <Input
                id="open-session-note"
                value={openingNote}
                maxLength={500}
                onChange={(event) => setOpeningNote(event.target.value)}
                placeholder={c.openingNotePlaceholder}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={openMutation.isPending}
                onClick={onClose}
              >
                {t.common.cancel}
              </Button>
              <Button
                type="submit"
                data-testid="open-session-submit"
                disabled={openMutation.isPending || !effectiveDrawerId || !parsedOpening.valid}
              >
                {openMutation.isPending ? "Opening..." : c.openSessionButton}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {floatSuggestion && parsedOpening.normalized ? (
        <ManagerApprovalModal
          open={approvalModalOpen}
          onClose={() => setApprovalModalOpen(false)}
          action="OPENING_FLOAT_OVERRIDE"
          branchId={branchId}
          binding={{
            branchId,
            cashDrawerId: effectiveDrawerId,
            suggestedOpeningFloat: floatSuggestion.suggestedOpeningFloat,
            openingFloat: parsedOpening.normalized,
          }}
          description={`Authorize changing opening float from ${formatMoneyDisplay(
            floatSuggestion.suggestedOpeningFloat,
            currencyScale,
            currency,
          )} to ${formatMoneyDisplay(parsedOpening.normalized, currencyScale, currency)}.`}
          defaultReason={floatOverrideReason.trim()}
          onApproved={(approval) => {
            setApprovalModalOpen(false);
            setOverrideApprovalToken(approval.approvalToken);
            openMutation.mutate(approval.approvalToken);
          }}
        />
      ) : null}
    </>
  );
}
