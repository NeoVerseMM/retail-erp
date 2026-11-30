"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { compareDecimal, generateSafeUuid, multiplyMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Clock, Coins, Gift, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type LoyaltyRuleType = components["schemas"]["LoyaltyRuleDto"]["ruleType"];

export default function AdminLoyaltyPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, formatBilingualName } = useI18n();
  const loy = t.modules.loyalty;
  const { pushToast } = useToast();

  const canReadCustomers = hasPermission("customers.read");
  const canManageLoyalty = hasPermission("loyalty.manage");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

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
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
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
        throw new Error(extractApiErrorMessage(error, loy.loadProgramError));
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
        throw new Error(extractApiErrorMessage(error, loy.loadCustomersError));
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
        throw new Error(extractApiErrorMessage(error, loy.loadLedgerError));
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
        throw new Error(extractApiErrorMessage(error, loy.saveProgramError));
      }
      return data;
    },
    onSuccess: (saved) => {
      setFeedbackError(null);
      const message = formatMessage(loy.savedProgramToast, { name: saved.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : loy.saveProgramError);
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
        throw new Error(extractApiErrorMessage(error, loy.createRuleError));
      }
      return data;
    },
    onSuccess: (created) => {
      setFeedbackError(null);
      const message = formatMessage(loy.createdRuleToast, { ruleType: created.ruleType });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : loy.createRuleError);
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async (input: { readonly ruleId: string; readonly isActive: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/loyalty/rules/{id}", {
        params: { path: { id: input.ruleId } },
        body: { isActive: input.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, loy.updateRuleError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = formatMessage(loy.ruleToggledToast, {
        ruleType: updated.ruleType,
        status: updated.isActive ? t.common.active : t.common.inactive,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : loy.updateRuleError);
    },
  });

  const adjustPointsMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/adjustments", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: generateSafeUuid() },
        },
        body: {
          customerId: effectiveCustomerId,
          pointsDelta: adjustDelta.trim(),
          notes: adjustNotes.trim(),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, loy.adjustPointsError));
      }
      return data;
    },
    onSuccess: (tx) => {
      setFeedbackError(null);
      const message = formatMessage(loy.adjustedBalanceToast, {
        delta: tx.pointsDelta,
        balance: tx.balanceAfter,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      setAdjustDelta("");
      setAdjustNotes("");
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account", effectiveCustomerId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : loy.adjustPointsError);
    },
  });

  const expireSweepMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/expire-sweep");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, loy.expireSweepError));
      }
      return data;
    },
    onSuccess: (result) => {
      setFeedbackError(null);
      const message = formatMessage(loy.expireSweepToast, {
        accounts: result.accountsSwept,
        points: result.pointsExpired,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : loy.expireSweepError);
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
  const inspectedRule = selectedRuleId
    ? (rules.find((r) => r.id === selectedRuleId) ?? null)
    : null;
  const inspectedTx = selectedTxId
    ? (account?.transactions.find((tx) => tx.id === selectedTxId) ?? null)
    : null;

  const sample100PtsValue = (() => {
    try {
      return formatMoneyDisplay(
        multiplyMoney("100", pointsCurrencyRatio.trim() || "0", currencyScale),
        currencyScale,
        currency,
      );
    } catch {
      return null;
    }
  })();

  const balanceRedemptionValue = account
    ? (() => {
        try {
          return formatMoneyDisplay(
            multiplyMoney(account.currentBalance, pointsCurrencyRatio.trim() || "0", currencyScale),
            currencyScale,
            currency,
          );
        } catch {
          return null;
        }
      })()
    : null;

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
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
              <Clock className="size-4" aria-hidden="true" />
              <span>
                {expireSweepMutation.isPending ? loy.sweepingButton : loy.runExpirySweepButton}
              </span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{loy.errorTitle}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{loy.successTitle}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={loy.metricStripAria}
        items={[
          {
            id: "loyalty-status",
            label: loy.metricStatusLabel,
            value: programActive ? t.common.active : loy.pausedStatus,
            detail: programName,
            tone: programActive ? "success" : "warning",
            icon: <Award className="size-4" />,
          },
          {
            id: "loyalty-ratio",
            label: loy.metricRateLabel,
            value: formatMessage(loy.rateValue, {
              ratio: pointsCurrencyRatio || "0",
              currency,
            }),
            detail: sample100PtsValue
              ? formatMessage(loy.sample100Pts, { value: sample100PtsValue })
              : undefined,
            tone: "accent",
            icon: <Coins className="size-4" />,
          },
          {
            id: "loyalty-selected-balance",
            label: loy.metricBalanceLabel,
            value: formatMessage(loy.pointsValue, {
              points: account?.currentBalance ?? "0.0000",
            }),
            detail: balanceRedemptionValue
              ? formatMessage(loy.worthValue, { value: balanceRedemptionValue })
              : loy.selectMemberHint,
            icon: <Sparkles className="size-4" />,
          },
          {
            id: "loyalty-rules-count",
            label: loy.metricRulesLabel,
            value: formatMessage(loy.activeRulesCount, {
              count: rules.filter((r) => r.isActive).length,
            }),
            detail: formatMessage(loy.totalRulesCount, { count: rules.length }),
            icon: <Gift className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Left: Customer Balance, Adjustment & Ledger */}
        <Card variant="worklist" className="xl:col-span-5">
          <CardHeader className="border-b border-[var(--border-subtle)] pb-2.5">
            <CardTitle id="loyalty-ledger-heading" className="text-sm sm:text-base">
              {loy.ledgerCardTitle}
            </CardTitle>
            <CardDescription>{loy.ledgerCardDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-3.5">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="loyalty-customer">{loy.selectCustomerLabel}</Label>
              <Select
                id="loyalty-customer"
                value={effectiveCustomerId}
                onChange={(event) => setSelectedCustomerId(event.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                  </option>
                ))}
              </Select>
            </div>

            <div className="erp-surface-subtle grid grid-cols-2 gap-3 rounded-[var(--radius-md)] p-3">
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {loy.currentBalanceLabel}
                </p>
                <p className="font-mono text-base font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMessage(loy.pointsValue, {
                    points: account?.currentBalance ?? "0.0000",
                  })}
                </p>
                {balanceRedemptionValue ? (
                  <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                    ≈ {balanceRedemptionValue}
                  </p>
                ) : null}
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {loy.lifetimeLabel}
                </p>
                <p className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                  +{account?.lifetimeEarned ?? "0.0000"} / -{account?.lifetimeRedeemed ?? "0.0000"}
                </p>
              </div>
            </div>

            {canManageLoyalty && effectiveCustomerId ? (
              <form
                onSubmit={handleAdjustPoints}
                className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3"
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="adjust-delta">{loy.pointsDeltaLabel}</Label>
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
                    <Label htmlFor="adjust-notes">{loy.adjustmentReasonLabel}</Label>
                    <Input
                      id="adjust-notes"
                      value={adjustNotes}
                      onChange={(event) => setAdjustNotes(event.target.value)}
                      placeholder={loy.adjustmentReasonPlaceholder}
                      required
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  className="w-full"
                  disabled={adjustPointsMutation.isPending}
                >
                  {adjustPointsMutation.isPending ? loy.applyingButton : loy.applyAdjustmentButton}
                </Button>
              </form>
            ) : null}

            {accountQuery.isLoading ? (
              <TableSkeleton rows={4} columns={4} label={t.actions.loading} />
            ) : !account || account.transactions.length === 0 ? (
              <EmptyState title={loy.noTransactions} />
            ) : (
              <ResponsiveTableWrapper headingId="loyalty-ledger-heading" mode="scroll" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{loy.colType}</th>
                      <th className="text-right">{loy.colDelta}</th>
                      <th className="text-right">{t.table.balance}</th>
                      <th>{t.table.notes}</th>
                      <th className="w-8" aria-label={t.actions.viewDetails} />
                    </tr>
                  </thead>
                  <tbody>
                    {account.transactions.map((tx) => {
                      const deltaSign = (() => {
                        try {
                          return compareDecimal(tx.pointsDelta, "0");
                        } catch {
                          return 0;
                        }
                      })();
                      return (
                        <tr
                          key={tx.id}
                          className="erp-row-clickable"
                          data-selected={selectedTxId === tx.id ? "true" : undefined}
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              setSelectedTxId(tx.id);
                            }
                          }}
                        >
                          <td
                            data-label={loy.colType}
                            className="text-xs font-medium whitespace-nowrap"
                          >
                            <div>{tx.txType}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {formatDisplayDate(tx.createdAt, locale)}
                            </div>
                          </td>
                          <td
                            data-label={loy.colDelta}
                            className={`text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              deltaSign > 0
                                ? "text-[var(--status-success-fg)]"
                                : deltaSign < 0
                                  ? "text-[var(--status-danger-fg)]"
                                  : ""
                            }`}
                          >
                            {deltaSign > 0 ? "+" : ""}
                            {tx.pointsDelta}
                          </td>
                          <td
                            data-label={loy.colBalanceAfter}
                            className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {tx.balanceAfter}
                          </td>
                          <td data-label={t.table.notes} className="max-w-[160px] text-xs">
                            <span className="erp-cell-clamp">{tx.notes ?? tx.referenceType}</span>
                          </td>
                          <RowChevronCell
                            label={`${t.actions.viewDetails}: ${tx.txType}`}
                            onOpen={() => setSelectedTxId(tx.id)}
                            dataLabel={t.actions.viewDetails}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>

        {/* Right: Program Settings & Configured Rules */}
        <div className="space-y-4 xl:col-span-7">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card variant="form">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <Award className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>{loy.programCardTitle}</span>
                </CardTitle>
                <CardDescription>
                  {formatMessage(loy.programCardDesc, { currency })}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-3.5">
                <form onSubmit={handleSaveProgram} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="program-name">{loy.programNameLabel}</Label>
                    <Input
                      id="program-name"
                      name="programName"
                      required
                      value={programName}
                      disabled={!canManageLoyalty}
                      onChange={(event) => setProgramName(event.target.value)}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="program-ratio">
                        {formatMessage(loy.pointValueLabel, { currency })}
                      </Label>
                      <Input
                        id="program-ratio"
                        value={pointsCurrencyRatio}
                        disabled={!canManageLoyalty}
                        onChange={(event) => setPointsCurrencyRatio(event.target.value)}
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="program-expiry">{loy.expiryDaysLabel}</Label>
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

                  {sample100PtsValue ? (
                    <p className="erp-surface-subtle rounded-[var(--radius-sm)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                      {formatMessage(loy.conversionPreview, {
                        ratio: pointsCurrencyRatio,
                        currency,
                      })}{" "}
                      <strong className="text-[var(--text-primary)]">{sample100PtsValue}</strong>
                    </p>
                  ) : null}

                  <div className="flex flex-col gap-2 pt-0.5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                      <Checkbox
                        checked={programActive}
                        disabled={!canManageLoyalty}
                        onChange={(event) => setProgramActive(event.target.checked)}
                      />
                      <span>{loy.programActiveLabel}</span>
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                      <Checkbox
                        checked={allowNegativeClawback}
                        disabled={!canManageLoyalty}
                        onChange={(event) => setAllowNegativeClawback(event.target.checked)}
                      />
                      <span>{loy.allowNegativeClawbackLabel}</span>
                    </label>
                  </div>

                  {canManageLoyalty ? (
                    <Button type="submit" size="sm" disabled={saveProgramMutation.isPending}>
                      {saveProgramMutation.isPending
                        ? loy.savingProgramButton
                        : loy.saveProgramButton}
                    </Button>
                  ) : null}
                </form>
              </CardContent>
            </Card>

            <Card variant="form">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <Gift className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>{loy.addRuleCardTitle}</span>
                </CardTitle>
                <CardDescription>{loy.addRuleCardDesc}</CardDescription>
              </CardHeader>
              <CardContent className="pt-3.5">
                {canManageLoyalty ? (
                  <form onSubmit={handleCreateRule} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor="rule-type">{loy.ruleTypeLabel}</Label>
                        <Select
                          id="rule-type"
                          name="ruleType"
                          value={ruleType}
                          onChange={(event) => setRuleType(event.target.value as LoyaltyRuleType)}
                        >
                          <option value="EARN_ON_PAID">
                            {formatMessage(loy.ruleEarnOnPaidOption, { currency })}
                          </option>
                          <option value="REDEEM_VALUE">{loy.ruleRedeemValueOption}</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="rule-min-amount">
                          {formatMessage(loy.minEligibleLabel, { currency })}
                        </Label>
                        <Input
                          id="rule-min-amount"
                          value={minEligibleAmount}
                          onChange={(event) => setMinEligibleAmount(event.target.value)}
                          className="font-mono tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="rule-points-unit">{loy.pointsPerUnitLabel}</Label>
                        <Input
                          id="rule-points-unit"
                          value={pointsPerUnit}
                          onChange={(event) => setPointsPerUnit(event.target.value)}
                          className="font-mono tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="rule-max-redeem">{loy.maxRedeemLabel}</Label>
                        <Input
                          id="rule-max-redeem"
                          value={maxRedeemPercent}
                          onChange={(event) => setMaxRedeemPercent(event.target.value)}
                          className="font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                      <Checkbox
                        checked={ruleActive}
                        onChange={(event) => setRuleActive(event.target.checked)}
                      />
                      <span>{loy.activeRuleLabel}</span>
                    </label>

                    <Button type="submit" size="sm" disabled={createRuleMutation.isPending}>
                      {createRuleMutation.isPending ? loy.creatingRuleButton : loy.createRuleButton}
                    </Button>
                  </form>
                ) : (
                  <PermissionDeniedAlert permission="loyalty.manage" />
                )}
              </CardContent>
            </Card>
          </div>

          <Card variant="worklist">
            <CardHeader className="pb-2">
              <CardTitle id="loyalty-rules-heading" className="text-sm sm:text-base">
                {loy.rulesTableTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {programQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={3} columns={6} label={t.actions.loading} />
                </div>
              ) : rules.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={loy.noRules} />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="loyalty-rules-heading"
                  mode="scroll"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{loy.colRuleType}</th>
                        <th className="text-end">{loy.colMinEligible}</th>
                        <th className="text-end">{loy.colPointsUnit}</th>
                        <th className="text-end">{loy.colMaxRedeem}</th>
                        <th>{t.table.status}</th>
                        <th className="w-8" aria-label={t.actions.viewDetails} />
                      </tr>
                    </thead>
                    <tbody>
                      {rules.map((r) => (
                        <tr
                          key={r.id}
                          className="erp-row-clickable"
                          data-selected={selectedRuleId === r.id ? "true" : undefined}
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              setSelectedRuleId(r.id);
                            }
                          }}
                        >
                          <th
                            scope="row"
                            data-label={loy.colRuleType}
                            className="font-medium text-[var(--text-primary)]"
                          >
                            {r.ruleType}
                          </th>
                          <td
                            data-label={loy.colMinEligible}
                            className="text-end font-mono tabular-nums"
                          >
                            {r.minEligibleAmount}
                          </td>
                          <td
                            data-label={loy.colPointsUnit}
                            className="text-end font-mono tabular-nums"
                          >
                            {r.pointsPerUnit}
                          </td>
                          <td
                            data-label={loy.colMaxRedeem}
                            className="text-end font-mono tabular-nums"
                          >
                            {r.maxRedeemPercent}%
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge
                              status={r.isActive ? "ACTIVE" : "INACTIVE"}
                              label={r.isActive ? t.common.active : t.common.inactive}
                            />
                          </td>
                          <RowChevronCell
                            label={`${t.actions.viewDetails}: ${r.ruleType}`}
                            onOpen={() => setSelectedRuleId(r.id)}
                            dataLabel={t.actions.viewDetails}
                          />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Loyalty Rule Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(inspectedRule)}
        onClose={() => setSelectedRuleId(null)}
        title={inspectedRule ? inspectedRule.ruleType : t.common.recordDetails}
        description={loy.rulesTableTitle}
        testId="loyalty-rule-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedRuleId(null)}
            >
              {t.common.close}
            </Button>
          </div>
        }
      >
        {inspectedRule ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={loy.colRuleType} value={inspectedRule.ruleType} mono />
              <DetailField
                label={t.table.status}
                value={
                  <StatusBadge
                    status={inspectedRule.isActive ? "ACTIVE" : "INACTIVE"}
                    label={inspectedRule.isActive ? t.common.active : t.common.inactive}
                  />
                }
              />
              <DetailField
                label={loy.colMinEligible}
                value={inspectedRule.minEligibleAmount}
                mono
              />
              <DetailField label={loy.colPointsUnit} value={inspectedRule.pointsPerUnit} mono />
              <DetailField
                label={loy.colMaxRedeem}
                value={`${inspectedRule.maxRedeemPercent}%`}
                mono
              />
            </DetailSummaryGrid>
            {canManageLoyalty ? (
              <DetailActionSection title={t.common.availableActions}>
                <Button
                  type="button"
                  size="sm"
                  variant={inspectedRule.isActive ? "outline" : "default"}
                  disabled={toggleRuleMutation.isPending}
                  onClick={() =>
                    toggleRuleMutation.mutate({
                      ruleId: inspectedRule.id,
                      isActive: !inspectedRule.isActive,
                    })
                  }
                >
                  {inspectedRule.isActive ? loy.disableRuleButton : loy.enableRuleButton}
                </Button>
              </DetailActionSection>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Loyalty Transaction Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(inspectedTx)}
        onClose={() => setSelectedTxId(null)}
        title={inspectedTx ? inspectedTx.txType : t.common.recordDetails}
        description={inspectedTx ? formatDisplayDateTime(inspectedTx.createdAt, locale) : undefined}
        testId="loyalty-tx-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedTxId(null)}>
              {t.common.close}
            </Button>
          </div>
        }
      >
        {inspectedTx ? (
          <DetailSummaryGrid>
            <DetailField label={loy.colType} value={inspectedTx.txType} mono />
            <DetailField
              label={t.table.date}
              value={formatDisplayDateTime(inspectedTx.createdAt, locale)}
            />
            <DetailField label={loy.colDelta} value={inspectedTx.pointsDelta} mono />
            <DetailField label={loy.colBalanceAfter} value={inspectedTx.balanceAfter} mono />
            <DetailField label={t.table.reference} value={inspectedTx.referenceType} mono />
            {inspectedTx.notes ? (
              <DetailField label={t.table.notes} value={inspectedTx.notes} fullWidth />
            ) : null}
          </DetailSummaryGrid>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
