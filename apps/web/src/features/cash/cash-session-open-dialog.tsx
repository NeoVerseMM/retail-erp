"use client";

import type { components } from "@retail-erp/api-client";
import { generateSafeUuid } from "@retail-erp/shared-utils";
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
import { useAuth } from "@/providers/auth-provider";
import {
  computeDenominationLinesPreview,
  extractPendingHandoverFromConflictError,
  isApiErrorCode,
} from "./cash-helpers";
import { DenominationCounter } from "./denomination-counter";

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
  const { session } = useAuth();
  const { t } = useI18n();
  const c = t.cash;

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [selectedDrawerId, setSelectedDrawerId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [handoverNote, setHandoverNote] = useState("");
  const [conflictHandover, setConflictHandover] = useState<{
    readonly sessionId: string;
    readonly sessionNumber: string;
  } | null>(null);
  const [requireHandoverNote, setRequireHandoverNote] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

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
    enabled: open && Boolean(branchId) && Boolean(effectiveDrawerId) && !initialPendingHandover,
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

  const activePendingHandover =
    conflictHandover ??
    (initialPendingHandover
      ? {
          sessionId: initialPendingHandover.sessionId,
          sessionNumber: initialPendingHandover.sessionNumber,
        }
      : currentForDrawerQuery.data?.pendingHandover
        ? {
            sessionId: currentForDrawerQuery.data.pendingHandover.sessionId,
            sessionNumber: currentForDrawerQuery.data.pendingHandover.sessionNumber,
          }
        : null);

  const openMutation = useMutation({
    mutationFn: async () => {
      if (!branchId) {
        throw new Error("Branch is required.");
      }
      if (!effectiveDrawerId) {
        throw new Error("Select a cash drawer.");
      }
      const denoms = denomsQuery.data ?? [];
      const preview = computeDenominationLinesPreview(denoms, quantities, currencyScale);
      if (preview.lines.length === 0) {
        throw new Error("No active cash denominations configured.");
      }

      const { data, error } = await apiClient.POST("/api/v1/cashier-sessions/open", {
        params: { header: { "Idempotency-Key": generateSafeUuid() } },
        body: {
          branchId,
          cashDrawerId: effectiveDrawerId,
          denominations: preview.lines.map((l) => ({
            value: l.value,
            quantity: l.quantity,
          })),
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
        throw new Error(extractApiErrorMessage(error, "Unable to open cashier session."));
      }
      return data;
    },
    onSuccess: (created) => {
      setQuantities({});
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
    openMutation.mutate();
  }

  return (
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
      {denomsQuery.isLoading || drawersQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t.actions.loading} />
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
              <AlertDescription>
                {c.pendingHandoverDesc} ({activePendingHandover.sessionNumber})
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

          <DenominationCounter
            denominations={denomsQuery.data ?? []}
            quantities={quantities}
            onChange={(val, qty) => setQuantities((prev) => ({ ...prev, [val]: qty }))}
            currency={currency}
            currencyScale={currencyScale}
            totalLabel={c.openingFloatLabel}
            helperNote={c.openingFloatHelper}
            disabled={openMutation.isPending}
            testIdPrefix="open-denom"
          />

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
              disabled={openMutation.isPending || !effectiveDrawerId}
            >
              {openMutation.isPending ? "Opening..." : c.openSessionButton}
            </Button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
