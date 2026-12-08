"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { compareDecimal, multiplyMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Clock, Coins, Gift, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterDropdown,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type LoyaltyRuleType = components["schemas"]["LoyaltyRuleDto"]["ruleType"];

export default function AdminLoyaltyPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, formatBilingualName, localizeStatus } = useI18n();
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
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const programSubmitLock = useSubmitLock();
  const ruleSubmitLock = useSubmitLock();
  const adjustSubmitLock = useSubmitLock();

  const programQuery = useQuery({
    queryKey: ["loyalty-program"],
    enabled: canReadCustomers,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/loyalty/program");
      if (error || !data) {
        throw toApiClientError(error, t("loyalty.loadProgramError"), response.status);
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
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
      const { data, error, response } = await apiClient.GET(
        "/api/v1/loyalty/accounts/{customerId}",
        {
          params: { path: { customerId: effectiveCustomerId }, query: { page: 1, limit: 25 } },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("loyalty.loadLedgerError"), response.status);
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
        throw new Error(extractApiErrorMessage(error, t("loyalty.saveProgramError")));
      }
      return data;
    },
    onSuccess: (saved) => {
      setFeedbackError(null);
      const message = t("loyalty.savedProgramToast", { name: saved.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("loyalty.saveProgramError"));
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
        throw new Error(extractApiErrorMessage(error, t("loyalty.createRuleError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFeedbackError(null);
      const message = t("loyalty.createdRuleToast", {
        ruleType: localizeStatus(created.ruleType),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("loyalty.createRuleError"));
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async (input: { readonly ruleId: string; readonly isActive: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/loyalty/rules/{id}", {
        params: { path: { id: input.ruleId } },
        body: { isActive: input.isActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("loyalty.updateRuleError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = t("loyalty.ruleToggledToast", {
        ruleType: localizeStatus(updated.ruleType),
        status: updated.isActive ? t("status.ACTIVE") : t("status.INACTIVE"),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-program"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("loyalty.updateRuleError"));
    },
  });

  const adjustPointsMutation = useMutation({
    mutationFn: async () => {
      const body = {
        customerId: effectiveCustomerId,
        pointsDelta: adjustDelta.trim(),
        notes: adjustNotes.trim(),
      };
      const { data, error } = await apiClient.POST("/api/v1/loyalty/adjustments", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("adjust-points", body) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("loyalty.adjustPointsError")));
      }
      return data;
    },
    onSuccess: (tx) => {
      idempotency.reset("adjust-points");
      setFeedbackError(null);
      const message = t("loyalty.adjustedBalanceToast", {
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
      setFeedbackError(err instanceof Error ? err.message : t("loyalty.adjustPointsError"));
    },
  });

  const expireSweepMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/loyalty/expire-sweep");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("loyalty.expireSweepError")));
      }
      return data;
    },
    onSuccess: (result) => {
      setFeedbackError(null);
      const message = t("loyalty.expireSweepToast", {
        accounts: result.accountsSwept,
        points: result.pointsExpired,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("loyalty.expireSweepError"));
    },
  });

  function handleSaveProgram(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    triggerLockedMutation(programSubmitLock, saveProgramMutation.isPending, (release) => {
      saveProgramMutation.mutate(undefined, { onSettled: release });
    });
  }

  function handleCreateRule(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    triggerLockedMutation(ruleSubmitLock, createRuleMutation.isPending, (release) => {
      createRuleMutation.mutate(undefined, { onSettled: release });
    });
  }

  function handleAdjustPoints(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    triggerLockedMutation(adjustSubmitLock, adjustPointsMutation.isPending, (release) => {
      adjustPointsMutation.mutate(undefined, { onSettled: release });
    });
  }

  if (!canReadCustomers) {
    return (
      <div className="space-y-4">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("pages.loyalty.title")}
          subtitle={t("pages.loyalty.subtitle")}
        />
        <PermissionDeniedAlert permission="customers.read" />
      </div>
    );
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
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.loyalty.title")}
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
                {expireSweepMutation.isPending
                  ? t("loyalty.sweepingButton")
                  : t("loyalty.runExpirySweepButton")}
              </span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("loyalty.errorTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("common.success")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("loyalty.metricStripAria")}
        items={[
          {
            id: "loyalty-status",
            label: t("loyalty.metricStatusLabel"),
            value: programActive ? t("status.ACTIVE") : t("loyalty.pausedStatus"),
            detail: programName,
            tone: programActive ? "success" : "warning",
            icon: <Award className="size-4" />,
          },
          {
            id: "loyalty-ratio",
            label: t("loyalty.metricRateLabel"),
            value: t("loyalty.rateValue", {
              ratio: pointsCurrencyRatio || "0",
              currency,
            }),
            detail: sample100PtsValue
              ? t("loyalty.sample100Pts", { value: sample100PtsValue })
              : undefined,
            icon: <Coins className="size-4" />,
          },
          {
            id: "loyalty-selected-balance",
            label: t("loyalty.metricBalanceLabel"),
            value: t("common.pointsValue", {
              points: account?.currentBalance ?? "0.0000",
            }),
            detail: balanceRedemptionValue
              ? t("loyalty.worthValue", { value: balanceRedemptionValue })
              : t("loyalty.selectMemberHint"),
            tone: "loyalty",
            icon: <Sparkles className="size-4" />,
          },
          {
            id: "loyalty-rules-count",
            label: t("loyalty.metricRulesLabel"),
            value: t("loyalty.activeRulesCount", {
              count: rules.filter((r) => r.isActive).length,
            }),
            detail: t("loyalty.totalRulesCount", { count: rules.length }),
            tone: "loyalty",
            icon: <Gift className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
        {/* Left: Customer Balance, Inline Audited Adjustment & Transaction Ledger */}
        <Card variant="worklist" className="lg:col-span-7">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
            <CardTitle id="loyalty-ledger-heading">{t("loyalty.ledgerCardTitle")}</CardTitle>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="erp-type-body-strong tabular-nums text-[var(--text-primary)]">
                {t("common.pointsValue", {
                  points: account?.currentBalance ?? "0.0000",
                })}
              </span>
              {balanceRedemptionValue ? (
                <span className="erp-type-caption tabular-nums text-[var(--text-muted)]">
                  ≈ {balanceRedemptionValue}
                </span>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Compact Member Selector & Lifetime Summary */}
            <div className="flex flex-col gap-2 border-b border-[var(--border-subtle)] px-3 py-2 sm:flex-row sm:items-end sm:justify-between sm:px-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="loyalty-customer">{t("actions.selectCustomer")}</Label>
                <div>
                  <FilterDropdown
                    id="loyalty-customer"
                    ariaLabel={t("actions.selectCustomer")}
                    testId="loyalty-customer-filter"
                    defaultValue={effectiveCustomerId}
                    value={effectiveCustomerId}
                    className="w-full"
                    options={customers.map((c) => ({
                      value: c.id,
                      label: `${c.code} — ${formatBilingualName(c.name, c.nameSecondary).combined}`,
                    }))}
                    onChange={setSelectedCustomerId}
                  />
                </div>
              </div>
              <div className="erp-surface-subtle flex shrink-0 items-center justify-between gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 sm:flex-col sm:items-end sm:gap-0 sm:py-1">
                <span className="erp-type-caption text-[var(--text-muted)]">
                  {t("loyalty.lifetimeLabel")}
                </span>
                <span className="erp-type-table-cell font-semibold tabular-nums whitespace-nowrap text-[var(--text-primary)]">
                  +{account?.lifetimeEarned ?? "0.0000"} / -{account?.lifetimeRedeemed ?? "0.0000"}
                </span>
              </div>
            </div>

            {/* Inline Audited Adjustment Toolbar */}
            {canManageLoyalty && effectiveCustomerId ? (
              <form
                onSubmit={handleAdjustPoints}
                className="grid gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/45 px-3 py-2 sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] sm:items-end sm:px-3.5 xl:grid-cols-[minmax(0,7.25rem)_minmax(0,1fr)_auto]"
              >
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="adjust-delta">{t("loyalty.pointsDeltaLabel")}</Label>
                  <Input
                    id="adjust-delta"
                    value={adjustDelta}
                    onChange={(event) => setAdjustDelta(event.target.value)}
                    placeholder="25.0000"
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <Label htmlFor="adjust-notes">{t("loyalty.adjustmentReasonLabel")}</Label>
                  <Input
                    id="adjust-notes"
                    value={adjustNotes}
                    onChange={(event) => setAdjustNotes(event.target.value)}
                    placeholder={t("loyalty.adjustmentReasonPlaceholder")}
                    required
                  />
                </div>
                <div className="sm:col-span-2 sm:flex sm:justify-end xl:col-span-1">
                  <Button
                    type="submit"
                    size="sm"
                    className="w-full shrink-0 sm:w-auto"
                    disabled={adjustPointsMutation.isPending}
                  >
                    {adjustPointsMutation.isPending
                      ? t("loyalty.applyingButton")
                      : t("loyalty.applyAdjustmentButton")}
                  </Button>
                </div>
              </form>
            ) : null}

            {/* Flush Transaction Ledger */}
            {accountQuery.isLoading ? (
              <div className="p-3">
                <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
              </div>
            ) : accountQuery.isError ? (
              <div className="p-3">
                <QueryErrorState
                  error={accountQuery.error}
                  title={t("loyalty.loadLedgerError")}
                  fallbackMessage={t("loyalty.loadLedgerError")}
                  isRetrying={accountQuery.isFetching}
                  onRetry={() => accountQuery.refetch()}
                  testId="loyalty-ledger-error"
                />
              </div>
            ) : !account || account.transactions.length === 0 ? (
              <div className="p-3">
                <EmptyState title={t("loyalty.noTransactions")} />
              </div>
            ) : (
              <ResponsiveTableWrapper
                headingId="loyalty-ledger-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.type")}</th>
                      <th className="text-end">{t("table.delta")}</th>
                      <th className="text-end">{t("table.balance")}</th>
                      <th>{t("table.notes")}</th>
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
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
                            data-label={t("table.type")}
                            data-stack-primary
                            className="erp-type-table-cell font-medium whitespace-nowrap"
                          >
                            <div className="mb-0.5">
                              <StatusBadge status={tx.txType} />
                            </div>
                            <div className="erp-type-caption">
                              {formatDisplayDate(tx.createdAt, locale)}
                            </div>
                          </td>
                          <td
                            data-label={t("table.delta")}
                            className={`erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap ${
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
                            data-label={t("table.balanceAfter")}
                            className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                          >
                            {tx.balanceAfter}
                          </td>
                          <td
                            data-label={t("table.notes")}
                            className="erp-type-table-cell max-w-[180px]"
                          >
                            <span className="erp-cell-clamp">
                              {tx.notes ?? localizeStatus(tx.referenceType)}
                            </span>
                          </td>
                          <RowChevronCell
                            label={`${t("actions.viewDetails")}: ${localizeStatus(tx.txType)}`}
                            onOpen={() => setSelectedTxId(tx.id)}
                            dataLabel={t("actions.viewDetails")}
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

        {/* Right: Program Settings & Add Loyalty Rule */}
        <div className="space-y-3 lg:col-span-5">
          <Card variant="form">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <CardTitle className="flex items-center gap-2">
                <Award className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{t("loyalty.programCardTitle")}</span>
              </CardTitle>
              {canManageLoyalty ? (
                <Button
                  type="submit"
                  form="loyalty-program-form"
                  size="sm"
                  disabled={saveProgramMutation.isPending}
                >
                  {saveProgramMutation.isPending
                    ? t("actions.saving")
                    : t("loyalty.saveProgramButton")}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="pt-2.5">
              <form id="loyalty-program-form" onSubmit={handleSaveProgram} className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor="program-name">{t("loyalty.programNameLabel")}</Label>
                  <Input
                    id="program-name"
                    name="programName"
                    required
                    value={programName}
                    disabled={!canManageLoyalty}
                    onChange={(event) => setProgramName(event.target.value)}
                  />
                </div>

                <div className="grid items-end gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="program-ratio">
                      {t("loyalty.pointValueLabel", { currency })}
                    </Label>
                    <Input
                      id="program-ratio"
                      value={pointsCurrencyRatio}
                      disabled={!canManageLoyalty}
                      onChange={(event) => setPointsCurrencyRatio(event.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="program-expiry">{t("loyalty.expiryDaysLabel")}</Label>
                    <Input
                      id="program-expiry"
                      type="number"
                      value={expiryDays}
                      disabled={!canManageLoyalty}
                      onChange={(event) => setExpiryDays(event.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                </div>

                {sample100PtsValue ? (
                  <p className="erp-surface-subtle erp-type-caption rounded-[var(--radius-sm)] px-2.5 py-1 text-[var(--text-secondary)]">
                    {t("loyalty.conversionPreview", {
                      ratio: pointsCurrencyRatio,
                      currency,
                    })}{" "}
                    <strong className="tabular-nums text-[var(--text-primary)]">
                      {sample100PtsValue}
                    </strong>
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
                  <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-primary)]">
                    <Checkbox
                      checked={programActive}
                      disabled={!canManageLoyalty}
                      onChange={(event) => setProgramActive(event.target.checked)}
                    />
                    <span>{t("loyalty.programActiveLabel")}</span>
                  </label>

                  <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-primary)]">
                    <Checkbox
                      checked={allowNegativeClawback}
                      disabled={!canManageLoyalty}
                      onChange={(event) => setAllowNegativeClawback(event.target.checked)}
                    />
                    <span>{t("loyalty.allowNegativeClawbackLabel")}</span>
                  </label>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card variant="form">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <CardTitle className="flex items-center gap-2">
                <Gift className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                <span>{t("loyalty.addRuleCardTitle")}</span>
              </CardTitle>
              {canManageLoyalty ? (
                <Button
                  type="submit"
                  form="loyalty-create-rule-form"
                  variant="outline"
                  size="sm"
                  disabled={createRuleMutation.isPending}
                >
                  {createRuleMutation.isPending
                    ? t("actions.creating")
                    : t("loyalty.createRuleButton")}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="pt-2.5">
              {canManageLoyalty ? (
                <form
                  id="loyalty-create-rule-form"
                  onSubmit={handleCreateRule}
                  className="space-y-2.5"
                >
                  <div className="grid items-end gap-2.5 sm:grid-cols-2">
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor="rule-type">{t("loyalty.ruleTypeLabel")}</Label>
                      <Select
                        id="rule-type"
                        name="ruleType"
                        value={ruleType}
                        onChange={(event) => setRuleType(event.target.value as LoyaltyRuleType)}
                      >
                        <option value="EARN_ON_PAID">
                          {t("loyalty.ruleEarnOnPaidOption", { currency })}
                        </option>
                        <option value="REDEEM_VALUE">{t("loyalty.ruleRedeemValueOption")}</option>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="rule-min-amount">
                        {t("loyalty.minEligibleLabel", { currency })}
                      </Label>
                      <Input
                        id="rule-min-amount"
                        value={minEligibleAmount}
                        onChange={(event) => setMinEligibleAmount(event.target.value)}
                        className="tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="rule-points-unit">{t("loyalty.pointsPerUnitLabel")}</Label>
                      <Input
                        id="rule-points-unit"
                        value={pointsPerUnit}
                        onChange={(event) => setPointsPerUnit(event.target.value)}
                        className="tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="rule-max-redeem">{t("loyalty.maxRedeemLabel")}</Label>
                      <Input
                        id="rule-max-redeem"
                        value={maxRedeemPercent}
                        onChange={(event) => setMaxRedeemPercent(event.target.value)}
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-primary)]">
                    <Checkbox
                      checked={ruleActive}
                      onChange={(event) => setRuleActive(event.target.checked)}
                    />
                    <span>{t("loyalty.activeRuleLabel")}</span>
                  </label>
                </form>
              ) : (
                <PermissionDeniedAlert permission="loyalty.manage" />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Full-Width Configured Loyalty Rules Worklist */}
      <Card variant="worklist">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
          <CardTitle id="loyalty-rules-heading">{t("loyalty.rulesTableTitle")}</CardTitle>
          <span className="erp-type-caption tabular-nums text-[var(--text-muted)]">
            {t("loyalty.activeRulesCount", {
              count: rules.filter((r) => r.isActive).length,
            })}{" "}
            · {t("loyalty.totalRulesCount", { count: rules.length })}
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {programQuery.isLoading ? (
            <div className="p-3">
              <TableSkeleton rows={3} columns={6} label={t("actions.loading")} />
            </div>
          ) : programQuery.isError ? (
            <div className="p-3">
              <QueryErrorState
                error={programQuery.error}
                title={t("loyalty.loadProgramError")}
                fallbackMessage={t("loyalty.loadProgramError")}
                isRetrying={programQuery.isFetching}
                onRetry={() => programQuery.refetch()}
                testId="loyalty-program-error"
              />
            </div>
          ) : rules.length === 0 ? (
            <div className="p-3">
              <EmptyState title={t("loyalty.noRules")} />
            </div>
          ) : (
            <ResponsiveTableWrapper
              headingId="loyalty-rules-heading"
              mode="stack"
              flush
              stickyHeader
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("loyalty.colRuleType")}</th>
                    <th className="text-end">{t("loyalty.colMinEligible")}</th>
                    <th className="text-end">{t("loyalty.colPointsUnit")}</th>
                    <th className="text-end">{t("loyalty.colMaxRedeem")}</th>
                    <th>{t("table.status")}</th>
                    <th className="w-8" aria-label={t("actions.viewDetails")} />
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
                      <td
                        data-label={t("loyalty.colRuleType")}
                        data-stack-primary
                        className="erp-type-body-strong"
                      >
                        <StatusBadge status={r.ruleType} />
                      </td>
                      <td
                        data-label={t("loyalty.colMinEligible")}
                        className="erp-type-table-cell text-end tabular-nums"
                      >
                        {r.minEligibleAmount}
                      </td>
                      <td
                        data-label={t("loyalty.colPointsUnit")}
                        className="erp-type-table-cell text-end tabular-nums"
                      >
                        {r.pointsPerUnit}
                      </td>
                      <td
                        data-label={t("loyalty.colMaxRedeem")}
                        className="erp-type-table-cell text-end tabular-nums"
                      >
                        {r.maxRedeemPercent}%
                      </td>
                      <td data-label={t("table.status")}>
                        <StatusBadge
                          status={r.isActive ? "ACTIVE" : "INACTIVE"}
                          label={r.isActive ? t("status.ACTIVE") : t("status.INACTIVE")}
                        />
                      </td>
                      <RowChevronCell
                        label={`${t("actions.viewDetails")}: ${localizeStatus(r.ruleType)}`}
                        onOpen={() => setSelectedRuleId(r.id)}
                        dataLabel={t("actions.viewDetails")}
                      />
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      {/* Loyalty Rule Detail Modal */}
      <ModalDialog
        open={Boolean(inspectedRule)}
        onClose={() => setSelectedRuleId(null)}
        title={inspectedRule ? localizeStatus(inspectedRule.ruleType) : t("common.recordDetails")}
        description={t("loyalty.rulesTableTitle")}
        testId="loyalty-rule-detail-modal"
        maxWidthClassName="max-w-lg"
      >
        {inspectedRule ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("loyalty.colRuleType")}
                value={<StatusBadge status={inspectedRule.ruleType} />}
              />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={inspectedRule.isActive ? "ACTIVE" : "INACTIVE"} />}
              />
              <DetailField
                label={t("loyalty.colMinEligible")}
                value={inspectedRule.minEligibleAmount}
              />
              <DetailField label={t("loyalty.colPointsUnit")} value={inspectedRule.pointsPerUnit} />
              <DetailField
                label={t("loyalty.colMaxRedeem")}
                value={`${inspectedRule.maxRedeemPercent}%`}
              />
            </DetailSummaryGrid>
            {canManageLoyalty ? (
              <DetailActionSection title={t("table.actions")}>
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
                  {inspectedRule.isActive
                    ? t("loyalty.disableRuleButton")
                    : t("loyalty.enableRuleButton")}
                </Button>
              </DetailActionSection>
            ) : null}
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedRuleId(null)}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Loyalty Transaction Detail Modal */}
      <ModalDialog
        open={Boolean(inspectedTx)}
        onClose={() => setSelectedTxId(null)}
        title={inspectedTx ? localizeStatus(inspectedTx.txType) : t("common.recordDetails")}
        description={inspectedTx ? formatDisplayDateTime(inspectedTx.createdAt, locale) : undefined}
        testId="loyalty-tx-detail-modal"
        maxWidthClassName="max-w-lg"
      >
        {inspectedTx ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("table.type")}
                value={<StatusBadge status={inspectedTx.txType} />}
              />
              <DetailField
                label={t("table.date")}
                value={formatDisplayDateTime(inspectedTx.createdAt, locale)}
              />
              <DetailField label={t("table.delta")} value={inspectedTx.pointsDelta} />
              <DetailField label={t("table.balanceAfter")} value={inspectedTx.balanceAfter} />
              <DetailField
                label={t("table.reference")}
                value={localizeStatus(inspectedTx.referenceType)}
              />
              {inspectedTx.notes ? (
                <DetailField label={t("table.notes")} value={inspectedTx.notes} fullWidth />
              ) : null}
            </DetailSummaryGrid>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedTxId(null)}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
