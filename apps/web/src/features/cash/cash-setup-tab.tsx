"use client";

import type { components } from "@retail-erp/api-client";
import { toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Check, Copy, Lock, Plus, Tablet, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatMoneyDisplay } from "@/lib/money";
import {
  clearBoundTerminal,
  getBoundTerminalServerSnapshot,
  readBoundTerminal,
  saveBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

type PosTerminalDto = components["schemas"]["PosTerminalDto"];
type RegisterPosTerminalResponseDto = components["schemas"]["RegisterPosTerminalResponseDto"];

interface EditableDenomRow {
  readonly key: string;
  readonly value: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
}

export function CashSetupTab() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const c = t.cash;

  const canManageCashSettings = hasPermission("cash.settings.manage");
  const canManageTerminals = hasPermission("pos.terminals.manage");
  const posPinActive = isPosPinSession(session);
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const boundTerminal = useSyncExternalStore(
    subscribeBoundTerminal,
    readBoundTerminal,
    getBoundTerminalServerSnapshot,
  );

  // Denominations state
  const [denomDraft, setDenomDraft] = useState<EditableDenomRow[] | null>(null);
  const [newDenomValue, setNewDenomValue] = useState("");
  const [denomError, setDenomError] = useState<string | null>(null);

  // Drawers state
  const [drawerBranchId, setDrawerBranchId] = useState("");
  const [drawerCode, setDrawerCode] = useState("");
  const [drawerName, setDrawerName] = useState("");
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Terminal registration & revocation state
  const [termName, setTermName] = useState("");
  const [termBranchId, setTermBranchId] = useState("");
  const [termDrawerId, setTermDrawerId] = useState("");
  const [termError, setTermError] = useState<string | null>(null);
  const [issuedCredential, setIssuedCredential] = useState<RegisterPosTerminalResponseDto | null>(
    null,
  );
  const [copiedToken, setCopiedToken] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<PosTerminalDto | null>(null);
  const [revokeReason, setRevokeReason] = useState("");

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: hasPermission("branches.read"),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
      }
      return data.data;
    },
  });

  const denomsQuery = useQuery({
    queryKey: ["cash-denominations"],
    enabled: canManageCashSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/denominations");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load cash denominations."));
      }
      return data;
    },
  });

  const drawersQuery = useQuery({
    queryKey: ["cash-drawers", "all-for-setup"],
    enabled: canManageCashSettings || canManageTerminals,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cash/drawers", {
        params: { query: { includeInactive: true } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load cash drawers."));
      }
      return data;
    },
  });

  const terminalsQuery = useQuery({
    queryKey: ["pos-terminals"],
    enabled: canManageTerminals && !posPinActive,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/pos/terminals", {
        params: { query: { includeRevoked: true } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load counter terminals."));
      }
      return data;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const defaultBranchId =
    session?.branchId ?? branches.find((b) => b.isDefault)?.id ?? branches[0]?.id ?? "";
  const effectiveDrawerBranchId = drawerBranchId || defaultBranchId;
  const effectiveTermBranchId = termBranchId || defaultBranchId;
  const allDrawers = drawersQuery.data ?? [];
  const activeDrawersForTermBranch = allDrawers.filter(
    (d) => d.isActive && (!effectiveTermBranchId || d.branchId === effectiveTermBranchId),
  );
  const effectiveTermDrawerId =
    termDrawerId && activeDrawersForTermBranch.some((d) => d.id === termDrawerId)
      ? termDrawerId
      : (activeDrawersForTermBranch[0]?.id ?? "");

  const effectiveDenoms: EditableDenomRow[] =
    denomDraft ??
    (denomsQuery.data ?? []).map((d) => ({
      key: d.id,
      value: d.value,
      isActive: d.isActive,
      sortOrder: d.sortOrder,
    }));

  const saveDenomsMutation = useMutation({
    mutationFn: async () => {
      if (effectiveDenoms.length === 0 || !effectiveDenoms.some((d) => d.isActive)) {
        throw new Error("At least one active denomination is required.");
      }
      const { data, error } = await apiClient.PUT("/api/v1/cash/denominations", {
        body: {
          items: effectiveDenoms.map((row, idx) => ({
            value: row.value,
            isActive: row.isActive,
            sortOrder: idx + 1,
          })),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to save denominations."));
      }
      return data;
    },
    onSuccess: () => {
      setDenomDraft(null);
      setDenomError(null);
      pushToast({ title: "Cash denominations updated.", variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["cash-denominations"] });
    },
    onError: (err) => {
      setDenomError(err instanceof Error ? err.message : "Failed to save denominations.");
    },
  });

  const createDrawerMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveDrawerBranchId) {
        throw new Error("Branch is required.");
      }
      const { data, error } = await apiClient.POST("/api/v1/cash/drawers", {
        body: {
          branchId: effectiveDrawerBranchId,
          code: drawerCode.trim().toUpperCase(),
          name: drawerName.trim(),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create cash drawer."));
      }
      return data;
    },
    onSuccess: (created) => {
      setDrawerCode("");
      setDrawerName("");
      setDrawerError(null);
      pushToast({ title: `Created cash drawer ${created.code}.`, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
    onError: (err) => {
      setDrawerError(err instanceof Error ? err.message : "Failed to create drawer.");
    },
  });

  const toggleDrawerMutation = useMutation({
    mutationFn: async (input: { readonly id: string; readonly isActive: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/cash/drawers/{id}", {
        params: { path: { id: input.id } },
        body: { isActive: input.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update cash drawer."));
      }
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
  });

  const registerTerminalMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveTermBranchId || !effectiveTermDrawerId) {
        throw new Error("Select an active branch and cash drawer first.");
      }
      const { data, error } = await apiClient.POST("/api/v1/pos/terminals", {
        body: {
          name: termName.trim(),
          branchId: effectiveTermBranchId,
          cashDrawerId: effectiveTermDrawerId,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to register counter terminal."));
      }
      return data;
    },
    onSuccess: (res) => {
      setTermName("");
      setTermError(null);
      setCopiedToken(false);
      setIssuedCredential(res);
      pushToast({ title: `Registered terminal "${res.terminal.name}".`, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["pos-terminals"] });
    },
    onError: (err) => {
      setTermError(err instanceof Error ? err.message : "Failed to register terminal.");
    },
  });

  const revokeTerminalMutation = useMutation({
    mutationFn: async () => {
      if (!revokeTarget) {
        throw new Error("No terminal selected.");
      }
      const { data, error } = await apiClient.POST("/api/v1/pos/terminals/{id}/revoke", {
        params: { path: { id: revokeTarget.id } },
        body: { reason: revokeReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to revoke terminal."));
      }
      return data;
    },
    onSuccess: (revoked) => {
      if (boundTerminal?.terminalId === revoked.id) {
        clearBoundTerminal();
      }
      setRevokeTarget(null);
      setRevokeReason("");
      pushToast({ title: `Revoked terminal "${revoked.name}".`, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["pos-terminals"] });
    },
    onError: (err) => {
      setTermError(err instanceof Error ? err.message : "Failed to revoke terminal.");
    },
  });

  function handleAddDenomination(): void {
    setDenomError(null);
    const trimmed = newDenomValue.trim();
    if (!trimmed) {
      return;
    }
    try {
      const dec = toDecimal(trimmed);
      if (!dec.isFinite() || dec.lte(0)) {
        setDenomError("Denomination must be greater than zero.");
        return;
      }
      const formatted = dec.toFixed(2);
      if (effectiveDenoms.some((d) => toDecimal(d.value).equals(dec))) {
        setDenomError("This denomination already exists.");
        return;
      }
      const next = [
        ...effectiveDenoms,
        {
          key: `new-${Date.now()}`,
          value: formatted,
          isActive: true,
          sortOrder: effectiveDenoms.length + 1,
        },
      ].sort((a, b) => toDecimal(a.value).cmp(toDecimal(b.value)));
      setDenomDraft(next);
      setNewDenomValue("");
    } catch {
      setDenomError("Enter a valid numeric denomination.");
    }
  }

  function handleCreateDrawerSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setDrawerError(null);
    createDrawerMutation.mutate();
  }

  function handleRegisterTerminalSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setTermError(null);
    registerTerminalMutation.mutate();
  }

  return (
    <div className="space-y-4">
      {canManageCashSettings ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Cash Denominations Card */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Banknote className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
                <span>Cash Denominations ({currency})</span>
              </CardTitle>
              <CardDescription>
                Configure notes and coins counted when opening or closing drawers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {denomError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>Denomination error</AlertTitle>
                  <AlertDescription>{denomError}</AlertDescription>
                </Alert>
              ) : null}

              {denomsQuery.isLoading ? (
                <TableSkeleton rows={5} columns={2} label={t.actions.loading} />
              ) : (
                <>
                  <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                    {effectiveDenoms.map((row) => (
                      <div
                        key={row.key}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {formatMoneyDisplay(row.value, currencyScale, currency)}
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                            <Checkbox
                              checked={row.isActive}
                              onChange={(event) =>
                                setDenomDraft(
                                  effectiveDenoms.map((item) =>
                                    item.key === row.key
                                      ? { ...item, isActive: event.target.checked }
                                      : item,
                                  ),
                                )
                              }
                            />
                            <span>{row.isActive ? t.common.active : t.common.inactive}</span>
                          </label>
                          {row.key.startsWith("new-") ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Remove new denomination"
                              onClick={() =>
                                setDenomDraft(
                                  effectiveDenoms.filter((item) => item.key !== row.key),
                                )
                              }
                              className="size-7 text-[var(--status-danger-fg)]"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      inputMode="decimal"
                      placeholder="Add denomination (e.g. 20000)"
                      value={newDenomValue}
                      onChange={(event) => setNewDenomValue(event.target.value)}
                      className="w-52 font-mono text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddDenomination}
                    >
                      <Plus className="mr-1 size-3.5" aria-hidden="true" />
                      Add
                    </Button>
                  </div>

                  <div className="flex justify-end gap-2">
                    {denomDraft ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDenomDraft(null)}
                      >
                        {t.actions.reset}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      disabled={saveDenomsMutation.isPending}
                      onClick={() => saveDenomsMutation.mutate()}
                    >
                      {saveDenomsMutation.isPending ? "Saving..." : t.actions.save}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Cash Drawers Card */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle className="text-base">Cash Drawers</CardTitle>
              <CardDescription>
                One active cashier session is permitted per cash drawer at any time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {drawerError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>Drawer error</AlertTitle>
                  <AlertDescription>{drawerError}</AlertDescription>
                </Alert>
              ) : null}

              <form onSubmit={handleCreateDrawerSubmit} className="grid gap-2.5 sm:grid-cols-12">
                {branches.length > 1 ? (
                  <div className="sm:col-span-4">
                    <Label htmlFor="new-drawer-branch" className="text-[11px]">
                      Branch
                    </Label>
                    <Select
                      id="new-drawer-branch"
                      value={effectiveDrawerBranchId}
                      onChange={(event) => setDrawerBranchId(event.target.value)}
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                <div className={branches.length > 1 ? "sm:col-span-3" : "sm:col-span-4"}>
                  <Label htmlFor="new-drawer-code" className="text-[11px]">
                    Code
                  </Label>
                  <Input
                    id="new-drawer-code"
                    value={drawerCode}
                    onChange={(event) => setDrawerCode(event.target.value)}
                    placeholder="COUNTER-1"
                    minLength={2}
                    maxLength={32}
                    className="font-mono uppercase"
                    required
                  />
                </div>
                <div className={branches.length > 1 ? "sm:col-span-5" : "sm:col-span-5"}>
                  <Label htmlFor="new-drawer-name" className="text-[11px]">
                    Drawer Name
                  </Label>
                  <Input
                    id="new-drawer-name"
                    value={drawerName}
                    onChange={(event) => setDrawerName(event.target.value)}
                    placeholder="Front Counter Drawer"
                    minLength={2}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="flex items-end sm:col-span-12">
                  <Button type="submit" size="sm" disabled={createDrawerMutation.isPending}>
                    {createDrawerMutation.isPending ? "Creating..." : "Create Cash Drawer"}
                  </Button>
                </div>
              </form>

              {drawersQuery.isLoading ? (
                <TableSkeleton rows={3} columns={4} label={t.actions.loading} />
              ) : allDrawers.length === 0 ? (
                <EmptyState title={t.emptyStates.noRecords} />
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                  {allDrawers.map((drawer) => (
                    <div
                      key={drawer.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          <span className="font-mono">{drawer.code}</span> — {drawer.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {drawer.branchCode} · {drawer.branchName}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          status={drawer.isActive ? "ACTIVE" : "INACTIVE"}
                          label={drawer.isActive ? t.common.active : t.common.inactive}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={toggleDrawerMutation.isPending}
                          onClick={() =>
                            toggleDrawerMutation.mutate({
                              id: drawer.id,
                              isActive: !drawer.isActive,
                            })
                          }
                        >
                          {drawer.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Registered Counter POS Terminals */}
      {canManageTerminals ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tablet className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>Counter POS Terminals &amp; Tablet Binding</span>
            </CardTitle>
            <CardDescription>
              Register counter tablets so sales staff can unlock via individual 4–8 digit POS PINs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Local browser binding banner */}
            <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] p-3 text-xs">
              <div>
                <p className="font-semibold text-[var(--text-primary)]">
                  {boundTerminal
                    ? `This browser is bound to: ${boundTerminal.terminalName} (${boundTerminal.domainCode})`
                    : "This browser is not bound as a counter tablet yet."}
                </p>
                {boundTerminal ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Drawer: {boundTerminal.cashDrawerName} · Terminal ID:{" "}
                    <span className="font-mono">{boundTerminal.terminalId}</span>
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {boundTerminal ? (
                  <>
                    <Link
                      href="/counter"
                      className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      {t.counter.lockScreenLink}
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => clearBoundTerminal()}
                      className="text-[var(--status-danger-fg)]"
                    >
                      {t.counter.unbindButton}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            {posPinActive ? (
              <Alert>
                <Lock className="size-4" aria-hidden="true" />
                <AlertTitle>{t.counter.posPinBadge}</AlertTitle>
                <AlertDescription>{c.passwordSessionRequiredBanner}</AlertDescription>
              </Alert>
            ) : (
              <>
                {termError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>Terminal error</AlertTitle>
                    <AlertDescription>{termError}</AlertDescription>
                  </Alert>
                ) : null}

                <form
                  onSubmit={handleRegisterTerminalSubmit}
                  className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3.5 sm:grid-cols-12"
                >
                  <div className={branches.length > 1 ? "sm:col-span-4" : "sm:col-span-5"}>
                    <Label htmlFor="term-name" className="text-xs">
                      Terminal Name
                    </Label>
                    <Input
                      id="term-name"
                      value={termName}
                      onChange={(event) => setTermName(event.target.value)}
                      placeholder="Front Counter Android Tablet"
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </div>
                  {branches.length > 1 ? (
                    <div className="sm:col-span-3">
                      <Label htmlFor="term-branch" className="text-xs">
                        Branch
                      </Label>
                      <Select
                        id="term-branch"
                        value={effectiveTermBranchId}
                        onChange={(event) => setTermBranchId(event.target.value)}
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} — {b.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                  <div className={branches.length > 1 ? "sm:col-span-3" : "sm:col-span-4"}>
                    <Label htmlFor="term-drawer" className="text-xs">
                      Cash Drawer
                    </Label>
                    <Select
                      id="term-drawer"
                      value={effectiveTermDrawerId}
                      onChange={(event) => setTermDrawerId(event.target.value)}
                    >
                      {activeDrawersForTermBranch.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="flex items-end sm:col-span-2">
                    <Button
                      type="submit"
                      size="sm"
                      data-testid="register-terminal-submit"
                      disabled={registerTerminalMutation.isPending || !effectiveTermDrawerId}
                      className="w-full"
                    >
                      {registerTerminalMutation.isPending ? "Registering..." : "Register"}
                    </Button>
                  </div>
                </form>

                {terminalsQuery.isLoading ? (
                  <TableSkeleton rows={3} columns={5} label={t.actions.loading} />
                ) : (terminalsQuery.data ?? []).length === 0 ? (
                  <EmptyState title={t.emptyStates.noRecords} />
                ) : (
                  <>
                    <h3 id="pos-terminals-heading" className="sr-only">
                      Registered POS Terminals
                    </h3>
                    <ResponsiveTableWrapper headingId="pos-terminals-heading" mode="scroll">
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>Terminal</th>
                            <th>Drawer</th>
                            <th>{t.table.status}</th>
                            <th>Last Seen</th>
                            <th className="text-end">{t.table.actions}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(terminalsQuery.data ?? []).map((term) => (
                            <tr key={term.id}>
                              <td data-label="Terminal">
                                <div className="font-semibold text-[var(--text-primary)]">
                                  {term.name}
                                </div>
                                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                                  {term.id}
                                </div>
                              </td>
                              <td data-label="Drawer" className="text-xs">
                                {term.cashDrawerCode} — {term.cashDrawerName}
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge
                                  status={term.isActive ? "ACTIVE" : "REVOKED"}
                                  label={localizeStatus(term.isActive ? "ACTIVE" : "REVOKED")}
                                />
                              </td>
                              <td
                                data-label="Last Seen"
                                className="text-xs text-[var(--text-secondary)]"
                              >
                                {term.lastSeenAt
                                  ? new Date(term.lastSeenAt).toLocaleString()
                                  : "Never"}
                              </td>
                              <td data-label={t.table.actions} className="text-end">
                                {term.isActive ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => {
                                      setRevokeTarget(term);
                                      setRevokeReason("");
                                    }}
                                  >
                                    Revoke
                                  </Button>
                                ) : (
                                  <span className="text-xs text-[var(--text-muted)]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* One-Time Device Token Registration Modal */}
      <ModalDialog
        open={Boolean(issuedCredential)}
        onClose={() => setIssuedCredential(null)}
        closeOnBackdropClick={false}
        maxWidthClassName="max-w-lg"
        title="Counter Terminal Registered"
        description="Store this one-time device token safely. It will not be shown again."
        testId="terminal-registered-token-modal"
      >
        {issuedCredential ? (
          <div className="space-y-3 text-xs">
            <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Domain Code</p>
                <p className="font-mono font-semibold">{issuedCredential.domainCode}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Terminal ID</p>
                <p className="font-mono break-all">{issuedCredential.terminal.id}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">Device Token (One-Time)</p>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-mono break-all">
                    {issuedCredential.deviceToken}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedCredential.deviceToken);
                      setCopiedToken(true);
                    }}
                  >
                    {copiedToken ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setIssuedCredential(null)}>
                {t.common.close}
              </Button>
              <Button
                type="button"
                data-testid="bind-this-tablet-now"
                onClick={() => {
                  saveBoundTerminal({
                    domainCode: issuedCredential.domainCode,
                    terminalId: issuedCredential.terminal.id,
                    terminalName: issuedCredential.terminal.name,
                    branchId: issuedCredential.terminal.branchId,
                    branchName: issuedCredential.terminal.branchName,
                    cashDrawerId: issuedCredential.terminal.cashDrawerId,
                    cashDrawerName: issuedCredential.terminal.cashDrawerName,
                    deviceToken: issuedCredential.deviceToken,
                    boundAt: new Date().toISOString(),
                  });
                  setIssuedCredential(null);
                  pushToast({
                    title: `This tablet is now bound to "${issuedCredential.terminal.name}".`,
                    variant: "success",
                  });
                }}
              >
                Bind This Tablet Now
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Revoke Terminal Confirmation Modal */}
      <ModalDialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        maxWidthClassName="max-w-md"
        title={`Revoke Terminal — ${revokeTarget?.name ?? ""}`}
        description="Revoking immediately invalidates active POS PIN sessions on this terminal."
        testId="terminal-revoke-modal"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            revokeTerminalMutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="revoke-terminal-reason">Revocation reason (3+ characters)</Label>
            <Input
              id="revoke-terminal-reason"
              value={revokeReason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setRevokeReason(event.target.value)}
              placeholder="Tablet replaced or lost"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRevokeTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={revokeTerminalMutation.isPending}>
              {revokeTerminalMutation.isPending ? "Revoking..." : "Confirm Revoke"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
