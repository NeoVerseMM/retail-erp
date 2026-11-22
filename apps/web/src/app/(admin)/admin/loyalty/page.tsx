"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Gift, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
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
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type LoyaltyRuleType = components["schemas"]["LoyaltyRuleDto"]["ruleType"];

export default function AdminLoyaltyPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canReadCustomers = hasPermission("customers.read");
  const canManageLoyalty = hasPermission("loyalty.manage");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  // Program state
  const [programName, setProgramName] = useState("Pilot Shop Loyalty");
  const [programActive, setProgramActive] = useState(true);
  const [pointsCurrencyRatio, setPointsCurrencyRatio] = useState("100");
  const [expiryDays, setExpiryDays] = useState("365");
  const [allowNegativeClawback, setAllowNegativeClawback] = useState(false);

  // Rule creation state
  const [ruleType, setRuleType] = useState<LoyaltyRuleType>("EARN_ON_PAID");
  const [minEligibleAmount, setMinEligibleAmount] = useState("0");
  const [pointsPerUnit, setPointsPerUnit] = useState("0.0100");
  const [maxRedeemPercent, setMaxRedeemPercent] = useState("50.00");
  const [ruleActive, setRuleActive] = useState(true);

  // Customer ledger inspection & manual adjustment state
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

  const customers = customersQuery.data ?? [];
  const effectiveCustomerId = selectedCustomerId || customers[0]?.id || "";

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
      const message = `Saved loyalty program "${saved.name}".`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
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
      const message = `Created ${created.ruleType} rule.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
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
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = `Rule ${updated.ruleType} is now ${updated.isActive ? "Active" : "Inactive"}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update rule.");
    },
  });

  const adjustPointsMutation = useMutation({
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
      const message = `Adjusted loyalty balance by ${tx.pointsDelta} points (new balance: ${tx.balanceAfter}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      setAdjustDelta("");
      setAdjustNotes("");
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account", effectiveCustomerId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Adjustment failed.");
    },
  });

  const expireSweepMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/expire-sweep");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to run expiry sweep."));
      }
      return data;
    },
    onSuccess: (result) => {
      setFeedbackError(null);
      const message = `Expiry sweep completed: ${result.accountsSwept} account(s) swept, ${result.pointsExpired} points expired.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Expiry sweep failed.");
    },
  });

  function handleSaveProgram(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    saveProgramMutation.mutate();
  }

  function handleCreateRule(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    createRuleMutation.mutate();
  }

  function handleAdjustPoints(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    adjustPointsMutation.mutate();
  }

  if (!canReadCustomers) {
    return <PermissionDeniedAlert permission="customers.read" />;
  }

  const rules = programQuery.data?.rules ?? [];
  const account = accountQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.crm}
        title={t.pages.loyalty.title}
        subtitle={t.pages.loyalty.subtitle}
        actions={
          canManageLoyalty ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={expireSweepMutation.isPending}
              onClick={() => expireSweepMutation.mutate()}
              className="gap-1.5"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              <span>{expireSweepMutation.isPending ? "Sweeping..." : "Run Expiry Sweep"}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Loyalty error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
              <span>Program Configuration</span>
            </CardTitle>
            <CardDescription>
              Configure points-to-{currency} redemption value, expiration, and return clawback
              policy.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProgram} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="program-name">Program name</Label>
                <Input
                  id="program-name"
                  name="programName"
                  required
                  value={programName}
                  disabled={!canManageLoyalty}
                  onChange={(event) => setProgramName(event.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="program-ratio">Point currency value ({currency} / pt)</Label>
                  <Input
                    id="program-ratio"
                    value={pointsCurrencyRatio}
                    disabled={!canManageLoyalty}
                    onChange={(event) => setPointsCurrencyRatio(event.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="program-expiry">Expiry days (blank = never)</Label>
                  <Input
                    id="program-expiry"
                    type="number"
                    value={expiryDays}
                    disabled={!canManageLoyalty}
                    onChange={(event) => setExpiryDays(event.target.value)}
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={programActive}
                    disabled={!canManageLoyalty}
                    onChange={(event) => setProgramActive(event.target.checked)}
                  />
                  <span>Program active</span>
                </label>

                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={allowNegativeClawback}
                    disabled={!canManageLoyalty}
                    onChange={(event) => setAllowNegativeClawback(event.target.checked)}
                  />
                  <span>Allow negative balance on return clawback</span>
                </label>
              </div>

              {canManageLoyalty ? (
                <Button type="submit" disabled={saveProgramMutation.isPending}>
                  {saveProgramMutation.isPending ? "Saving..." : "Save Program Settings"}
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Gift className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
              <span>Add Earn / Redeem Rule</span>
            </CardTitle>
            <CardDescription>
              Define accrual rates per settled payment or invoice redemption caps.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManageLoyalty ? (
              <form onSubmit={handleCreateRule} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="rule-type">Rule type</Label>
                    <select
                      id="rule-type"
                      name="ruleType"
                      className={SELECT_FIELD_CLASSNAME}
                      value={ruleType}
                      onChange={(event) => setRuleType(event.target.value as LoyaltyRuleType)}
                    >
                      <option value="EARN_ON_PAID">Earn on Paid (points / {currency})</option>
                      <option value="REDEEM_VALUE">Redeem Cap (% max)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-min-amount">Min eligible amount ({currency})</Label>
                    <Input
                      id="rule-min-amount"
                      value={minEligibleAmount}
                      onChange={(event) => setMinEligibleAmount(event.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-points-unit">Points per unit / Bonus points</Label>
                    <Input
                      id="rule-points-unit"
                      value={pointsPerUnit}
                      onChange={(event) => setPointsPerUnit(event.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="rule-max-redeem">Max redeem %</Label>
                    <Input
                      id="rule-max-redeem"
                      value={maxRedeemPercent}
                      onChange={(event) => setMaxRedeemPercent(event.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={ruleActive}
                    onChange={(event) => setRuleActive(event.target.checked)}
                  />
                  <span>Active rule</span>
                </label>

                <Button type="submit" disabled={createRuleMutation.isPending}>
                  {createRuleMutation.isPending ? "Creating..." : "Create Rule"}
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
          <CardTitle id="loyalty-rules-heading" className="text-base">
            Configured Loyalty Rules
          </CardTitle>
        </CardHeader>
        <CardContent>
          {programQuery.isLoading ? (
            <TableSkeleton rows={3} columns={6} label={t.actions.loading} />
          ) : rules.length === 0 ? (
            <EmptyState title="No loyalty rules configured yet." />
          ) : (
            <ResponsiveTableWrapper headingId="loyalty-rules-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Rule Type</th>
                    <th>Min Eligible</th>
                    <th>Points / Unit</th>
                    <th>Max Redeem %</th>
                    <th>{t.table.status}</th>
                    {canManageLoyalty ? <th>{t.table.actions}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <th
                        scope="row"
                        data-label="Rule Type"
                        className="font-medium text-slate-900 dark:text-slate-100"
                      >
                        {r.ruleType}
                      </th>
                      <td data-label="Min Eligible" className="font-mono tabular-nums">
                        {r.minEligibleAmount}
                      </td>
                      <td data-label="Points / Unit" className="font-mono tabular-nums">
                        {r.pointsPerUnit}
                      </td>
                      <td data-label="Max Redeem %" className="font-mono tabular-nums">
                        {r.maxRedeemPercent}%
                      </td>
                      <td data-label={t.table.status}>
                        <StatusBadge
                          status={r.isActive ? "ACTIVE" : "INACTIVE"}
                          label={r.isActive ? "Active" : "Inactive"}
                        />
                      </td>
                      {canManageLoyalty ? (
                        <td data-label={t.table.actions}>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={toggleRuleMutation.isPending}
                            onClick={() =>
                              toggleRuleMutation.mutate({ ruleId: r.id, isActive: !r.isActive })
                            }
                          >
                            {r.isActive ? "Disable" : "Enable"}
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle id="loyalty-ledger-heading" className="text-base">
            Customer Loyalty Points Ledger &amp; Manual Adjustments
          </CardTitle>
          <CardDescription>
            Inspect immutable point ledger history and issue manual adjustments.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="loyalty-customer">Select Customer</Label>
              <select
                id="loyalty-customer"
                className={SELECT_FIELD_CLASSNAME}
                value={effectiveCustomerId}
                onChange={(event) => setSelectedCustomerId(event.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Current Balance
              </p>
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {account?.currentBalance ?? "0.0000"} pts
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Lifetime Earned / Redeemed
              </p>
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                +{account?.lifetimeEarned ?? "0.0000"} / -{account?.lifetimeRedeemed ?? "0.0000"}{" "}
                pts
              </p>
            </div>
          </div>

          {canManageLoyalty && effectiveCustomerId ? (
            <form
              onSubmit={handleAdjustPoints}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="space-y-1">
                <Label htmlFor="adjust-delta">Points delta (+ or -)</Label>
                <Input
                  id="adjust-delta"
                  value={adjustDelta}
                  onChange={(event) => setAdjustDelta(event.target.value)}
                  placeholder="25.0000"
                  className="font-mono tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="adjust-notes">Adjustment reason</Label>
                <Input
                  id="adjust-notes"
                  value={adjustNotes}
                  onChange={(event) => setAdjustNotes(event.target.value)}
                  placeholder="Customer goodwill bonus"
                  required
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={adjustPointsMutation.isPending}>
                  {adjustPointsMutation.isPending ? "Applying..." : "Apply Points Adjustment"}
                </Button>
              </div>
            </form>
          ) : null}

          {accountQuery.isLoading ? (
            <TableSkeleton rows={4} columns={6} label={t.actions.loading} />
          ) : !account || account.transactions.length === 0 ? (
            <EmptyState title="No loyalty transactions for this customer yet." />
          ) : (
            <ResponsiveTableWrapper headingId="loyalty-ledger-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Delta</th>
                    <th>Balance After</th>
                    <th>Reference</th>
                    <th>{t.table.notes}</th>
                    <th>{t.table.date}</th>
                  </tr>
                </thead>
                <tbody>
                  {account.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <th
                        scope="row"
                        data-label="Type"
                        className="font-medium text-slate-900 dark:text-slate-100"
                      >
                        {tx.txType}
                      </th>
                      <td data-label="Delta" className="font-mono text-xs tabular-nums">
                        {tx.pointsDelta}
                      </td>
                      <td data-label="Balance After" className="font-mono text-xs tabular-nums">
                        {tx.balanceAfter}
                      </td>
                      <td data-label="Reference" className="text-xs">
                        {tx.referenceType}
                      </td>
                      <td data-label={t.table.notes} className="text-xs">
                        {tx.notes ?? "—"}
                      </td>
                      <td
                        data-label={t.table.date}
                        className="text-xs text-slate-600 dark:text-slate-300"
                      >
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
