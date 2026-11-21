"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type LoyaltyRuleType = components["schemas"]["LoyaltyRuleDto"]["ruleType"];

export default function AdminLoyaltyPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const canReadCustomers = hasPermission("customers.read");
  const canManageLoyalty = hasPermission("loyalty.manage");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  const [programName, setProgramName] = useState("Pilot Shop Loyalty");
  const [programActive, setProgramActive] = useState(true);
  const [pointsCurrencyRatio, setPointsCurrencyRatio] = useState("100");
  const [expiryDays, setExpiryDays] = useState("365");
  const [allowNegativeClawback, setAllowNegativeClawback] = useState(false);

  const [ruleType, setRuleType] = useState<LoyaltyRuleType>("EARN_ON_PAID");
  const [minEligibleAmount, setMinEligibleAmount] = useState("0");
  const [pointsPerUnit, setPointsPerUnit] = useState("0.0100");
  const [maxRedeemPercent, setMaxRedeemPercent] = useState("50.00");
  const [ruleActive, setRuleActive] = useState(true);

  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustNotes, setAdjustNotes] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const programQuery = useQuery({
    queryKey: ["loyalty-program"],
    enabled: canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/loyalty/program");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load loyalty program."));
      }
      if (data.program) {
        setProgramName(data.program.name);
        setProgramActive(data.program.isActive);
        setPointsCurrencyRatio(data.program.pointsCurrencyRatio);
        setExpiryDays(data.program.expiryDays !== null ? String(data.program.expiryDays) : "");
        setAllowNegativeClawback(data.program.allowNegativeClawback);
      }
      return data;
    },
  });

  const customersQuery = useQuery({
    queryKey: ["loyalty-customers"],
    enabled: canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data.data.filter((c) => !c.isWalkIn);
    },
  });

  const namedCustomers = customersQuery.data ?? [];
  const effectiveCustomerId = selectedCustomerId || namedCustomers[0]?.id || "";

  const accountQuery = useQuery({
    queryKey: ["loyalty-account", effectiveCustomerId],
    enabled: canReadCustomers && Boolean(effectiveCustomerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/loyalty/accounts/{customerId}", {
        params: { path: { customerId: effectiveCustomerId }, query: { page: 1, limit: 25 } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customer loyalty ledger."));
      }
      return data;
    },
  });

  const saveProgramMutation = useMutation({
    mutationFn: async () => {
      const trimmedExpiry = expiryDays.trim();
      const { data, error } = await apiClient.PUT("/api/v1/loyalty/program", {
        body: {
          name: programName.trim(),
          isActive: programActive,
          pointsCurrencyRatio: pointsCurrencyRatio.trim(),
          expiryDays: trimmedExpiry ? Number.parseInt(trimmedExpiry, 10) : null,
          allowNegativeClawback,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to save loyalty program."));
      }
      return data;
    },
    onSuccess: (saved) => {
      setFeedbackError(null);
      setFeedbackSuccess(`Saved loyalty program "${saved.name}".`);
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to save loyalty program.");
    },
  });

  const createRuleMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/rules", {
        body: {
          ruleType,
          minEligibleAmount: minEligibleAmount.trim() || "0",
          pointsPerUnit: pointsPerUnit.trim() || "0",
          maxRedeemPercent: maxRedeemPercent.trim() || "100.00",
          isActive: ruleActive,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create loyalty rule."));
      }
      return data;
    },
    onSuccess: (created) => {
      setFeedbackError(null);
      setFeedbackSuccess(`Created ${created.ruleType} rule.`);
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to create loyalty rule.");
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async (input: { readonly ruleId: string; readonly isActive: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/loyalty/rules/{id}", {
        params: { path: { id: input.ruleId } },
        body: { isActive: input.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to update loyalty rule."));
      }
      return data;
    },
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess("Updated loyalty rule status.");
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update rule.");
    },
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/adjustments", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() },
        },
        body: {
          customerId: effectiveCustomerId,
          pointsDelta: adjustDelta.trim(),
          notes: adjustNotes.trim(),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to adjust loyalty points."));
      }
      return data;
    },
    onSuccess: (tx) => {
      setFeedbackError(null);
      setFeedbackSuccess(
        `Adjusted loyalty balance by ${tx.pointsDelta} points (new balance: ${tx.balanceAfter}).`,
      );
      setAdjustDelta("");
      setAdjustNotes("");
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account", effectiveCustomerId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to adjust points.");
    },
  });

  const sweepMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/expire-sweep");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to run expiry sweep."));
      }
      return data;
    },
    onSuccess: (result) => {
      setFeedbackError(null);
      setFeedbackSuccess(
        `Expiry sweep completed: ${result.accountsSwept} account(s) swept, ${result.pointsExpired} points expired.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Expiry sweep failed.");
    },
  });

  function handleSaveProgram(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    saveProgramMutation.mutate();
  }

  function handleCreateRule(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    createRuleMutation.mutate();
  }

  function handleAdjustPoints(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    adjustMutation.mutate();
  }

  if (!canReadCustomers) {
    return <PermissionDeniedAlert permission="customers.read" />;
  }

  const programBundle = programQuery.data;
  const rules = programBundle?.rules ?? [];
  const account = accountQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {t.pages.loyalty.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t.pages.loyalty.subtitle}</p>
        </div>
        {canManageLoyalty ? (
          <Button
            type="button"
            variant="outline"
            disabled={sweepMutation.isPending}
            onClick={() => sweepMutation.mutate()}
          >
            {sweepMutation.isPending ? "Sweeping..." : "Run Expiry Sweep"}
          </Button>
        ) : null}
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>Action failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Active Program Configuration (OBD-08)</CardTitle>
            <CardDescription>
              1 point = configured {currency} currency units when redeemed; expiry and
              negative-clawback policy apply tenant-wide.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form method="post" onSubmit={handleSaveProgram} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="program-name">Program name</Label>
                <Input
                  id="program-name"
                  name="programName"
                  required
                  value={programName}
                  disabled={!canManageLoyalty}
                  onChange={(e) => setProgramName(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="program-ratio">Point currency value ({currency} / pt)</Label>
                  <Input
                    id="program-ratio"
                    name="pointsCurrencyRatio"
                    inputMode="decimal"
                    required
                    value={pointsCurrencyRatio}
                    disabled={!canManageLoyalty}
                    onChange={(e) => setPointsCurrencyRatio(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="program-expiry">Expiry days (blank = never)</Label>
                  <Input
                    id="program-expiry"
                    name="expiryDays"
                    inputMode="numeric"
                    placeholder="365"
                    value={expiryDays}
                    disabled={!canManageLoyalty}
                    onChange={(e) => setExpiryDays(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-1">
                <label
                  htmlFor="program-active"
                  className="flex items-center gap-2 text-sm text-slate-800"
                >
                  <input
                    id="program-active"
                    name="isActive"
                    type="checkbox"
                    checked={programActive}
                    disabled={!canManageLoyalty}
                    onChange={(e) => setProgramActive(e.target.checked)}
                  />
                  Program active
                </label>

                <label
                  htmlFor="program-neg-clawback"
                  className="flex items-center gap-2 text-sm text-slate-800"
                >
                  <input
                    id="program-neg-clawback"
                    name="allowNegativeClawback"
                    type="checkbox"
                    checked={allowNegativeClawback}
                    disabled={!canManageLoyalty}
                    onChange={(e) => setAllowNegativeClawback(e.target.checked)}
                  />
                  Allow negative balance on return clawback
                </label>
              </div>

              {canManageLoyalty ? (
                <Button type="submit" disabled={saveProgramMutation.isPending}>
                  {saveProgramMutation.isPending ? "Saving..." : "Save Loyalty Program"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add Loyalty Rule</CardTitle>
            <CardDescription>
              Configure earning rates per paid {currency}, max redemption percentage cap, or
              threshold bonus points.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManageLoyalty ? (
              <form method="post" onSubmit={handleCreateRule} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="rule-type">Rule type</Label>
                    <select
                      id="rule-type"
                      name="ruleType"
                      className={SELECT_FIELD_CLASSNAME}
                      value={ruleType}
                      onChange={(e) => setRuleType(e.target.value as LoyaltyRuleType)}
                    >
                      <option value="EARN_ON_PAID">Earn on Paid (points / {currency})</option>
                      <option value="REDEEM_VALUE">Redeem Cap (% max)</option>
                      <option value="BONUS">Threshold Bonus (flat points)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-min-amount">Min eligible amount ({currency})</Label>
                    <Input
                      id="rule-min-amount"
                      name="minEligibleAmount"
                      inputMode="decimal"
                      required
                      value={minEligibleAmount}
                      onChange={(e) => setMinEligibleAmount(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-points-unit">Points per unit / Bonus points</Label>
                    <Input
                      id="rule-points-unit"
                      name="pointsPerUnit"
                      inputMode="decimal"
                      required
                      value={pointsPerUnit}
                      onChange={(e) => setPointsPerUnit(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-max-redeem">Max redeem %</Label>
                    <Input
                      id="rule-max-redeem"
                      name="maxRedeemPercent"
                      inputMode="decimal"
                      required
                      value={maxRedeemPercent}
                      onChange={(e) => setMaxRedeemPercent(e.target.value)}
                    />
                  </div>
                </div>

                <label
                  htmlFor="rule-active"
                  className="flex items-center gap-2 text-sm text-slate-800"
                >
                  <input
                    id="rule-active"
                    name="ruleActive"
                    type="checkbox"
                    checked={ruleActive}
                    onChange={(e) => setRuleActive(e.target.checked)}
                  />
                  Rule active
                </label>

                <Button type="submit" disabled={createRuleMutation.isPending}>
                  {createRuleMutation.isPending ? "Adding..." : "Add Rule"}
                </Button>
              </form>
            ) : (
              <PermissionDeniedAlert permission="loyalty.manage" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle id="rules-heading">Configured Loyalty Rules</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveTableWrapper headingId="rules-heading">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Rule Type</th>
                  <th className="px-3 py-2">Min Eligible</th>
                  <th className="px-3 py-2">Points / Unit</th>
                  <th className="px-3 py-2">Max Redeem %</th>
                  <th className="px-3 py-2">Status</th>
                  {canManageLoyalty ? <th className="px-3 py-2">Action</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                      No rules configured yet.
                    </td>
                  </tr>
                ) : (
                  rules.map((r) => (
                    <tr key={r.id}>
                      <th scope="row" className="px-3 py-2 font-medium text-slate-900">
                        {r.ruleType}
                      </th>
                      <td className="px-3 py-2">{r.minEligibleAmount}</td>
                      <td className="px-3 py-2">{r.pointsPerUnit}</td>
                      <td className="px-3 py-2">{r.maxRedeemPercent}%</td>
                      <td className="px-3 py-2">{r.isActive ? "Active" : "Inactive"}</td>
                      {canManageLoyalty ? (
                        <td className="px-3 py-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              toggleRuleMutation.mutate({ ruleId: r.id, isActive: !r.isActive })
                            }
                          >
                            {r.isActive ? "Disable" : "Enable"}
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

      <Card>
        <CardHeader>
          <CardTitle id="customer-ledger-heading">
            Customer Point Balance &amp; Adjustments
          </CardTitle>
          <CardDescription>
            Inspect immutable append-only customer loyalty points and submit idempotent manual point
            adjustments.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="loyalty-customer">Select Customer</Label>
              <select
                id="loyalty-customer"
                name="selectedCustomerId"
                className={SELECT_FIELD_CLASSNAME}
                value={effectiveCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
              >
                {namedCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                  </option>
                ))}
              </select>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
              <p className="text-xs uppercase text-slate-500 dark:text-slate-400">
                Current Balance
              </p>
              <p className="tabular-nums text-lg font-semibold text-slate-900 dark:text-slate-100">
                {account?.currentBalance ?? "0.0000"} pts
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
              <p className="text-xs uppercase text-slate-500 dark:text-slate-400">
                Lifetime Earned / Redeemed
              </p>
              <p className="tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100">
                +{account?.lifetimeEarned ?? "0.0000"} / -{account?.lifetimeRedeemed ?? "0.0000"}{" "}
                pts
              </p>
            </div>
          </div>

          {canManageLoyalty && effectiveCustomerId ? (
            <form
              method="post"
              onSubmit={handleAdjustPoints}
              className="grid gap-3 rounded-md border border-slate-200 p-4 sm:grid-cols-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="adjust-delta">Points delta (+ or -)</Label>
                <Input
                  id="adjust-delta"
                  name="pointsDelta"
                  inputMode="decimal"
                  required
                  placeholder="250"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adjust-notes">Adjustment reason</Label>
                <Input
                  id="adjust-notes"
                  name="notes"
                  required
                  placeholder="Goodwill promo credit"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={adjustMutation.isPending}>
                  {adjustMutation.isPending ? "Applying..." : "Adjust Points"}
                </Button>
              </div>
            </form>
          ) : null}

          <ResponsiveTableWrapper headingId="customer-ledger-heading">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Delta</th>
                  <th className="px-3 py-2">Balance After</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2">Notes</th>
                  <th className="px-3 py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {!account || account.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                      No loyalty transactions recorded for this customer yet.
                    </td>
                  </tr>
                ) : (
                  account.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <th scope="row" className="px-3 py-2 font-medium text-slate-900">
                        {tx.txType}
                      </th>
                      <td className="px-3 py-2">{tx.pointsDelta}</td>
                      <td className="px-3 py-2">{tx.balanceAfter}</td>
                      <td className="px-3 py-2">{tx.referenceType}</td>
                      <td className="px-3 py-2">{tx.notes ?? "—"}</td>
                      <td className="px-3 py-2">{new Date(tx.createdAt).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>
    </div>
  );
}
