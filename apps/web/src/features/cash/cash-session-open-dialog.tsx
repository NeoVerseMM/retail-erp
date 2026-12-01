"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Banknote } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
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
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale } = useI18n();
  const c = t.cash;
  const om = t.modules.cash.openDialog;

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
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  function resetFormState(): void {
    setOpeningFloatInput("");
    setOpeningNote("");
    setFloatOverrideReason("");
    setOverrideApprovalToken(null);
    setApprovalModalOpen(false);
    setHandoverNote("");
    setConflictHandover(null);
    setRequireHandoverNote(false);
    setSubmitError(null);
  }

  function handleCloseDialog(): void {
    if (openMutation.isPending) {
      return;
    }
    resetFormState();
    onClose();
  }

  const drawersQuery = useQuery({
    queryKey: ["cash-drawers", branchId],
    enabled: open && Boolean(branchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/drawers", {
        params: { query: { branchId, includeInactive: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, om.loadDrawersError));
      }
      return data;
    },
  });

  const drawers = drawersQuery.data ?? [];
  const initialDrawerCandidate = fixedDrawerId || selectedDrawerId || (drawers[0]?.id ?? "");

  const currentForDrawerQuery = useQuery({
    queryKey: ["cashier-session-current", branchId, initialDrawerCandidate],
    enabled: open && Boolean(branchId) && Boolean(initialDrawerCandidate),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/current", {
        params: { query: { branchId, cashDrawerId: initialDrawerCandidate } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const openByDrawerId = new Map(
    (currentForDrawerQuery.data?.openDrawerSessions ?? []).map((item) => [item.cashDrawerId, item]),
  );
  const autoPreferredDrawerId =
    drawers.find((d) => !openByDrawerId.has(d.id))?.id ?? drawers[0]?.id ?? "";
  const effectiveDrawerId = fixedDrawerId || selectedDrawerId || autoPreferredDrawerId;

  const selectedDrawerCurrentQuery = useQuery({
    queryKey: ["cashier-session-current", branchId, effectiveDrawerId],
    enabled: Boolean(
      open && branchId && effectiveDrawerId && effectiveDrawerId !== initialDrawerCandidate,
    ),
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

  const resolvedDrawerData =
    effectiveDrawerId === initialDrawerCandidate
      ? currentForDrawerQuery.data
      : (selectedDrawerCurrentQuery.data ?? currentForDrawerQuery.data);

  const occupiedSessionOnSelectedDrawer = effectiveDrawerId
    ? (openByDrawerId.get(effectiveDrawerId) ?? null)
    : null;

  const matchingInitialHandover =
    initialPendingHandover &&
    (!effectiveDrawerId || initialPendingHandover.cashDrawerId === effectiveDrawerId)
      ? initialPendingHandover
      : null;
  const pendingHandoverMeta = occupiedSessionOnSelectedDrawer
    ? null
    : (matchingInitialHandover ?? resolvedDrawerData?.pendingHandover ?? null);
  const activePendingHandover = occupiedSessionOnSelectedDrawer
    ? null
    : (conflictHandover ??
      (pendingHandoverMeta
        ? {
            sessionId: pendingHandoverMeta.sessionId,
            sessionNumber: pendingHandoverMeta.sessionNumber,
            cashierName: pendingHandoverMeta.cashierName,
            closedAt: pendingHandoverMeta.closedAt,
            handoverAcknowledgedByOutgoingAt: pendingHandoverMeta.handoverAcknowledgedByOutgoingAt,
          }
        : null));

  const floatSuggestion =
    activePendingHandover || occupiedSessionOnSelectedDrawer
      ? null
      : (resolvedDrawerData?.openingFloatSuggestion ?? null);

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
        throw new Error(om.branchRequiredError);
      }
      if (!effectiveDrawerId) {
        throw new Error(om.selectDrawerError);
      }
      if (!parsedOpening.valid || parsedOpening.normalized === null) {
        throw new Error(parsedOpening.error ?? om.validFloatError);
      }
      if (isFloatOverridden && floatOverrideReason.trim().length < 3) {
        throw new Error(c.floatOverrideReasonHint);
      }

      const tokenToSend = approvalTokenOverride ?? overrideApprovalToken;
      const body = {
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
      };
      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/open", {
        params: { header: { "Idempotency-Key": idempotency.getKey("open-session", body) } },
        body,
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
        throw new Error(extractApiErrorMessage(error, om.unableOpenError));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("open-session");
      resetFormState();
      onOpened(created);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : om.unableOpenError);
    },
  });

  const canManageCashSettings = hasPermission("cash.settings.manage");
  const quickCreateDrawerMutation = useMutation({
    mutationFn: async () => {
      if (!branchId) {
        throw new Error(om.branchRequiredError);
      }
      const { data, error } = await apiClient.POST("/api/v1/cash/drawers", {
        body: {
          branchId,
          code: "MAIN-DRAWER",
          name: "Main Counter Cash Drawer",
          defaultOpeningFloat: "0",
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, om.createDefaultDrawerError));
      }
      return data;
    },
    onSuccess: (created) => {
      setSelectedDrawerId(created.id);
      setSubmitError(null);
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : om.createDefaultDrawerError);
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
        onClose={handleCloseDialog}
        closeOnBackdropClick={!openMutation.isPending}
        maxWidthClassName="max-w-xl"
        title={c.openSessionButton}
        description={c.openingFloatHelper}
        testId="cash-session-open-dialog"
      >
        {drawersQuery.isLoading ? (
          <div className="space-y-3">
            <TableSkeleton rows={4} columns={2} label={t.actions.loading} />
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleCloseDialog}>
                {t.common.close}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {drawersQuery.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{om.unableLoadDrawersTitle}</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>{drawersQuery.error.message}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void drawersQuery.refetch()}
                  >
                    {om.retryButton}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : !fixedDrawerId && drawers.length === 0 ? (
              <Alert data-testid="no-cash-drawers-alert">
                <AlertTriangle className="size-4" aria-hidden="true" />
                <AlertTitle>{om.noActiveDrawerTitle}</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>{om.noActiveDrawerDesc}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageCashSettings ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={quickCreateDrawerMutation.isPending}
                        onClick={() => quickCreateDrawerMutation.mutate()}
                      >
                        {quickCreateDrawerMutation.isPending
                          ? om.creatingDrawerButton
                          : om.createDefaultDrawerButton}
                      </Button>
                    ) : null}
                    <Link
                      href="/admin/cash?tab=setup"
                      onClick={handleCloseDialog}
                      className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      {om.openDrawerSetupLink}
                    </Link>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {submitError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{om.cannotOpenTitle}</AlertTitle>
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
                      {formatMessage(om.outgoingCashierPrefix, {
                        name: activePendingHandover.cashierName,
                      })}
                      {activePendingHandover.handoverAcknowledgedByOutgoingAt
                        ? formatMessage(om.handedOverAt, {
                            time: formatDisplayDateTime(
                              activePendingHandover.handoverAcknowledgedByOutgoingAt,
                              locale,
                            ),
                          })
                        : ""}
                    </p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            {occupiedSessionOnSelectedDrawer ? (
              <Alert variant="destructive" role="alert" data-testid="open-session-occupied-alert">
                <AlertTriangle className="size-4" aria-hidden="true" />
                <AlertTitle>{c.drawerOpenByOtherTitle}</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>
                    <span className="font-mono font-semibold">
                      {occupiedSessionOnSelectedDrawer.cashDrawerCode}
                    </span>{" "}
                    {formatMessage(om.drawerOccupiedBeforeName, {
                      drawerName: occupiedSessionOnSelectedDrawer.cashDrawerName,
                    })}{" "}
                    <span className="font-semibold">
                      {occupiedSessionOnSelectedDrawer.cashierName}
                    </span>{" "}
                    (
                    <span className="font-mono">
                      {occupiedSessionOnSelectedDrawer.sessionNumber}
                    </span>
                    {formatMessage(om.drawerOccupiedOpenedAt, {
                      openedAt: formatDisplayDateTime(
                        occupiedSessionOnSelectedDrawer.openedAt,
                        locale,
                      ),
                    })}
                  </p>
                  <p className="text-[11px]">{c.drawerOpenByOtherDesc}</p>
                </AlertDescription>
              </Alert>
            ) : null}

            {!fixedDrawerId && drawers.length > 1 ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-session-drawer">{om.cashDrawerLabel}</Label>
                <Select
                  id="open-session-drawer"
                  value={effectiveDrawerId}
                  onChange={(event) => {
                    setSelectedDrawerId(event.target.value);
                    setConflictHandover(null);
                    setOverrideApprovalToken(null);
                  }}
                >
                  {drawers.map((d) => {
                    const openInfo = openByDrawerId.get(d.id);
                    return (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                        {openInfo
                          ? formatMessage(om.drawerOpenTag, {
                              cashierName: openInfo.cashierName,
                              sessionNumber: openInfo.sessionNumber,
                            })
                          : ""}
                      </option>
                    );
                  })}
                </Select>
              </div>
            ) : !fixedDrawerId && drawers.length === 1 && drawers[0] ? (
              <div className="erp-surface-subtle flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2 text-xs">
                <span className="text-[var(--text-secondary)]">{om.cashDrawerLabel}</span>
                <span className="font-medium text-[var(--text-primary)]">
                  <span className="font-mono">{drawers[0].code}</span> — {drawers[0].name}
                </span>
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
                placeholder={currencyScale === 0 ? om.floatPlaceholderInt : om.floatPlaceholderDec}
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
                  {!canSelfOverrideFloat && overrideApprovalToken ? om.managerPinAttachedNote : ""}
                </p>
              </div>
            ) : null}

            {activePendingHandover ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-handover-note">
                  {c.handoverNoteLabel} {requireHandoverNote ? "*" : om.optionalIfExactMatch}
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
                onClick={handleCloseDialog}
              >
                {t.common.cancel}
              </Button>
              <Button
                type="submit"
                data-testid="open-session-submit"
                disabled={
                  openMutation.isPending ||
                  !effectiveDrawerId ||
                  !parsedOpening.valid ||
                  Boolean(occupiedSessionOnSelectedDrawer)
                }
              >
                {openMutation.isPending ? om.openingButton : c.openSessionButton}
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
          description={formatMessage(om.authorizeOverrideDesc, {
            fromAmount: formatMoneyDisplay(
              floatSuggestion.suggestedOpeningFloat,
              currencyScale,
              currency,
            ),
            toAmount: formatMoneyDisplay(parsedOpening.normalized, currencyScale, currency),
          })}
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
