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
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import {
  extractPendingHandoverFromConflictError,
  formatSuggestedIntegerFloat,
  isApiErrorCode,
  needsFloatOverrideReason,
  parseIntegerCashInput,
  sanitizeIntegerCashTyping,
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

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [selectedDrawerId, setSelectedDrawerId] = useState("");
  const [openingFloatInput, setOpeningFloatInput] = useState("");
  const [hasEditedFloat, setHasEditedFloat] = useState(false);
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
    setHasEditedFloat(false);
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
        throw new Error(extractApiErrorMessage(error, t("cash.openDialog.loadDrawersError")));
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

  const singleDrawerQuickMode = resolvedDrawerData?.cashPolicy?.singleDrawerQuickMode ?? true;
  const autoPrefilledFloat =
    !hasEditedFloat &&
    singleDrawerQuickMode &&
    !activePendingHandover &&
    !occupiedSessionOnSelectedDrawer &&
    floatSuggestion
      ? formatSuggestedIntegerFloat(floatSuggestion.suggestedOpeningFloat)
      : null;
  const effectiveOpeningFloatInput =
    hasEditedFloat || autoPrefilledFloat === null ? openingFloatInput : autoPrefilledFloat;

  const parsedOpening = parseIntegerCashInput(
    effectiveOpeningFloatInput,
    currencyScale,
    t("table.openingFloat"),
  );
  const isFloatOverridden = needsFloatOverrideReason(
    effectiveOpeningFloatInput,
    floatSuggestion,
    Boolean(activePendingHandover),
    currencyScale,
  );
  const canSelfOverrideFloat =
    hasPermission("cash.session.review") || hasPermission("cash.settings.manage");

  const openMutation = useMutation({
    mutationFn: async (approvalTokenOverride?: string) => {
      if (!branchId) {
        throw new Error(t("cash.openDialog.branchRequiredError"));
      }
      if (!effectiveDrawerId) {
        throw new Error(t("cash.openDialog.selectDrawerError"));
      }
      if (!parsedOpening.valid || parsedOpening.normalized === null) {
        throw new Error(parsedOpening.error ?? t("cash.openDialog.validFloatError"));
      }
      if (isFloatOverridden && floatOverrideReason.trim().length < 3) {
        throw new Error(t("cash.floatOverrideReasonHint"));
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
        throw new Error(extractApiErrorMessage(error, t("cash.openDialog.unableOpenError")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("open-session");
      resetFormState();
      onOpened(created);
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : t("cash.openDialog.unableOpenError"));
    },
  });

  const canManageCashSettings = hasPermission("cash.settings.manage");
  const quickCreateDrawerMutation = useMutation({
    mutationFn: async () => {
      if (!branchId) {
        throw new Error(t("cash.openDialog.branchRequiredError"));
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
        throw new Error(
          extractApiErrorMessage(error, t("cash.openDialog.createDefaultDrawerError")),
        );
      }
      return data;
    },
    onSuccess: (created) => {
      setSelectedDrawerId(created.id);
      setSubmitError(null);
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
    onError: (err) => {
      setSubmitError(
        err instanceof Error ? err.message : t("cash.openDialog.createDefaultDrawerError"),
      );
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
        title={t("cash.openSessionButton")}
        description={t("cash.openingFloatHelper")}
        testId="cash-session-open-dialog"
      >
        {drawersQuery.isLoading ? (
          <div className="space-y-3">
            <TableSkeleton rows={4} columns={2} label={t("actions.loading")} />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCloseDialog}
                className="min-h-[max(1.75rem,var(--target-size))]"
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {drawersQuery.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("cash.openDialog.unableLoadDrawersTitle")}</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>{drawersQuery.error.message}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void drawersQuery.refetch()}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {t("actions.retry")}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : !fixedDrawerId && drawers.length === 0 ? (
              <Alert variant="warning" data-testid="no-cash-drawers-alert">
                <AlertTitle>{t("cash.openDialog.noActiveDrawerTitle")}</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>{t("cash.openDialog.noActiveDrawerDesc")}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {canManageCashSettings ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={quickCreateDrawerMutation.isPending}
                        onClick={() => quickCreateDrawerMutation.mutate()}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {quickCreateDrawerMutation.isPending
                          ? t("cash.openDialog.creatingDrawerButton")
                          : t("cash.openDialog.createDefaultDrawerButton")}
                      </Button>
                    ) : null}
                    <Link
                      href="/admin/cash?tab=setup"
                      data-erp-control
                      onClick={handleCloseDialog}
                      className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      {t("cash.openDialog.openDrawerSetupLink")}
                    </Link>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {submitError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("cash.openDialog.cannotOpenTitle")}</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            ) : null}

            {activePendingHandover ? (
              <Alert data-testid="open-session-handover-alert">
                <Banknote className="size-4" aria-hidden="true" />
                <AlertTitle>{t("cash.pendingHandoverTitle")}</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>
                    {t("cash.pendingHandoverDesc")} ({activePendingHandover.sessionNumber})
                  </p>
                  {"cashierName" in activePendingHandover && activePendingHandover.cashierName ? (
                    <p className="erp-type-helper-text text-current">
                      {t("cash.openDialog.outgoingCashierPrefix", {
                        name: activePendingHandover.cashierName,
                      })}
                      {activePendingHandover.handoverAcknowledgedByOutgoingAt
                        ? t("cash.openDialog.handedOverAt", {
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
                <AlertTitle>{t("cash.drawerOpenByOtherTitle")}</AlertTitle>
                <AlertDescription className="space-y-1">
                  <p>
                    <span className="font-mono font-semibold">
                      {occupiedSessionOnSelectedDrawer.cashDrawerCode}
                    </span>{" "}
                    {t("cash.openDialog.drawerOccupiedBeforeName", {
                      drawerName: occupiedSessionOnSelectedDrawer.cashDrawerName,
                    })}{" "}
                    <span className="font-semibold">
                      {occupiedSessionOnSelectedDrawer.cashierName}
                    </span>{" "}
                    (
                    <span className="font-mono">
                      {occupiedSessionOnSelectedDrawer.sessionNumber}
                    </span>
                    {t("cash.openDialog.drawerOccupiedOpenedAt", {
                      openedAt: formatDisplayDateTime(
                        occupiedSessionOnSelectedDrawer.openedAt,
                        locale,
                      ),
                    })}
                  </p>
                  <p className="erp-type-helper-text text-current">
                    {t("cash.drawerOpenByOtherDesc")}
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}

            {!fixedDrawerId && drawers.length > 1 ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-session-drawer">{t("cash.openDialog.cashDrawerLabel")}</Label>
                <Select
                  id="open-session-drawer"
                  value={effectiveDrawerId}
                  onChange={(event) => {
                    setSelectedDrawerId(event.target.value);
                    setHasEditedFloat(false);
                    setOpeningFloatInput("");
                    setConflictHandover(null);
                    setOverrideApprovalToken(null);
                  }}
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  {drawers.map((d) => {
                    const openInfo = openByDrawerId.get(d.id);
                    return (
                      <option key={d.id} value={d.id}>
                        {d.code} — {d.name}
                        {openInfo
                          ? t("cash.openDialog.drawerOpenTag", {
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
              <div className="erp-surface-subtle erp-type-body flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2">
                <span className="text-[var(--text-secondary)]">
                  {t("cash.openDialog.cashDrawerLabel")}
                </span>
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
                className="erp-type-body flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2.5"
              >
                <div>
                  <p className="erp-type-body-strong">
                    {t("cash.floatSuggestionTitle")}:{" "}
                    <span className="erp-type-body-strong">
                      {formatMoneyDisplay(
                        floatSuggestion.suggestedOpeningFloat,
                        currencyScale,
                        currency,
                      )}
                    </span>
                  </p>
                  <p className="erp-type-helper-text">
                    {floatSuggestion.source === "PREVIOUS_DESIGNATED_FLOAT"
                      ? `${t("cash.carryForwardSourceLabel")}${floatSuggestion.previousSessionNumber ? ` (${floatSuggestion.previousSessionNumber})` : ""}`
                      : t("cash.drawerDefaultSourceLabel")}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="use-suggested-float-button"
                  onClick={() => {
                    setHasEditedFloat(true);
                    setOpeningFloatInput(
                      formatSuggestedIntegerFloat(floatSuggestion.suggestedOpeningFloat),
                    );
                    setFloatOverrideReason("");
                    setOverrideApprovalToken(null);
                  }}
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("cash.useSuggestedFloatButton")}
                </Button>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="open-float-amount">
                {t("table.openingFloat")} ({currency}) *
              </Label>
              <Input
                id="open-float-amount"
                data-testid="open-float-amount-input"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={effectiveOpeningFloatInput}
                onChange={(event) => {
                  setHasEditedFloat(true);
                  setOpeningFloatInput(sanitizeIntegerCashTyping(event.target.value));
                  setOverrideApprovalToken(null);
                }}
                placeholder={t("cash.openDialog.floatPlaceholderInt")}
                className="erp-type-financial-amount h-11"
                required
              />
              {effectiveOpeningFloatInput.trim() && !parsedOpening.valid && parsedOpening.error ? (
                <p className="erp-type-helper-text text-[var(--status-danger-fg)]">
                  {parsedOpening.error}
                </p>
              ) : autoPrefilledFloat !== null ? (
                <p className="erp-type-helper-text">{t("cash.quickOpenPrefilledHint")}</p>
              ) : (
                <p className="erp-type-helper-text">{t("cash.openingFloatHelper")}</p>
              )}
            </div>

            {isFloatOverridden ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-float-override-reason">
                  {t("cash.floatOverrideReasonLabel")} *
                </Label>
                <Input
                  id="open-float-override-reason"
                  data-testid="open-float-override-reason-input"
                  value={floatOverrideReason}
                  required
                  minLength={3}
                  maxLength={500}
                  onChange={(event) => setFloatOverrideReason(event.target.value)}
                  placeholder={t("cash.floatOverrideReasonHint")}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
                <p className="erp-type-helper-text text-[var(--status-warning-fg)]">
                  {t("cash.floatOverrideReasonHint")}
                  {!canSelfOverrideFloat && overrideApprovalToken
                    ? t("cash.openDialog.managerPinAttachedNote")
                    : ""}
                </p>
              </div>
            ) : null}

            {activePendingHandover ? (
              <div className="space-y-1.5">
                <Label htmlFor="open-handover-note">
                  {t("cash.handoverNoteLabel")}{" "}
                  {requireHandoverNote ? "*" : t("cash.openDialog.optionalIfExactMatch")}
                </Label>
                <Input
                  id="open-handover-note"
                  value={handoverNote}
                  required={requireHandoverNote}
                  minLength={requireHandoverNote ? 3 : undefined}
                  maxLength={500}
                  onChange={(event) => setHandoverNote(event.target.value)}
                  placeholder={t("cash.handoverNoteHint")}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
                <p className="erp-type-helper-text">{t("cash.handoverNoteHint")}</p>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="open-session-note">{t("cash.openingNoteLabel")}</Label>
              <Input
                id="open-session-note"
                value={openingNote}
                maxLength={500}
                onChange={(event) => setOpeningNote(event.target.value)}
                placeholder={t("cash.openingNotePlaceholder")}
                className="min-h-[max(2rem,var(--target-size))]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={openMutation.isPending}
                onClick={handleCloseDialog}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                data-testid="open-session-submit"
                disabled={
                  openMutation.isPending ||
                  !effectiveDrawerId ||
                  !parsedOpening.valid ||
                  (isFloatOverridden && floatOverrideReason.trim().length < 3) ||
                  Boolean(occupiedSessionOnSelectedDrawer)
                }
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {openMutation.isPending
                  ? t("cash.openDialog.openingButton")
                  : t("cash.openSessionButton")}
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
          description={t("cash.openDialog.authorizeOverrideDesc", {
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
