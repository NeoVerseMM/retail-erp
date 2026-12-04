"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Lock, Tablet } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  isInteractiveRowTarget,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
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
import { parseSimpleCashInput } from "./cash-helpers";

type PosTerminalDto = components["schemas"]["PosTerminalDto"];
type RegisterPosTerminalResponseDto = components["schemas"]["RegisterPosTerminalResponseDto"];

export function CashSetupTab() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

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

  // Drawers state
  const [drawerBranchId, setDrawerBranchId] = useState("");
  const [drawerCode, setDrawerCode] = useState("");
  const [drawerName, setDrawerName] = useState("");
  const [drawerDefaultFloat, setDrawerDefaultFloat] = useState("0");
  const [editingFloatById, setEditingFloatById] = useState<Record<string, string>>({});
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
  const [bindError, setBindError] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<PosTerminalDto | null>(null);
  const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: hasPermission("branches.read"),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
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
        throw new Error(extractApiErrorMessage(error, t("cash.openDialog.loadDrawersError")));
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
        throw new Error(extractApiErrorMessage(error, t("cash.setup.loadTerminalsError")));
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

  const createDrawerMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveDrawerBranchId) {
        throw new Error(t("cash.openDialog.branchRequiredError"));
      }
      const parsedFloat = parseSimpleCashInput(
        drawerDefaultFloat || "0",
        currencyScale,
        t("cash.defaultOpeningFloatLabel"),
      );
      if (!parsedFloat.valid || parsedFloat.normalized === null) {
        throw new Error(parsedFloat.error ?? t("cash.setup.invalidDefaultFloatError"));
      }
      const { data, error } = await apiClient.POST("/api/v1/cash/drawers", {
        body: {
          branchId: effectiveDrawerBranchId,
          code: drawerCode.trim().toUpperCase(),
          name: drawerName.trim(),
          defaultOpeningFloat: parsedFloat.normalized,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.createDrawerError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setDrawerCode("");
      setDrawerName("");
      setDrawerDefaultFloat("0");
      setDrawerError(null);
      pushToast({
        title: t("cash.setup.toastCreatedDrawer", { code: created.code }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
    onError: (err) => {
      setDrawerError(err instanceof Error ? err.message : t("cash.setup.createDrawerError"));
    },
  });

  const updateDrawerDefaultFloatMutation = useMutation({
    mutationFn: async (input: { readonly id: string; readonly defaultOpeningFloat: string }) => {
      const parsed = parseSimpleCashInput(
        input.defaultOpeningFloat,
        currencyScale,
        t("cash.defaultOpeningFloatLabel"),
      );
      if (!parsed.valid || parsed.normalized === null) {
        throw new Error(parsed.error ?? t("cash.setup.invalidDefaultFloatError"));
      }
      const { data, error } = await apiClient.PATCH("/api/v1/cash/drawers/{id}", {
        params: { path: { id: input.id } },
        body: { defaultOpeningFloat: parsed.normalized },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.updateDrawerFloatError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setDrawerError(null);
      setEditingFloatById((prev) => {
        const next = { ...prev };
        delete next[updated.id];
        return next;
      });
      pushToast({
        title: t("cash.setup.toastUpdatedDrawerFloat", { code: updated.code }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
    },
    onError: (err) => {
      setDrawerError(err instanceof Error ? err.message : t("cash.setup.updateDrawerFloatError"));
    },
  });

  const toggleDrawerMutation = useMutation({
    mutationFn: async (input: { readonly id: string; readonly isActive: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/cash/drawers/{id}", {
        params: { path: { id: input.id } },
        body: { isActive: input.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.updateDrawerError")));
      }
      return data;
    },
    onSuccess: () => {
      setDrawerError(null);
      void queryClient.invalidateQueries({ queryKey: ["cash-drawers"] });
    },
    onError: (err) => {
      setDrawerError(err instanceof Error ? err.message : t("cash.setup.updateDrawerError"));
    },
  });

  const registerTerminalMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveTermBranchId || !effectiveTermDrawerId) {
        throw new Error(t("cash.setup.selectBranchDrawerError"));
      }
      const { data, error } = await apiClient.POST("/api/v1/pos/terminals", {
        body: {
          name: termName.trim(),
          branchId: effectiveTermBranchId,
          cashDrawerId: effectiveTermDrawerId,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.registerTerminalError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setTermName("");
      setTermError(null);
      setBindError(null);
      setCopiedToken(false);
      setIssuedCredential(res);
      pushToast({
        title: t("cash.setup.toastRegisteredTerminal", { name: res.terminal.name }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["pos-terminals"] });
    },
    onError: (err) => {
      setTermError(err instanceof Error ? err.message : t("cash.setup.registerTerminalError"));
    },
  });

  const bindBrowserMutation = useMutation({
    mutationFn: async (credential: RegisterPosTerminalResponseDto) => {
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/pin-roster", {
        body: {
          domainCode: credential.domainCode,
          terminalId: credential.terminal.id,
          deviceToken: credential.deviceToken,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.bindTabletError")));
      }
      return credential;
    },
    onSuccess: (credential) => {
      setBindError(null);
      saveBoundTerminal({
        domainCode: credential.domainCode,
        terminalId: credential.terminal.id,
        terminalName: credential.terminal.name,
        branchId: credential.terminal.branchId,
        branchName: credential.terminal.branchName,
        cashDrawerId: credential.terminal.cashDrawerId,
        cashDrawerName: credential.terminal.cashDrawerName,
        boundAt: new Date().toISOString(),
      });
      setIssuedCredential(null);
      pushToast({
        title: t("cash.setup.toastTabletBound", {
          name: credential.terminal.name,
        }),
        variant: "success",
      });
    },
    onError: (err) => {
      setBindError(err instanceof Error ? err.message : t("cash.setup.bindTabletError"));
    },
  });

  const revokeTerminalMutation = useMutation({
    mutationFn: async () => {
      if (!revokeTarget) {
        throw new Error(t("cash.setup.noTerminalSelectedError"));
      }
      const { data, error } = await apiClient.POST("/api/v1/pos/terminals/{id}/revoke", {
        params: { path: { id: revokeTarget.id } },
        body: { reason: revokeReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("cash.setup.revokeTerminalError")));
      }
      return data;
    },
    onSuccess: async (revoked) => {
      if (boundTerminal?.terminalId === revoked.id) {
        await apiClient.POST("/api/v1/auth/staff/terminal-unbind", {}).catch(() => undefined);
        clearBoundTerminal();
      }
      setRevokeTarget(null);
      setRevokeReason("");
      setRevokeError(null);
      pushToast({
        title: t("cash.setup.toastRevokedTerminal", { name: revoked.name }),
        variant: "info",
      });
      void queryClient.invalidateQueries({ queryKey: ["pos-terminals"] });
    },
    onError: (err) => {
      setRevokeError(err instanceof Error ? err.message : t("cash.setup.revokeTerminalError"));
    },
  });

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
          {/* Cash Drawers Card */}
          <Card className="lg:col-span-12">
            <CardHeader>
              <CardTitle>{t("cash.setup.drawersCardTitle")}</CardTitle>
              <CardDescription>{t("cash.setup.drawersCardDesc", { currency })}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {drawerError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("cash.setup.drawerErrorTitle")}</AlertTitle>
                  <AlertDescription>{drawerError}</AlertDescription>
                </Alert>
              ) : null}

              <form onSubmit={handleCreateDrawerSubmit} className="grid gap-2.5 sm:grid-cols-12">
                {branches.length > 1 ? (
                  <div className="sm:col-span-3">
                    <Label htmlFor="new-drawer-branch">{t("table.branch")}</Label>
                    <Select
                      id="new-drawer-branch"
                      value={effectiveDrawerBranchId}
                      onChange={(event) => setDrawerBranchId(event.target.value)}
                      className="min-h-[max(2rem,var(--target-size))]"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                <div className={branches.length > 1 ? "sm:col-span-2" : "sm:col-span-3"}>
                  <Label htmlFor="new-drawer-code">{t("table.code")}</Label>
                  <Input
                    id="new-drawer-code"
                    value={drawerCode}
                    onChange={(event) => setDrawerCode(event.target.value)}
                    placeholder={t("cash.setup.codePlaceholder")}
                    minLength={2}
                    maxLength={32}
                    className="min-h-[max(2rem,var(--target-size))] font-mono"
                    required
                  />
                </div>
                <div className={branches.length > 1 ? "sm:col-span-4" : "sm:col-span-5"}>
                  <Label htmlFor="new-drawer-name">{t("cash.setup.drawerNameLabel")}</Label>
                  <Input
                    id="new-drawer-name"
                    value={drawerName}
                    onChange={(event) => setDrawerName(event.target.value)}
                    placeholder={t("cash.setup.drawerNamePlaceholder")}
                    minLength={2}
                    maxLength={120}
                    className="min-h-[max(2rem,var(--target-size))]"
                    required
                  />
                </div>
                <div className={branches.length > 1 ? "sm:col-span-3" : "sm:col-span-4"}>
                  <Label htmlFor="new-drawer-default-float">
                    {t("cash.defaultOpeningFloatLabel")} ({currency})
                  </Label>
                  <Input
                    id="new-drawer-default-float"
                    inputMode="decimal"
                    value={drawerDefaultFloat}
                    onChange={(event) => setDrawerDefaultFloat(event.target.value)}
                    placeholder={t("common.amountExamplePlaceholder")}
                    className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                  />
                </div>
                <div className="flex items-end sm:col-span-12">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createDrawerMutation.isPending}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {createDrawerMutation.isPending
                      ? t("actions.creating")
                      : t("cash.setup.createDrawerButton")}
                  </Button>
                </div>
              </form>

              {drawersQuery.isLoading ? (
                <TableSkeleton rows={3} columns={4} label={t("actions.loading")} />
              ) : allDrawers.length === 0 ? (
                <EmptyState title={t("emptyStates.noRecords")} />
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
                  {allDrawers.map((drawer) => {
                    const floatInputVal =
                      editingFloatById[drawer.id] ?? drawer.defaultOpeningFloat ?? "0";
                    const hasEditedFloat =
                      editingFloatById[drawer.id] !== undefined &&
                      editingFloatById[drawer.id] !== drawer.defaultOpeningFloat;
                    return (
                      <div
                        key={drawer.id}
                        className="erp-type-body flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <div>
                          <p className="erp-type-body-strong">
                            <span className="font-mono">{drawer.code}</span> — {drawer.name}
                          </p>
                          <p className="erp-type-caption">
                            {drawer.branchCode} · {drawer.branchName} ·{" "}
                            {t("cash.defaultOpeningFloatLabel")}:{" "}
                            <span className="tabular-nums">
                              {formatMoneyDisplay(
                                drawer.defaultOpeningFloat,
                                currencyScale,
                                currency,
                              )}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor={`drawer-float-${drawer.id}`} className="sr-only">
                              {t("cash.defaultOpeningFloatLabel")}
                            </Label>
                            <Input
                              id={`drawer-float-${drawer.id}`}
                              inputMode="decimal"
                              value={floatInputVal}
                              onChange={(event) =>
                                setEditingFloatById((prev) => ({
                                  ...prev,
                                  [drawer.id]: event.target.value,
                                }))
                              }
                              className="erp-type-table-cell min-h-[max(2rem,var(--target-size))] w-28 tabular-nums"
                            />
                            {hasEditedFloat ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={updateDrawerDefaultFloatMutation.isPending}
                                onClick={() =>
                                  updateDrawerDefaultFloatMutation.mutate({
                                    id: drawer.id,
                                    defaultOpeningFloat: floatInputVal,
                                  })
                                }
                                className="min-h-[max(1.75rem,var(--target-size))]"
                              >
                                {t("actions.save")}
                              </Button>
                            ) : null}
                          </div>
                          <StatusBadge
                            status={drawer.isActive ? "ACTIVE" : "INACTIVE"}
                            label={drawer.isActive ? t("status.ACTIVE") : t("status.INACTIVE")}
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
                            className="min-h-[max(1.75rem,var(--target-size))]"
                          >
                            {drawer.isActive ? t("actions.deactivate") : t("actions.activate")}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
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
            <CardTitle className="flex items-center gap-2">
              <Tablet className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>{t("cash.setup.terminalsCardTitle")}</span>
            </CardTitle>
            <CardDescription>{t("cash.setup.terminalsCardDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Local browser binding banner */}
            <div className="erp-surface-subtle erp-type-body flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="erp-type-body-strong">
                  {boundTerminal
                    ? t("cash.setup.browserBoundPrefix", {
                        terminalName: boundTerminal.terminalName,
                        domainCode: boundTerminal.domainCode,
                      })
                    : t("cash.setup.browserNotBound")}
                </p>
                {boundTerminal ? (
                  <p className="erp-type-caption">
                    {t("cash.setup.boundTerminalMeta", {
                      drawerName: boundTerminal.cashDrawerName,
                    })}{" "}
                    <span className="font-mono">{boundTerminal.terminalId}</span>
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {boundTerminal ? (
                  <>
                    <Link
                      href="/counter"
                      data-erp-control
                      className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      {t("counter.lockScreenLink")}
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void apiClient
                          .POST("/api/v1/auth/staff/terminal-unbind", {})
                          .catch(() => undefined)
                          .finally(() => {
                            clearBoundTerminal();
                          });
                      }}
                      className="min-h-[max(1.75rem,var(--target-size))] text-[var(--status-danger-fg)]"
                    >
                      {t("actions.unbindTablet")}
                    </Button>
                  </>
                ) : null}
              </div>
            </div>

            {posPinActive ? (
              <Alert>
                <Lock className="size-4" aria-hidden="true" />
                <AlertTitle>{t("status.POS_PIN")}</AlertTitle>
                <AlertDescription>{t("cash.passwordSessionRequiredBanner")}</AlertDescription>
              </Alert>
            ) : (
              <>
                {termError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("cash.setup.terminalErrorTitle")}</AlertTitle>
                    <AlertDescription>{termError}</AlertDescription>
                  </Alert>
                ) : null}

                <form
                  onSubmit={handleRegisterTerminalSubmit}
                  className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3.5 sm:grid-cols-12"
                >
                  <div className={branches.length > 1 ? "sm:col-span-4" : "sm:col-span-5"}>
                    <Label htmlFor="term-name">{t("cash.setup.terminalNameLabel")}</Label>
                    <Input
                      id="term-name"
                      value={termName}
                      onChange={(event) => setTermName(event.target.value)}
                      placeholder={t("cash.setup.terminalNamePlaceholder")}
                      minLength={2}
                      maxLength={120}
                      className="min-h-[max(2rem,var(--target-size))]"
                      required
                    />
                  </div>
                  {branches.length > 1 ? (
                    <div className="sm:col-span-3">
                      <Label htmlFor="term-branch">{t("table.branch")}</Label>
                      <Select
                        id="term-branch"
                        value={effectiveTermBranchId}
                        onChange={(event) => setTermBranchId(event.target.value)}
                        className="min-h-[max(2rem,var(--target-size))]"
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
                    <Label htmlFor="term-drawer">{t("cash.openDialog.cashDrawerLabel")}</Label>
                    <Select
                      id="term-drawer"
                      value={effectiveTermDrawerId}
                      onChange={(event) => setTermDrawerId(event.target.value)}
                      className="min-h-[max(2rem,var(--target-size))]"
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
                      className="min-h-[max(1.75rem,var(--target-size))] w-full"
                    >
                      {registerTerminalMutation.isPending
                        ? t("cash.setup.registeringButton")
                        : t("cash.setup.registerButton")}
                    </Button>
                  </div>
                  {!drawersQuery.isLoading && activeDrawersForTermBranch.length === 0 ? (
                    <p className="erp-type-helper-text text-[var(--status-warning-fg)] sm:col-span-12">
                      {t("cash.setup.noDrawerForBranchWarning")}
                    </p>
                  ) : null}
                </form>

                {terminalsQuery.isLoading ? (
                  <TableSkeleton rows={3} columns={5} label={t("actions.loading")} />
                ) : (terminalsQuery.data ?? []).length === 0 ? (
                  <EmptyState title={t("emptyStates.noRecords")} />
                ) : (
                  <>
                    <h3 id="pos-terminals-heading" className="sr-only">
                      {t("cash.setup.registeredTerminalsHeading")}
                    </h3>
                    <ResponsiveTableWrapper headingId="pos-terminals-heading" mode="stack">
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>{t("cash.setup.colTerminal")}</th>
                            <th>{t("table.drawer")}</th>
                            <th>{t("table.status")}</th>
                            <th>{t("cash.setup.colLastSeen")}</th>
                            <th className="w-8" aria-label={t("actions.viewDetails")} />
                          </tr>
                        </thead>
                        <tbody>
                          {(terminalsQuery.data ?? []).map((term) => (
                            <tr
                              key={term.id}
                              className="erp-row-clickable"
                              data-selected={selectedTerminalId === term.id ? "true" : undefined}
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  setSelectedTerminalId(term.id);
                                }
                              }}
                            >
                              <td data-label={t("cash.setup.colTerminal")} data-stack-primary>
                                <div className="erp-type-body-strong">{term.name}</div>
                                <div className="erp-type-caption font-mono">{term.id}</div>
                              </td>
                              <td data-label={t("table.drawer")}>
                                {term.cashDrawerCode} — {term.cashDrawerName}
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge
                                  status={term.isActive ? "ACTIVE" : "REVOKED"}
                                  label={localizeStatus(term.isActive ? "ACTIVE" : "REVOKED")}
                                />
                              </td>
                              <td
                                data-label={t("cash.setup.colLastSeen")}
                                className="text-[var(--text-secondary)]"
                              >
                                {term.lastSeenAt
                                  ? formatDisplayDateTime(term.lastSeenAt, locale)
                                  : t("cash.setup.neverSeen")}
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${term.name}`}
                                onOpen={() => setSelectedTerminalId(term.id)}
                                dataLabel={t("actions.viewDetails")}
                              />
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
        onClose={() => {
          if (!bindBrowserMutation.isPending) {
            setBindError(null);
            setIssuedCredential(null);
          }
        }}
        closeOnBackdropClick={false}
        maxWidthClassName="max-w-lg"
        title={t("cash.setup.tokenModalTitle")}
        description={t("cash.setup.tokenModalDesc")}
        testId="terminal-registered-token-modal"
      >
        {issuedCredential ? (
          <div className="erp-type-body space-y-3">
            {bindError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("cash.setup.terminalErrorTitle")}</AlertTitle>
                <AlertDescription>{bindError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("cash.setup.domainCodeLabel")}
                </p>
                <p className="font-mono font-semibold">{issuedCredential.domainCode}</p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("cash.setup.terminalIdLabel")}
                </p>
                <p className="font-mono break-all">{issuedCredential.terminal.id}</p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("cash.setup.deviceTokenOneTimeLabel")}
                </p>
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
                    className="min-h-[max(1.75rem,var(--target-size))]"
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
              <Button
                type="button"
                variant="outline"
                disabled={bindBrowserMutation.isPending}
                onClick={() => {
                  setBindError(null);
                  setIssuedCredential(null);
                }}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {t("common.close")}
              </Button>
              <Button
                type="button"
                data-testid="bind-this-tablet-now"
                disabled={bindBrowserMutation.isPending}
                onClick={() => {
                  setBindError(null);
                  bindBrowserMutation.mutate(issuedCredential);
                }}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {bindBrowserMutation.isPending
                  ? t("counter.verifyingTerminal")
                  : t("cash.setup.bindTabletButton")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Revoke Terminal Confirmation Modal */}
      {(() => {
        const inspectedTerminal = selectedTerminalId
          ? ((terminalsQuery.data ?? []).find((term) => term.id === selectedTerminalId) ?? null)
          : null;
        return (
          <SlideOverDrawer
            open={Boolean(inspectedTerminal)}
            onClose={() => setSelectedTerminalId(null)}
            title={inspectedTerminal ? inspectedTerminal.name : t("common.recordDetails")}
            description={t("cash.setup.registeredTerminalsHeading")}
            testId="pos-terminal-detail-drawer"
            size="md"
            footer={
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedTerminalId(null)}
                  className="min-h-[max(1.75rem,var(--target-size))]"
                >
                  {t("common.close")}
                </Button>
              </div>
            }
          >
            {inspectedTerminal ? (
              <div className="space-y-4">
                <DetailSummaryGrid>
                  <DetailField label={t("cash.setup.colTerminal")} value={inspectedTerminal.name} />
                  <DetailField
                    label={t("table.status")}
                    value={
                      <StatusBadge
                        status={inspectedTerminal.isActive ? "ACTIVE" : "REVOKED"}
                        label={localizeStatus(inspectedTerminal.isActive ? "ACTIVE" : "REVOKED")}
                      />
                    }
                  />
                  <DetailField
                    label={t("cash.setup.terminalIdLabel")}
                    value={inspectedTerminal.id}
                    mono
                    fullWidth
                  />
                  <DetailField
                    label={t("table.drawer")}
                    value={`${inspectedTerminal.cashDrawerCode} — ${inspectedTerminal.cashDrawerName}`}
                    fullWidth
                  />
                  <DetailField
                    label={t("cash.setup.colLastSeen")}
                    value={
                      inspectedTerminal.lastSeenAt
                        ? formatDisplayDateTime(inspectedTerminal.lastSeenAt, locale)
                        : t("cash.setup.neverSeen")
                    }
                  />
                </DetailSummaryGrid>

                {inspectedTerminal.isActive ? (
                  <DetailActionSection title={t("table.actions")}>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setRevokeError(null);
                        setRevokeTarget(inspectedTerminal);
                        setRevokeReason("");
                      }}
                      className="min-h-[max(1.75rem,var(--target-size))]"
                    >
                      {t("cash.setup.revokeButton")}
                    </Button>
                  </DetailActionSection>
                ) : null}
              </div>
            ) : null}
          </SlideOverDrawer>
        );
      })()}

      <ModalDialog
        open={Boolean(revokeTarget)}
        onClose={() => {
          setRevokeTarget(null);
          setRevokeError(null);
        }}
        maxWidthClassName="max-w-md"
        title={t("cash.setup.revokeModalTitle", { name: revokeTarget?.name ?? "" })}
        description={t("cash.setup.revokeModalDesc")}
        testId="terminal-revoke-modal"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setRevokeError(null);
            revokeTerminalMutation.mutate();
          }}
        >
          {revokeError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("cash.setup.revokeFailedTitle")}</AlertTitle>
              <AlertDescription>{revokeError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="revoke-terminal-reason">{t("cash.setup.revokeReasonLabel")}</Label>
            <Input
              id="revoke-terminal-reason"
              value={revokeReason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setRevokeReason(event.target.value)}
              placeholder={t("cash.setup.revokeReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRevokeTarget(null);
                setRevokeError(null);
              }}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={revokeTerminalMutation.isPending}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {revokeTerminalMutation.isPending
                ? t("cash.setup.revokingButton")
                : t("cash.setup.confirmRevokeButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
