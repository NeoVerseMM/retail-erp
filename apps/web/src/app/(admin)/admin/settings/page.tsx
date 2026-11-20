"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

type NumberSequenceDto = components["schemas"]["NumberSequenceDto"];
type SettingEntryDto = components["schemas"]["SettingEntryDto"];
type SettingUpdateItemDto = components["schemas"]["SettingUpdateItemDto"];

function readSettingBoolean(
  entries: readonly SettingEntryDto[],
  key: string,
  fallback: boolean,
): boolean {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.["enabled"];
  return typeof raw === "boolean" ? raw : fallback;
}

function readSettingString(
  entries: readonly SettingEntryDto[],
  key: string,
  field: string,
  fallback: string,
): string {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.[field];
  return typeof raw === "string" ? raw : fallback;
}

function readSettingNumber(
  entries: readonly SettingEntryDto[],
  key: string,
  field: string,
  fallback: number,
): number {
  const entry = entries.find((item) => item.key === key);
  const raw = entry?.value?.[field];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : fallback;
}

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canReadSettings = hasPermission("settings.read");
  const canWriteSettings = hasPermission("settings.write");
  const canReadRoles = hasPermission("roles.read");
  const canReadBranches = hasPermission("branches.read");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Tenant settings draft overrides over server values (avoids useEffect state sync)
  const [settingsDraft, setSettingsDraft] = useState<{
    currencyCode?: string;
    currencyScale?: string;
    allowNegativeStock?: boolean;
    requireManagerPin?: boolean;
    defaultTaxRate?: string;
    receiptFooterNote?: string;
    voidWindowHours?: string;
  }>({});

  // Number sequence edit dialog state
  const [editingSeq, setEditingSeq] = useState<NumberSequenceDto | null>(null);
  const [seqPrefix, setSeqPrefix] = useState("");
  const [seqResetPeriod, setSeqResetPeriod] = useState<"YEARLY" | "NONE">("YEARLY");
  const [seqNextValue, setSeqNextValue] = useState("1");

  // Role filter
  const [roleSearch, setRoleSearch] = useState("");

  const settingsQuery = useQuery({
    queryKey: ["tenant-settings"],
    enabled: canReadSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load tenant settings."));
      }
      return data;
    },
  });

  const serverSettings = settingsQuery.data;
  const currencyCode = settingsDraft.currencyCode ?? serverSettings?.defaultCurrency ?? "MMK";
  const currencyScale = settingsDraft.currencyScale ?? String(serverSettings?.currencyScale ?? 0);
  const allowNegativeStock =
    settingsDraft.allowNegativeStock ??
    readSettingBoolean(serverSettings?.settings ?? [], "inventory.allow_negative_stock", false);
  const requireManagerPin =
    settingsDraft.requireManagerPin ??
    readSettingBoolean(
      serverSettings?.settings ?? [],
      "pos.require_manager_pin_for_override",
      true,
    );
  const defaultTaxRate =
    settingsDraft.defaultTaxRate ??
    readSettingString(
      serverSettings?.settings ?? [],
      "tax.default_rate_percent",
      "ratePercent",
      "0.00",
    );
  const receiptFooterNote =
    settingsDraft.receiptFooterNote ??
    readSettingString(serverSettings?.settings ?? [], "receipt.footer_note", "text", "");
  const voidWindowHours =
    settingsDraft.voidWindowHours ??
    String(
      readSettingNumber(serverSettings?.settings ?? [], "invoices.void_window_hours", "hours", 24),
    );

  const branchesQuery = useQuery({
    queryKey: ["settings-branches"],
    enabled: canReadSettings && canReadBranches,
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

  const sequencesQuery = useQuery({
    queryKey: ["tenant-number-sequences"],
    enabled: canReadSettings,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/number-sequences");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load number sequences."));
      }
      return data;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["tenant-roles"],
    enabled: canReadRoles,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/roles");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load roles."));
      }
      return data;
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: async () => {
      const currentData = settingsQuery.data;
      const parsedScale = Number.parseInt(currencyScale.trim(), 10);
      const parsedHours = Number.parseInt(voidWindowHours.trim(), 10);

      if (!Number.isInteger(parsedScale) || parsedScale < 0 || parsedScale > 4) {
        throw new Error("Currency scale must be an integer between 0 and 4.");
      }
      if (!Number.isInteger(parsedHours) || parsedHours < 0 || parsedHours > 720) {
        throw new Error("Invoice void window must be an integer between 0 and 720 hours.");
      }

      const updates: SettingUpdateItemDto[] = [
        {
          key: "inventory.allow_negative_stock",
          value: { enabled: allowNegativeStock },
        },
        {
          key: "pos.require_manager_pin_for_override",
          value: { enabled: requireManagerPin },
        },
        {
          key: "tax.default_rate_percent",
          value: { ratePercent: defaultTaxRate.trim() },
        },
        {
          key: "receipt.footer_note",
          value: { text: receiptFooterNote.trim() },
        },
        {
          key: "invoices.void_window_hours",
          value: { hours: parsedHours },
        },
      ];

      const normalizedCode = currencyCode.trim().toUpperCase();
      if (
        !currentData ||
        normalizedCode !== currentData.defaultCurrency ||
        parsedScale !== currentData.currencyScale
      ) {
        updates.push({
          key: "finance.currency",
          value: { currency: normalizedCode, scale: parsedScale },
        });
      }

      const { data, error } = await apiClient.PATCH("/api/v1/settings", {
        body: { settings: updates },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update tenant settings."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setFeedbackSuccess("Saved tenant configuration settings.");
      setSettingsDraft({});
      queryClient.setQueryData(["tenant-settings"], updated);
      void queryClient.invalidateQueries({ queryKey: ["tenant-settings"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to save settings.");
    },
  });

  const updateSequenceMutation = useMutation({
    mutationFn: async () => {
      if (!editingSeq) {
        throw new Error("No number sequence selected.");
      }
      const nextVal = Number.parseInt(seqNextValue.trim(), 10);
      if (!Number.isInteger(nextVal) || nextVal < 1) {
        throw new Error("Next sequence value must be a positive integer.");
      }

      const { data, error } = await apiClient.PATCH("/api/v1/number-sequences/{id}", {
        params: { path: { id: editingSeq.id } },
        body: {
          prefix: seqPrefix.trim(),
          resetPeriod: seqResetPeriod,
          nextValue: nextVal,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update number sequence."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingSeq(null);
      setFeedbackError(null);
      setFeedbackSuccess(
        `Updated ${updated.entityType} sequence (prefix: "${updated.prefix}", reset: ${updated.resetPeriod}, next: ${updated.nextValue}).`,
      );
      void queryClient.invalidateQueries({ queryKey: ["tenant-number-sequences"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update sequence.");
    },
  });

  function handleSaveSettingsSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    updateSettingsMutation.mutate();
  }

  function handleSequenceSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    updateSequenceMutation.mutate();
  }

  if (!canReadSettings && !canReadRoles) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Settings, Sequences &amp; Roles
        </h1>
        <PermissionDeniedAlert permission="settings.read" />
      </div>
    );
  }

  const branchById = new Map(
    (branchesQuery.data ?? []).map((b) => [b.id, `${b.code} — ${b.name}`]),
  );
  const normalizedRoleFilter = roleSearch.trim().toLowerCase();
  const filteredRoles = (rolesQuery.data ?? []).filter((r) => {
    if (!normalizedRoleFilter) return true;
    return (
      r.name.toLowerCase().includes(normalizedRoleFilter) ||
      (r.description ?? "").toLowerCase().includes(normalizedRoleFilter) ||
      r.permissionCodes.some((p) => p.toLowerCase().includes(normalizedRoleFilter))
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Settings, Sequences &amp; Roles
        </h1>
        <p className="text-sm text-slate-600">
          Configure tenant currency &amp; tax defaults, document numbering policies (OBD-10), and
          inspect RBAC roles and discount ceilings (OBD-07).
        </p>
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>Operation failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {canReadSettings ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Tenant Financial &amp; Operational Settings</CardTitle>
              <CardDescription>
                Default currency and scale are locked automatically once financial, inventory, or
                expense history exists (OBD-01). Timezone:{" "}
                {settingsQuery.data?.timezone ?? "Asia/Yangon"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {settingsQuery.isError ? (
                <Alert variant="destructive">
                  <AlertTitle>Settings unavailable</AlertTitle>
                  <AlertDescription>{settingsQuery.error.message}</AlertDescription>
                </Alert>
              ) : (
                <form method="post" onSubmit={handleSaveSettingsSubmit} className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="set-currency">Default Currency (ISO-4217)</Label>
                      <Input
                        id="set-currency"
                        name="currencyCode"
                        maxLength={3}
                        required
                        disabled={!canWriteSettings}
                        value={currencyCode}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({ ...prev, currencyCode: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="set-scale">Currency Decimal Scale (0–4)</Label>
                      <Input
                        id="set-scale"
                        name="currencyScale"
                        inputMode="numeric"
                        required
                        disabled={!canWriteSettings}
                        value={currencyScale}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({ ...prev, currencyScale: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="set-tax">Default Tax Rate (%)</Label>
                      <Input
                        id="set-tax"
                        name="defaultTaxRate"
                        inputMode="decimal"
                        required
                        disabled={!canWriteSettings}
                        value={defaultTaxRate}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({ ...prev, defaultTaxRate: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="set-void-hours">Invoice Void Window (hours)</Label>
                      <Input
                        id="set-void-hours"
                        name="voidWindowHours"
                        inputMode="numeric"
                        required
                        disabled={!canWriteSettings}
                        value={voidWindowHours}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({ ...prev, voidWindowHours: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="set-footer">Receipt Footer Note (max 500 characters)</Label>
                    <Input
                      id="set-footer"
                      name="receiptFooterNote"
                      maxLength={500}
                      disabled={!canWriteSettings}
                      placeholder="Thank you for shopping with us."
                      value={receiptFooterNote}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          receiptFooterNote: e.target.value,
                        }))
                      }
                    />
                  </div>

                  <div className="flex flex-wrap gap-6 pt-1">
                    <label htmlFor="set-neg-stock" className="flex items-center gap-2 text-sm">
                      <input
                        id="set-neg-stock"
                        type="checkbox"
                        checked={allowNegativeStock}
                        disabled={!canWriteSettings}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            allowNegativeStock: e.target.checked,
                          }))
                        }
                      />
                      Allow negative inventory stock
                    </label>

                    <label htmlFor="set-mgr-pin" className="flex items-center gap-2 text-sm">
                      <input
                        id="set-mgr-pin"
                        type="checkbox"
                        checked={requireManagerPin}
                        disabled={!canWriteSettings}
                        onChange={(e) =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            requireManagerPin: e.target.checked,
                          }))
                        }
                      />
                      Require manager approval for POS discount overrides
                    </label>
                  </div>

                  {canWriteSettings ? (
                    <Button type="submit" disabled={updateSettingsMutation.isPending}>
                      {updateSettingsMutation.isPending ? "Saving..." : "Save Settings"}
                    </Button>
                  ) : null}
                </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle id="number-sequences-heading">
                Document Number Sequences (OBD-10)
              </CardTitle>
              <CardDescription>
                Configure document prefixes, YEARLY vs. NONE reset policies, and strictly
                non-decreasing next sequence counters.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="number-sequences-heading">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="px-3 py-2">Document Type</th>
                      <th className="px-3 py-2">Scope / Branch</th>
                      <th className="px-3 py-2">Prefix</th>
                      <th className="px-3 py-2">Reset Policy</th>
                      <th className="px-3 py-2">Current Period</th>
                      <th className="px-3 py-2">Next Value</th>
                      {canWriteSettings ? <th className="px-3 py-2">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {(sequencesQuery.data ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                          {sequencesQuery.isLoading
                            ? "Loading number sequences..."
                            : "No number sequences initialized yet."}
                        </td>
                      </tr>
                    ) : (
                      (sequencesQuery.data ?? []).map((seq) => (
                        <tr key={seq.id} className="border-b border-slate-100">
                          <td className="px-3 py-2 font-medium text-slate-900">{seq.entityType}</td>
                          <td className="px-3 py-2 text-xs text-slate-600">
                            {seq.branchId
                              ? (branchById.get(seq.branchId) ?? seq.branchId)
                              : "Tenant-wide"}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs">{seq.prefix}</td>
                          <td className="px-3 py-2">{seq.resetPeriod}</td>
                          <td className="px-3 py-2 font-mono text-xs">{seq.currentPeriodKey}</td>
                          <td className="px-3 py-2 font-medium">{seq.nextValue}</td>
                          {canWriteSettings ? (
                            <td className="px-3 py-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingSeq(seq);
                                  setSeqPrefix(seq.prefix);
                                  setSeqResetPeriod(seq.resetPeriod);
                                  setSeqNextValue(String(seq.nextValue));
                                }}
                              >
                                Configure
                              </Button>
                            </td>
                          ) : null}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>
        </>
      ) : null}

      {canReadRoles ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle id="roles-overview-heading">RBAC Roles &amp; Discount Ceilings</CardTitle>
              <CardDescription>
                Inspect configured staff roles, server-enforced POS discount caps (OBD-07), and
                granted permission scopes.
              </CardDescription>
            </div>
            <div className="w-full sm:w-64 space-y-1">
              <Label htmlFor="role-filter" className="sr-only">
                Filter roles or permission codes
              </Label>
              <Input
                id="role-filter"
                placeholder="Filter role or permission..."
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent>
            {rolesQuery.isError ? (
              <Alert variant="destructive">
                <AlertTitle>Roles unavailable</AlertTitle>
                <AlertDescription>{rolesQuery.error.message}</AlertDescription>
              </Alert>
            ) : (
              <ResponsiveTableWrapper headingId="roles-overview-heading">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Max Discount</th>
                      <th className="px-3 py-2">Permissions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRoles.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-4 text-center text-slate-500">
                          {rolesQuery.isLoading
                            ? "Loading roles..."
                            : "No roles match your search."}
                        </td>
                      </tr>
                    ) : (
                      filteredRoles.map((role) => (
                        <tr key={role.id} className="border-b border-slate-100 align-top">
                          <td className="px-3 py-2">
                            <div className="font-medium text-slate-900">{role.name}</div>
                            {role.description ? (
                              <p className="text-xs text-slate-500">{role.description}</p>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {role.isSystem ? "System" : "Custom"}
                          </td>
                          <td className="px-3 py-2 font-medium">{role.maxDiscountPercent}%</td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap gap-1">
                              {role.permissionCodes.map((code) => (
                                <span
                                  key={code}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700"
                                >
                                  {code}
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>
      ) : null}

      <ModalDialog
        open={Boolean(editingSeq)}
        onClose={() => setEditingSeq(null)}
        title={`Configure ${editingSeq?.entityType ?? ""} Sequence`}
        description="Next sequence value can only increase or stay unchanged; lowering past issued counters is blocked server-side."
      >
        <form onSubmit={handleSequenceSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="seq-prefix">Prefix</Label>
            <Input
              id="seq-prefix"
              name="prefix"
              required
              maxLength={32}
              value={seqPrefix}
              onChange={(e) => setSeqPrefix(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="seq-reset">Reset Policy</Label>
              <select
                id="seq-reset"
                name="resetPeriod"
                className={SELECT_FIELD_CLASSNAME}
                value={seqResetPeriod}
                onChange={(e) => setSeqResetPeriod(e.target.value as "YEARLY" | "NONE")}
              >
                <option value="YEARLY">YEARLY</option>
                <option value="NONE">NONE</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="seq-next">Next Value</Label>
              <Input
                id="seq-next"
                name="nextValue"
                inputMode="numeric"
                required
                value={seqNextValue}
                onChange={(e) => setSeqNextValue(e.target.value)}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingSeq(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateSequenceMutation.isPending}>
              {updateSequenceMutation.isPending ? "Saving..." : "Update Sequence"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
