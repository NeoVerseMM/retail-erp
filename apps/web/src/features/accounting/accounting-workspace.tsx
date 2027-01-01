"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit2, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
  WorklistTabs,
} from "@/components/erp-ui";
import { GlassDatePicker, GlassDateRangePicker } from "@/components/liquid-glass";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type AccountingTab = "trial-balance" | "balance-sheet" | "cash-flow" | "journals" | "accounts";
type GlAccountDto = components["schemas"]["GlAccountDto"];
type GlAccountType = GlAccountDto["accountType"];
type GlCashFlowCategory = GlAccountDto["cashFlowCategory"];
type JournalSourceType = components["schemas"]["JournalEntrySummaryDto"]["sourceType"];
type JournalEntryStatus = components["schemas"]["JournalEntrySummaryDto"]["status"];

const VALID_TABS: readonly AccountingTab[] = [
  "trial-balance",
  "balance-sheet",
  "cash-flow",
  "journals",
  "accounts",
];

const ACCOUNT_TYPES: readonly GlAccountType[] = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
];

const CASH_FLOW_CATEGORIES: readonly GlCashFlowCategory[] = [
  "OPERATING",
  "INVESTING",
  "FINANCING",
  "CASH_EQUIVALENT",
  "NONE",
];

const JOURNAL_SOURCES: readonly JournalSourceType[] = [
  "MANUAL",
  "INVOICE",
  "INVOICE_VOID",
  "SALES_RETURN",
  "CUSTOMER_PAYMENT",
  "CUSTOMER_PAYMENT_REVERSAL",
  "GOODS_RECEIPT",
  "PURCHASE_PAYMENT",
  "SUPPLIER_PAYMENT",
  "PURCHASE_RETURN",
  "EXPENSE",
  "EXPENSE_VOID",
  "STOCK_ADJUSTMENT",
  "CASH_MOVEMENT",
  "CASH_VARIANCE",
  "REVERSAL",
];

function parseTab(raw: string | null): AccountingTab {
  return raw && (VALID_TABS as readonly string[]).includes(raw)
    ? (raw as AccountingTab)
    : "trial-balance";
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIsoDate(days: number): string {
  const dt = new Date(Date.now() - days * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

export function AccountingWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("accounting.read");
  const canWrite = hasPermission("accounting.write");
  const canReadBranches = hasPermission("branches.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const activeTab = parseTab(searchParams.get("tab"));
  const [branchId, setBranchId] = useState("");
  const [fromDate, setFromDate] = useState(() => daysAgoIsoDate(29));
  const [toDate, setToDate] = useState(() => todayIsoDate());
  const [asOfDate, setAsOfDate] = useState(() => todayIsoDate());
  const [includeZero, setIncludeZero] = useState(false);

  // Journal filters
  const [journalSource, setJournalSource] = useState<"" | JournalSourceType>("");
  const [journalStatus, setJournalStatus] = useState<"" | JournalEntryStatus>("");
  const [journalSearch, setJournalSearch] = useState("");
  const debouncedJournalSearch = useDebouncedValue(journalSearch, 250);
  const [journalPage, setJournalPage] = useState(1);

  // COA filters & modal
  const [accountTypeFilter, setAccountTypeFilter] = useState<"" | GlAccountType>("");
  const [accountSearch, setAccountSearch] = useState("");
  const debouncedAccountSearch = useDebouncedValue(accountSearch, 250);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<GlAccountDto | null>(null);
  const [accCode, setAccCode] = useState("");
  const [accName, setAccName] = useState("");
  const [accNameSecondary, setAccNameSecondary] = useState("");
  const [accType, setAccType] = useState<GlAccountType>("EXPENSE");
  const [accCashFlow, setAccCashFlow] = useState<GlCashFlowCategory>("OPERATING");
  const [accDescription, setAccDescription] = useState("");
  const [accIsActive, setAccIsActive] = useState(true);
  const [accountFormError, setAccountFormError] = useState<string | null>(null);

  const currentSearchParams = new URLSearchParams();
  if (activeTab !== "trial-balance") {
    currentSearchParams.set("tab", activeTab);
  }
  const currentReturnTo = buildReturnTo("/admin/accounting", currentSearchParams);

  function setTab(nextTab: AccountingTab): void {
    const params = new URLSearchParams();
    if (nextTab !== "trial-balance") {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `/admin/accounting?${qs}` : "/admin/accounting", { scroll: false });
  }

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canRead && canReadBranches,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadBranches"), response.status);
      }
      return data.data;
    },
  });

  const trialBalanceQuery = useQuery({
    queryKey: ["accounting-trial-balance", branchId, fromDate, asOfDate, includeZero],
    enabled: canRead && activeTab === "trial-balance",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/accounting/reports/trial-balance",
        {
          params: {
            query: {
              ...(branchId ? { branchId } : {}),
              ...(fromDate ? { fromDate } : {}),
              ...(asOfDate ? { asOfDate } : {}),
              includeZero,
            },
          },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("accounting.trialBalance.loadError"), response.status);
      }
      return data;
    },
  });

  const balanceSheetQuery = useQuery({
    queryKey: ["accounting-balance-sheet", branchId, asOfDate],
    enabled: canRead && activeTab === "balance-sheet",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/accounting/reports/balance-sheet",
        {
          params: {
            query: {
              ...(branchId ? { branchId } : {}),
              ...(asOfDate ? { asOfDate } : {}),
            },
          },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("accounting.balanceSheet.loadError"), response.status);
      }
      return data;
    },
  });

  const cashFlowQuery = useQuery({
    queryKey: ["accounting-cash-flow", branchId, fromDate, toDate],
    enabled: canRead && activeTab === "cash-flow",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/accounting/reports/cash-flow",
        {
          params: {
            query: {
              ...(branchId ? { branchId } : {}),
              ...(fromDate ? { fromDate } : {}),
              ...(toDate ? { toDate } : {}),
            },
          },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("accounting.cashFlow.loadError"), response.status);
      }
      return data;
    },
  });

  const journalsQuery = useQuery({
    queryKey: [
      "accounting-journals",
      branchId,
      journalSource,
      journalStatus,
      fromDate,
      toDate,
      debouncedJournalSearch,
      journalPage,
    ],
    enabled: canRead && activeTab === "journals",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/accounting/journal-entries", {
        params: {
          query: {
            page: journalPage,
            limit: 25,
            sortOrder: "desc",
            ...(branchId ? { branchId } : {}),
            ...(journalSource ? { sourceType: journalSource } : {}),
            ...(journalStatus ? { status: journalStatus } : {}),
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
            ...(debouncedJournalSearch.trim() ? { search: debouncedJournalSearch.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("accounting.journals.loadError"), response.status);
      }
      return data;
    },
  });

  const accountsQuery = useQuery({
    queryKey: ["accounting-accounts", branchId, accountTypeFilter, debouncedAccountSearch],
    enabled: canRead && activeTab === "accounts",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/accounting/accounts", {
        params: {
          query: {
            ...(branchId ? { branchId } : {}),
            ...(accountTypeFilter ? { accountType: accountTypeFilter } : {}),
            ...(debouncedAccountSearch.trim() ? { search: debouncedAccountSearch.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("accounting.accounts.loadError"), response.status);
      }
      return data;
    },
  });

  const saveAccountMutation = useMutation({
    mutationFn: async () => {
      if (editingAccount) {
        const { data, error } = await apiClient.PATCH("/api/v1/accounting/accounts/{id}", {
          params: { path: { id: editingAccount.id } },
          body: {
            name: accName.trim(),
            nameSecondary: accNameSecondary.trim() || null,
            cashFlowCategory: accCashFlow,
            description: accDescription.trim() || null,
            ...(!editingAccount.isSystem ? { isActive: accIsActive } : {}),
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, t("accounting.accountForm.saveError")));
        }
        return { mode: "edit" as const, account: data };
      }

      const { data, error } = await apiClient.POST("/api/v1/accounting/accounts", {
        body: {
          code: accCode.trim(),
          name: accName.trim(),
          nameSecondary: accNameSecondary.trim() || null,
          accountType: accType,
          cashFlowCategory: accCashFlow,
          description: accDescription.trim() || null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("accounting.accountForm.saveError")));
      }
      return { mode: "create" as const, account: data };
    },
    onSuccess: ({ mode, account }) => {
      setAccountModalOpen(false);
      setAccountFormError(null);
      pushToast({
        title:
          mode === "create"
            ? t("accounting.accountForm.createdToast", { code: account.code, name: account.name })
            : t("accounting.accountForm.updatedToast", { code: account.code }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["accounting-accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-trial-balance"] });
      void queryClient.invalidateQueries({ queryKey: ["accounting-balance-sheet"] });
    },
    onError: (err) => {
      setAccountFormError(
        err instanceof Error ? err.message : t("accounting.accountForm.saveError"),
      );
    },
  });

  function openCreateAccountModal(): void {
    setEditingAccount(null);
    setAccCode("");
    setAccName("");
    setAccNameSecondary("");
    setAccType("EXPENSE");
    setAccCashFlow("OPERATING");
    setAccDescription("");
    setAccIsActive(true);
    setAccountFormError(null);
    setAccountModalOpen(true);
  }

  function openEditAccountModal(acc: GlAccountDto): void {
    setEditingAccount(acc);
    setAccCode(acc.code);
    setAccName(acc.name);
    setAccNameSecondary(acc.nameSecondary ?? "");
    setAccType(acc.accountType);
    setAccCashFlow(acc.cashFlowCategory);
    setAccDescription(acc.description ?? "");
    setAccIsActive(acc.isActive);
    setAccountFormError(null);
    setAccountModalOpen(true);
  }

  function handleAccountFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setAccountFormError(null);
    saveAccountMutation.mutate();
  }

  function cashFlowCategoryLabel(category: GlCashFlowCategory): string {
    switch (category) {
      case "CASH_EQUIVALENT":
        return t("accounting.cashFlow.category.CASH_EQUIVALENT");
      case "OPERATING":
        return t("accounting.cashFlow.category.OPERATING");
      case "INVESTING":
        return t("accounting.cashFlow.category.INVESTING");
      case "FINANCING":
        return t("accounting.cashFlow.category.FINANCING");
      case "NONE":
        return t("accounting.cashFlow.category.NONE");
    }
  }

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          title={t("pages.accounting.title")}
          subtitle={t("pages.accounting.subtitle")}
        />
        <PermissionDeniedAlert permission="accounting.read" />
      </div>
    );
  }

  const branches = branchesQuery.data ?? [];
  const newJournalHref = appendReturnTo("/admin/accounting/journals/new", currentReturnTo);

  const branchFilterDropdown =
    branches.length > 0 ? (
      <FilterDropdown
        id="accounting-branch-filter"
        ariaLabel={t("table.branch")}
        label={t("table.branch")}
        value={branchId}
        onChange={(next) => {
          setBranchId(next);
          setJournalPage(1);
        }}
        options={[
          { value: "", label: t("filters.allBranches") },
          ...branches.map((b) => ({ value: b.id, label: `${b.code} — ${b.name}` })),
        ]}
      />
    ) : null;

  return (
    <div className="space-y-2.5" data-testid="accounting-workspace">
      <PageHeader
        compact
        title={t("pages.accounting.title")}
        subtitle={t("pages.accounting.subtitle")}
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeTab === "accounts" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={openCreateAccountModal}
                  data-testid="accounting-new-account-button"
                >
                  {t("accounting.accounts.newAccountButton")}
                </Button>
              ) : null}
              <Button asChild size="sm" className="gap-1.5">
                <Link href={newJournalHref} data-testid="accounting-new-journal-button">
                  <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("accounting.journals.createButton")}</span>
                </Link>
              </Button>
            </div>
          ) : null
        }
      />

      <Card variant="worklist">
        <WorklistTabs<AccountingTab>
          scrollable
          ariaLabel={t("pages.accounting.title")}
          activeId={activeTab}
          onChange={setTab}
          tabs={[
            {
              id: "trial-balance",
              label: t("accounting.tabs.trialBalance"),
              testId: "accounting-tab-trial-balance",
            },
            {
              id: "balance-sheet",
              label: t("accounting.tabs.balanceSheet"),
              testId: "accounting-tab-balance-sheet",
            },
            {
              id: "cash-flow",
              label: t("accounting.tabs.cashFlow"),
              testId: "accounting-tab-cash-flow",
            },
            {
              id: "journals",
              label: t("accounting.tabs.journals"),
              testId: "accounting-tab-journals",
            },
            {
              id: "accounts",
              label: t("accounting.tabs.accounts"),
              testId: "accounting-tab-accounts",
            },
          ]}
        />

        {/* 1. Trial Balance */}
        {activeTab === "trial-balance" ? (
          <>
            <FilterToolbar
              embedded
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {branchFilterDropdown}
                  <GlassDatePicker
                    id="tb-from-date"
                    variant="pill"
                    prefixLabel={t("accounting.filters.fromDateLabel")}
                    placeholder={t("accounting.filters.fromDateLabel")}
                    ariaLabel={t("accounting.filters.fromDateLabel")}
                    value={fromDate}
                    onChange={setFromDate}
                    testId="tb-from-date-picker"
                  />
                  <GlassDatePicker
                    id="tb-as-of-date"
                    variant="pill"
                    prefixLabel={t("reports.printAsOfDateLabel")}
                    placeholder={t("reports.printAsOfDateLabel")}
                    ariaLabel={t("reports.printAsOfDateLabel")}
                    value={asOfDate}
                    onChange={setAsOfDate}
                    clearable={false}
                    testId="tb-as-of-date-picker"
                  />
                  <label
                    htmlFor="tb-include-zero"
                    className="erp-type-label inline-flex min-h-[max(var(--control-height-md),var(--target-size))] cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]"
                  >
                    <Checkbox
                      id="tb-include-zero"
                      checked={includeZero}
                      onChange={(e) => setIncludeZero(e.target.checked)}
                    />
                    <span>{t("accounting.trialBalance.includeZeroLabel")}</span>
                  </label>
                </div>
              }
              actions={
                trialBalanceQuery.data ? (
                  <StatusBadge
                    status={trialBalanceQuery.data.isBalanced ? "BALANCED" : "UNBALANCED"}
                    size="sm"
                  />
                ) : null
              }
            />

            {trialBalanceQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />
              </div>
            ) : trialBalanceQuery.isError ? (
              <div className="p-4">
                <QueryErrorState
                  error={trialBalanceQuery.error}
                  title={t("accounting.trialBalance.loadError")}
                  fallbackMessage={t("accounting.trialBalance.loadError")}
                  isRetrying={trialBalanceQuery.isFetching}
                  onRetry={() => trialBalanceQuery.refetch()}
                />
              </div>
            ) : trialBalanceQuery.data ? (
              <>
                <MetricStrip
                  bare
                  className="border-b border-[var(--border-subtle)]"
                  ariaLabel={t("accounting.tabs.trialBalance")}
                  items={[
                    {
                      id: "tb-period-debit",
                      label: t("accounting.trialBalance.colPeriodDebit"),
                      value: formatMoneyDisplay(
                        trialBalanceQuery.data.totalPeriodDebit,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "tb-period-credit",
                      label: t("accounting.trialBalance.colPeriodCredit"),
                      value: formatMoneyDisplay(
                        trialBalanceQuery.data.totalPeriodCredit,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "tb-end-debit",
                      label: t("accounting.trialBalance.colEndingDebit"),
                      value: formatMoneyDisplay(
                        trialBalanceQuery.data.totalEndingDebit,
                        currencyScale,
                        currency,
                      ),
                      tone: trialBalanceQuery.data.isBalanced ? "success" : "danger",
                    },
                    {
                      id: "tb-end-credit",
                      label: t("accounting.trialBalance.colEndingCredit"),
                      value: formatMoneyDisplay(
                        trialBalanceQuery.data.totalEndingCredit,
                        currencyScale,
                        currency,
                      ),
                      tone: trialBalanceQuery.data.isBalanced ? "success" : "danger",
                    },
                  ]}
                />

                <CardContent className="p-0">
                  {trialBalanceQuery.data.rows.length === 0 ? (
                    <div className="p-4">
                      <EmptyState
                        title={t("accounting.ledger.emptyTitle")}
                        description={t("accounting.ledger.emptyDesc")}
                      />
                    </div>
                  ) : (
                    <ResponsiveTableWrapper headingId="tb-table-heading" mode="scroll" flush>
                      <h3 id="tb-table-heading" className="sr-only">
                        {t("accounting.tabs.trialBalance")}
                      </h3>
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th className="min-w-[14rem]">{t("accounting.accounts.colAccount")}</th>
                            <th>{t("table.type")}</th>
                            <th className="text-end">
                              {t("accounting.trialBalance.colPeriodDebit")}
                            </th>
                            <th className="text-end">
                              {t("accounting.trialBalance.colPeriodCredit")}
                            </th>
                            <th className="text-end">
                              {t("accounting.trialBalance.colEndingDebit")}
                            </th>
                            <th className="text-end">
                              {t("accounting.trialBalance.colEndingCredit")}
                            </th>
                            <th className="w-8">
                              <span className="sr-only">{t("actions.viewDetails")}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {trialBalanceQuery.data.rows.map((row) => {
                            const bilingual = formatBilingualName(row.name, row.nameSecondary);
                            const ledgerHref = appendReturnTo(
                              `/admin/accounting/accounts/${row.accountId}`,
                              currentReturnTo,
                            );
                            return (
                              <tr
                                key={row.accountId}
                                className="erp-row-clickable"
                                onClick={(event) => {
                                  if (!isInteractiveRowTarget(event.target)) {
                                    router.push(ledgerHref);
                                  }
                                }}
                              >
                                <td
                                  data-label={t("accounting.accounts.colAccount")}
                                  className="min-w-[14rem]"
                                >
                                  <Link
                                    href={ledgerHref}
                                    className="font-medium text-[var(--accent-interactive)] hover:underline"
                                  >
                                    <span className="font-mono">{row.code}</span> —{" "}
                                    {bilingual.primary}
                                  </Link>
                                  {bilingual.secondary ? (
                                    <div className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                                      {bilingual.secondary}
                                    </div>
                                  ) : null}
                                </td>
                                <td data-label={t("table.type")}>
                                  <StatusBadge
                                    status={row.accountType}
                                    tone="neutral"
                                    icon={false}
                                    size="sm"
                                  />
                                </td>
                                <td
                                  data-label={t("accounting.trialBalance.colPeriodDebit")}
                                  className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                                >
                                  {formatMoneyDisplay(row.periodDebit, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("accounting.trialBalance.colPeriodCredit")}
                                  className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                                >
                                  {formatMoneyDisplay(row.periodCredit, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("accounting.trialBalance.colEndingDebit")}
                                  className="erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap"
                                >
                                  {formatMoneyDisplay(row.endingDebit, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("accounting.trialBalance.colEndingCredit")}
                                  className="erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap"
                                >
                                  {formatMoneyDisplay(row.endingCredit, currencyScale, currency)}
                                </td>
                                <RowChevronCell
                                  label={t("accounting.accounts.viewLedgerAction")}
                                  href={ledgerHref}
                                  dataLabel={t("actions.viewDetails")}
                                />
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-[var(--border-strong)] font-semibold">
                            <td colSpan={2}>{t("accounting.trialBalance.totalsRowLabel")}</td>
                            <td className="text-end tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(
                                trialBalanceQuery.data.totalPeriodDebit,
                                currencyScale,
                                currency,
                              )}
                            </td>
                            <td className="text-end tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(
                                trialBalanceQuery.data.totalPeriodCredit,
                                currencyScale,
                                currency,
                              )}
                            </td>
                            <td className="text-end tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(
                                trialBalanceQuery.data.totalEndingDebit,
                                currencyScale,
                                currency,
                              )}
                            </td>
                            <td className="text-end tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(
                                trialBalanceQuery.data.totalEndingCredit,
                                currencyScale,
                                currency,
                              )}
                            </td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </ResponsiveTableWrapper>
                  )}
                </CardContent>
              </>
            ) : null}
          </>
        ) : null}

        {/* 2. Balance Sheet */}
        {activeTab === "balance-sheet" ? (
          <>
            <FilterToolbar
              embedded
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {branchFilterDropdown}
                  <GlassDatePicker
                    id="bs-as-of-date"
                    variant="pill"
                    prefixLabel={t("reports.printAsOfDateLabel")}
                    placeholder={t("reports.printAsOfDateLabel")}
                    ariaLabel={t("reports.printAsOfDateLabel")}
                    value={asOfDate}
                    onChange={setAsOfDate}
                    clearable={false}
                    testId="bs-as-of-date-picker"
                  />
                </div>
              }
              actions={
                balanceSheetQuery.data ? (
                  <StatusBadge
                    status={balanceSheetQuery.data.isBalanced ? "BALANCED" : "UNBALANCED"}
                    size="sm"
                  />
                ) : null
              }
            />

            {balanceSheetQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />
              </div>
            ) : balanceSheetQuery.isError ? (
              <div className="p-4">
                <QueryErrorState
                  error={balanceSheetQuery.error}
                  title={t("accounting.balanceSheet.loadError")}
                  fallbackMessage={t("accounting.balanceSheet.loadError")}
                  isRetrying={balanceSheetQuery.isFetching}
                  onRetry={() => balanceSheetQuery.refetch()}
                />
              </div>
            ) : balanceSheetQuery.data ? (
              <>
                {!balanceSheetQuery.data.isBalanced ? (
                  <div className="border-b border-[var(--border-subtle)] px-4 py-2.5">
                    <Alert variant="destructive" role="alert">
                      <AlertDescription>
                        {t("accounting.balanceSheet.equationUnbalanced")}
                      </AlertDescription>
                    </Alert>
                  </div>
                ) : null}

                <MetricStrip
                  bare
                  className="border-b border-[var(--border-subtle)]"
                  ariaLabel={t("accounting.tabs.balanceSheet")}
                  items={[
                    {
                      id: "bs-assets",
                      label: t("accounting.balanceSheet.totalAssets"),
                      value: formatMoneyDisplay(
                        balanceSheetQuery.data.totalAssets,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "bs-liabilities",
                      label: t("accounting.balanceSheet.totalLiabilities"),
                      value: formatMoneyDisplay(
                        balanceSheetQuery.data.totalLiabilities,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "bs-equity",
                      label: t("accounting.balanceSheet.totalEquity"),
                      value: formatMoneyDisplay(
                        balanceSheetQuery.data.totalEquity,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "bs-liab-equity",
                      label: t("accounting.balanceSheet.totalLiabilitiesAndEquity"),
                      value: formatMoneyDisplay(
                        balanceSheetQuery.data.totalLiabilitiesAndEquity,
                        currencyScale,
                        currency,
                      ),
                      tone: balanceSheetQuery.data.isBalanced ? "success" : "danger",
                    },
                  ]}
                />

                <CardContent className="p-0">
                  <div className="grid divide-y divide-[var(--border-subtle)] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                    {/* Assets */}
                    <section className="flex min-w-0 flex-col">
                      <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-4 py-2">
                        <h3 className="erp-type-table-header text-[var(--text-secondary)]">
                          {t("accounting.balanceSheet.assetsTitle")}
                        </h3>
                      </div>
                      <div className="flex-1 divide-y divide-[var(--border-subtle)] px-4">
                        {balanceSheetQuery.data.assets.length === 0 ? (
                          <p className="erp-type-helper-text py-3 text-[var(--text-muted)]">
                            {t("accounting.balanceSheet.noAccountsSection")}
                          </p>
                        ) : (
                          balanceSheetQuery.data.assets.map((line) => {
                            const bilingual = formatBilingualName(line.name, line.nameSecondary);
                            return (
                              <div
                                key={line.accountId}
                                className="flex min-w-0 items-baseline justify-between gap-3 py-2"
                              >
                                <Link
                                  href={appendReturnTo(
                                    `/admin/accounting/accounts/${line.accountId}`,
                                    currentReturnTo,
                                  )}
                                  className="erp-type-table-cell min-w-0 text-[var(--accent-interactive)] hover:underline"
                                >
                                  <span className="font-mono">{line.code}</span> —{" "}
                                  {bilingual.primary}
                                </Link>
                                <span className="erp-type-table-cell shrink-0 font-semibold tabular-nums whitespace-nowrap">
                                  {formatMoneyDisplay(line.balance, currencyScale, currency)}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/35 px-4 py-2 font-semibold">
                        <span className="erp-type-body-strong">
                          {t("accounting.balanceSheet.totalAssets")}
                        </span>
                        <span className="erp-type-body-strong tabular-nums whitespace-nowrap">
                          {formatMoneyDisplay(
                            balanceSheetQuery.data.totalAssets,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                    </section>

                    {/* Liabilities & Equity */}
                    <div className="flex min-w-0 flex-col divide-y divide-[var(--border-subtle)]">
                      <section className="min-w-0">
                        <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-4 py-2">
                          <h3 className="erp-type-table-header text-[var(--text-secondary)]">
                            {t("accounting.balanceSheet.liabilitiesTitle")}
                          </h3>
                        </div>
                        <div className="divide-y divide-[var(--border-subtle)] px-4">
                          {balanceSheetQuery.data.liabilities.length === 0 ? (
                            <p className="erp-type-helper-text py-3 text-[var(--text-muted)]">
                              {t("accounting.balanceSheet.noAccountsSection")}
                            </p>
                          ) : (
                            balanceSheetQuery.data.liabilities.map((line) => {
                              const bilingual = formatBilingualName(line.name, line.nameSecondary);
                              return (
                                <div
                                  key={line.accountId}
                                  className="flex min-w-0 items-baseline justify-between gap-3 py-2"
                                >
                                  <Link
                                    href={appendReturnTo(
                                      `/admin/accounting/accounts/${line.accountId}`,
                                      currentReturnTo,
                                    )}
                                    className="erp-type-table-cell min-w-0 text-[var(--accent-interactive)] hover:underline"
                                  >
                                    <span className="font-mono">{line.code}</span> —{" "}
                                    {bilingual.primary}
                                  </Link>
                                  <span className="erp-type-table-cell shrink-0 font-semibold tabular-nums whitespace-nowrap">
                                    {formatMoneyDisplay(line.balance, currencyScale, currency)}
                                  </span>
                                </div>
                              );
                            })
                          )}
                        </div>
                        <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/35 px-4 py-2 font-semibold">
                          <span className="erp-type-body-strong">
                            {t("accounting.balanceSheet.totalLiabilities")}
                          </span>
                          <span className="erp-type-body-strong tabular-nums whitespace-nowrap">
                            {formatMoneyDisplay(
                              balanceSheetQuery.data.totalLiabilities,
                              currencyScale,
                              currency,
                            )}
                          </span>
                        </div>
                      </section>

                      <section className="flex min-w-0 flex-1 flex-col">
                        <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-4 py-2">
                          <h3 className="erp-type-table-header text-[var(--text-secondary)]">
                            {t("accounting.balanceSheet.equityTitle")}
                          </h3>
                        </div>
                        <div className="flex-1 divide-y divide-[var(--border-subtle)] px-4">
                          {balanceSheetQuery.data.equity.map((line) => {
                            const bilingual = formatBilingualName(line.name, line.nameSecondary);
                            return (
                              <div
                                key={line.accountId}
                                className="flex min-w-0 items-baseline justify-between gap-3 py-2"
                              >
                                <Link
                                  href={appendReturnTo(
                                    `/admin/accounting/accounts/${line.accountId}`,
                                    currentReturnTo,
                                  )}
                                  className="erp-type-table-cell min-w-0 text-[var(--accent-interactive)] hover:underline"
                                >
                                  <span className="font-mono">{line.code}</span> —{" "}
                                  {bilingual.primary}
                                </Link>
                                <span className="erp-type-table-cell shrink-0 font-semibold tabular-nums whitespace-nowrap">
                                  {formatMoneyDisplay(line.balance, currencyScale, currency)}
                                </span>
                              </div>
                            );
                          })}
                          <div className="flex min-w-0 items-baseline justify-between gap-3 py-2">
                            <span className="erp-type-table-cell min-w-0 italic text-[var(--text-secondary)]">
                              {t("accounting.balanceSheet.currentNetIncomeLabel")}
                            </span>
                            <span className="erp-type-table-cell shrink-0 font-semibold tabular-nums whitespace-nowrap">
                              {formatMoneyDisplay(
                                balanceSheetQuery.data.currentPeriodNetIncome,
                                currencyScale,
                                currency,
                              )}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/35 px-4 py-2 font-semibold">
                          <span className="erp-type-body-strong">
                            {t("accounting.balanceSheet.totalEquity")}
                          </span>
                          <span className="erp-type-body-strong tabular-nums whitespace-nowrap">
                            {formatMoneyDisplay(
                              balanceSheetQuery.data.totalEquity,
                              currencyScale,
                              currency,
                            )}
                          </span>
                        </div>
                      </section>
                    </div>
                  </div>
                </CardContent>
              </>
            ) : null}
          </>
        ) : null}

        {/* 3. Cash Flow Statement */}
        {activeTab === "cash-flow" ? (
          <>
            <FilterToolbar
              embedded
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {branchFilterDropdown}
                  <GlassDateRangePicker
                    id="cf-date-range"
                    ariaLabel={t("dashboard.dateRangeAriaLabel")}
                    fromDate={fromDate}
                    toDate={toDate}
                    onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                      setFromDate(nextFrom);
                      setToDate(nextTo);
                    }}
                    testId="cf-date-range-picker"
                  />
                </div>
              }
              actions={
                cashFlowQuery.data ? (
                  <StatusBadge
                    status={cashFlowQuery.data.isReconciled ? "RECONCILED" : "UNBALANCED"}
                    size="sm"
                  />
                ) : null
              }
            />

            {cashFlowQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />
              </div>
            ) : cashFlowQuery.isError ? (
              <div className="p-4">
                <QueryErrorState
                  error={cashFlowQuery.error}
                  title={t("accounting.cashFlow.loadError")}
                  fallbackMessage={t("accounting.cashFlow.loadError")}
                  isRetrying={cashFlowQuery.isFetching}
                  onRetry={() => cashFlowQuery.refetch()}
                />
              </div>
            ) : cashFlowQuery.data ? (
              <>
                <MetricStrip
                  bare
                  className="border-b border-[var(--border-subtle)]"
                  ariaLabel={t("accounting.tabs.cashFlow")}
                  items={[
                    {
                      id: "cf-opening",
                      label: t("status.OPENING_BALANCE"),
                      value: formatMoneyDisplay(
                        cashFlowQuery.data.openingCashBalance,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "cf-operating",
                      label: t("accounting.cashFlow.netOperating"),
                      value: formatMoneyDisplay(
                        cashFlowQuery.data.netOperatingCashFlow,
                        currencyScale,
                        currency,
                      ),
                    },
                    {
                      id: "cf-change",
                      label: t("accounting.cashFlow.netChange"),
                      value: formatMoneyDisplay(
                        cashFlowQuery.data.netCashChange,
                        currencyScale,
                        currency,
                      ),
                      tone:
                        compareDecimal(cashFlowQuery.data.netCashChange, "0") < 0
                          ? "danger"
                          : "neutral",
                    },
                    {
                      id: "cf-closing",
                      label: t("accounting.cashFlow.closingCash"),
                      value: formatMoneyDisplay(
                        cashFlowQuery.data.closingCashBalance,
                        currencyScale,
                        currency,
                      ),
                      tone: cashFlowQuery.data.isReconciled ? "success" : "danger",
                    },
                  ]}
                />

                <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
                  {(
                    [
                      {
                        key: "operating",
                        title: t("accounting.cashFlow.operatingTitle"),
                        totalLabel: t("accounting.cashFlow.netOperating"),
                        total: cashFlowQuery.data.netOperatingCashFlow,
                        items: cashFlowQuery.data.operatingActivities,
                      },
                      {
                        key: "investing",
                        title: t("accounting.cashFlow.investingTitle"),
                        totalLabel: t("accounting.cashFlow.netInvesting"),
                        total: cashFlowQuery.data.netInvestingCashFlow,
                        items: cashFlowQuery.data.investingActivities,
                      },
                      {
                        key: "financing",
                        title: t("accounting.cashFlow.financingTitle"),
                        totalLabel: t("accounting.cashFlow.netFinancing"),
                        total: cashFlowQuery.data.netFinancingCashFlow,
                        items: cashFlowQuery.data.financingActivities,
                      },
                    ] as const
                  ).map((section) => (
                    <section key={section.key} className="min-w-0">
                      <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-4 py-2">
                        <h3 className="erp-type-table-header text-[var(--text-secondary)]">
                          {section.title}
                        </h3>
                      </div>
                      <div className="divide-y divide-[var(--border-subtle)] px-4">
                        {section.items.length === 0 ? (
                          <p className="erp-type-helper-text py-2.5 text-[var(--text-muted)]">
                            {t("accounting.cashFlow.noActivity")}
                          </p>
                        ) : (
                          section.items.map((item) => {
                            const bilingual = formatBilingualName(
                              item.accountName,
                              item.accountNameSecondary,
                            );
                            return (
                              <div
                                key={item.accountId}
                                className="flex min-w-0 items-baseline justify-between gap-3 py-2"
                              >
                                <Link
                                  href={appendReturnTo(
                                    `/admin/accounting/accounts/${item.accountId}`,
                                    currentReturnTo,
                                  )}
                                  className="erp-type-table-cell min-w-0 text-[var(--accent-interactive)] hover:underline"
                                >
                                  <span className="font-mono">{item.accountCode}</span> —{" "}
                                  {bilingual.primary}
                                </Link>
                                <span className="erp-type-table-cell shrink-0 font-semibold tabular-nums whitespace-nowrap">
                                  {formatMoneyDisplay(item.netCashFlow, currencyScale, currency)}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/35 px-4 py-2 font-semibold">
                        <span className="erp-type-body-strong">{section.totalLabel}</span>
                        <span className="erp-type-body-strong tabular-nums whitespace-nowrap">
                          {formatMoneyDisplay(section.total, currencyScale, currency)}
                        </span>
                      </div>
                    </section>
                  ))}
                </CardContent>
              </>
            ) : null}
          </>
        ) : null}

        {/* 4. Journal Entries */}
        {activeTab === "journals" ? (
          <>
            <FilterToolbar
              embedded
              searchValue={journalSearch}
              onSearchChange={(val) => {
                setJournalSearch(val);
                setJournalPage(1);
              }}
              searchInputId="accounting-journals-search"
              searchLabel={t("accounting.journals.searchLabel")}
              searchPlaceholder={t("accounting.journals.searchPlaceholder")}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {branchFilterDropdown}
                  <GlassDateRangePicker
                    id="journals-date-range"
                    ariaLabel={t("dashboard.dateRangeAriaLabel")}
                    fromDate={fromDate}
                    toDate={toDate}
                    onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                      setFromDate(nextFrom);
                      setToDate(nextTo);
                      setJournalPage(1);
                    }}
                    testId="journals-date-range-picker"
                  />
                  <FilterDropdown
                    id="accounting-source-filter"
                    ariaLabel={t("invoices.sourceLabel")}
                    label={t("invoices.sourceLabel")}
                    value={journalSource}
                    onChange={(val) => {
                      setJournalSource(val as "" | JournalSourceType);
                      setJournalPage(1);
                    }}
                    options={[
                      { value: "", label: t("accounting.journals.allSourcesOption") },
                      ...JOURNAL_SOURCES.map((src) => ({
                        value: src,
                        label: localizeStatus(src),
                      })),
                    ]}
                  />
                  <FilterDropdown
                    id="accounting-status-filter"
                    ariaLabel={t("table.status")}
                    label={t("table.status")}
                    value={journalStatus}
                    onChange={(val) => {
                      setJournalStatus(val as "" | JournalEntryStatus);
                      setJournalPage(1);
                    }}
                    options={[
                      { value: "", label: t("filters.allStatuses") },
                      { value: "POSTED", label: localizeStatus("POSTED") },
                      { value: "REVERSED", label: localizeStatus("REVERSED") },
                    ]}
                  />
                </div>
              }
            />

            <CardContent className="p-0">
              {journalsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />
                </div>
              ) : journalsQuery.isError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={journalsQuery.error}
                    title={t("accounting.journals.loadError")}
                    fallbackMessage={t("accounting.journals.loadError")}
                    isRetrying={journalsQuery.isFetching}
                    onRetry={() => journalsQuery.refetch()}
                  />
                </div>
              ) : (journalsQuery.data?.data ?? []).length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    actionLabel={canWrite ? t("accounting.journals.createButton") : undefined}
                    onAction={canWrite ? () => router.push(newJournalHref) : undefined}
                  />
                </div>
              ) : (
                <>
                  <ResponsiveTableWrapper headingId="journals-list-heading" mode="scroll" flush>
                    <h3 id="journals-list-heading" className="sr-only">
                      {t("accounting.tabs.journals")}
                    </h3>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("accounting.journals.colEntryNumber")}</th>
                          <th>{t("table.date")}</th>
                          <th>{t("table.branch")}</th>
                          <th>{t("invoices.sourceLabel")}</th>
                          <th>{t("accounting.journals.colMemo")}</th>
                          <th>{t("table.status")}</th>
                          <th className="text-end">{t("table.amount")}</th>
                          <th className="w-8">
                            <span className="sr-only">{t("actions.viewDetails")}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(journalsQuery.data?.data ?? []).map((entry) => {
                          const entryHref = appendReturnTo(
                            `/admin/accounting/journals/${entry.id}`,
                            currentReturnTo,
                          );
                          return (
                            <tr
                              key={entry.id}
                              className="erp-row-clickable"
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  router.push(entryHref);
                                }
                              }}
                            >
                              <td
                                data-label={t("accounting.journals.colEntryNumber")}
                                className="erp-type-table-cell font-mono font-medium whitespace-nowrap"
                              >
                                <Link
                                  href={entryHref}
                                  className="text-[var(--accent-interactive)] hover:underline"
                                >
                                  {entry.entryNumber}
                                </Link>
                              </td>
                              <td
                                data-label={t("table.date")}
                                className="erp-type-table-cell whitespace-nowrap"
                              >
                                {formatDisplayDateTime(entry.entryDate, locale)}
                              </td>
                              <td
                                data-label={t("table.branch")}
                                className="erp-type-table-cell font-mono whitespace-nowrap"
                              >
                                {entry.branchCode ?? "—"}
                              </td>
                              <td
                                data-label={t("invoices.sourceLabel")}
                                className="erp-type-table-cell text-[var(--text-secondary)] whitespace-nowrap"
                              >
                                {localizeStatus(entry.sourceType)}
                              </td>
                              <td data-label={t("accounting.journals.colMemo")}>
                                <div
                                  title={
                                    entry.referenceNo
                                      ? `[${entry.referenceNo}] ${entry.memo}`
                                      : entry.memo
                                  }
                                  className="max-w-[14rem] truncate xl:max-w-[18rem]"
                                >
                                  {entry.referenceNo ? (
                                    <span className="font-mono text-[var(--text-secondary)]">
                                      [{entry.referenceNo}]{" "}
                                    </span>
                                  ) : null}
                                  {entry.memo}
                                </div>
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge status={entry.status} size="sm" />
                              </td>
                              <td
                                data-label={t("table.amount")}
                                className="erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap"
                              >
                                {formatMoneyDisplay(entry.totalDebit, currencyScale, currency)}
                              </td>
                              <RowChevronCell
                                label={t("detailNav.openRecord", { name: entry.entryNumber })}
                                href={entryHref}
                                dataLabel={t("actions.viewDetails")}
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {journalsQuery.data && journalsQuery.data.meta.totalPages > 1 ? (
                    <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5">
                      <span className="erp-type-caption text-[var(--text-muted)]">
                        {journalsQuery.data.meta.page} / {journalsQuery.data.meta.totalPages}
                      </span>
                      <div className="flex gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!journalsQuery.data.meta.hasPreviousPage}
                          onClick={() => setJournalPage((p) => Math.max(1, p - 1))}
                        >
                          {t("pagination.previous")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!journalsQuery.data.meta.hasNextPage}
                          onClick={() => setJournalPage((p) => p + 1)}
                        >
                          {t("pagination.next")}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </>
        ) : null}

        {/* 5. Chart of Accounts */}
        {activeTab === "accounts" ? (
          <>
            <FilterToolbar
              embedded
              searchValue={accountSearch}
              onSearchChange={setAccountSearch}
              searchInputId="accounting-accounts-search"
              searchLabel={t("accounting.accounts.searchLabel")}
              searchPlaceholder={t("accounting.accounts.searchPlaceholder")}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {branchFilterDropdown}
                  <FilterDropdown
                    id="accounting-account-type-filter"
                    ariaLabel={t("accounting.accountForm.typeLabel")}
                    label={t("accounting.accountForm.typeLabel")}
                    value={accountTypeFilter}
                    onChange={(val) => setAccountTypeFilter(val as "" | GlAccountType)}
                    options={[
                      { value: "", label: t("accounting.accounts.allTypesOption") },
                      ...ACCOUNT_TYPES.map((type) => ({
                        value: type,
                        label: localizeStatus(type),
                      })),
                    ]}
                  />
                </div>
              }
            />

            <CardContent className="p-0">
              {accountsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={8} columns={6} label={t("actions.loading")} />
                </div>
              ) : accountsQuery.isError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={accountsQuery.error}
                    title={t("accounting.accounts.loadError")}
                    fallbackMessage={t("accounting.accounts.loadError")}
                    isRetrying={accountsQuery.isFetching}
                    onRetry={() => accountsQuery.refetch()}
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper headingId="coa-list-heading" mode="scroll" flush>
                  <h3 id="coa-list-heading" className="sr-only">
                    {t("accounting.tabs.accounts")}
                  </h3>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.code")}</th>
                        <th>{t("accounting.accounts.colAccount")}</th>
                        <th>{t("table.type")}</th>
                        <th>{t("accounting.accounts.colCashFlow")}</th>
                        <th>{t("table.status")}</th>
                        <th className="text-end">{t("table.currentBalance")}</th>
                        <th className="text-end">{t("table.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(accountsQuery.data?.data ?? []).map((acc) => {
                        const bilingual = formatBilingualName(acc.name, acc.nameSecondary);
                        const ledgerHref = appendReturnTo(
                          `/admin/accounting/accounts/${acc.id}`,
                          currentReturnTo,
                        );
                        return (
                          <tr key={acc.id}>
                            <td
                              data-label={t("table.code")}
                              className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                            >
                              <Link
                                href={ledgerHref}
                                className="text-[var(--accent-interactive)] hover:underline"
                              >
                                {acc.code}
                              </Link>
                            </td>
                            <td data-label={t("accounting.accounts.colAccount")}>
                              <div className="space-y-0.5">
                                <div className="erp-type-table-cell font-medium">
                                  {bilingual.primary}
                                </div>
                                {bilingual.secondary ? (
                                  <div className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                                    {bilingual.secondary}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={t("table.type")}>
                              <StatusBadge
                                status={acc.accountType}
                                tone="neutral"
                                icon={false}
                                size="sm"
                              />
                            </td>
                            <td
                              data-label={t("accounting.accounts.colCashFlow")}
                              className="erp-type-table-cell text-[var(--text-secondary)] whitespace-nowrap"
                            >
                              {cashFlowCategoryLabel(acc.cashFlowCategory)}
                            </td>
                            <td data-label={t("table.status")}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge
                                  status={acc.isActive ? "ACTIVE" : "INACTIVE"}
                                  size="sm"
                                />
                                <span className="erp-type-caption text-[var(--text-muted)]">
                                  {acc.isSystem
                                    ? t("accounting.accounts.systemBadge")
                                    : t("accounting.accounts.customBadge")}
                                </span>
                              </div>
                            </td>
                            <td
                              data-label={t("table.currentBalance")}
                              className="erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap"
                            >
                              {formatMoneyDisplay(acc.currentBalance, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("table.action")}
                              className="text-end whitespace-nowrap"
                            >
                              <div className="flex items-center justify-end gap-1">
                                <Button asChild size="xs" variant="ghost">
                                  <Link href={ledgerHref}>
                                    {t("accounting.accounts.viewLedgerAction")}
                                  </Link>
                                </Button>
                                {canWrite ? (
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    aria-label={t("accounting.accounts.editButton")}
                                    onClick={() => openEditAccountModal(acc)}
                                  >
                                    <Edit2 className="size-3.5" aria-hidden="true" />
                                  </Button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </>
        ) : null}
      </Card>

      {/* Create / Edit GL Account Modal */}
      <ModalDialog
        open={accountModalOpen}
        onClose={() => {
          if (!saveAccountMutation.isPending) {
            setAccountModalOpen(false);
          }
        }}
        title={
          editingAccount
            ? t("accounting.accountForm.editTitle")
            : t("accounting.accountForm.createTitle")
        }
        testId="gl-account-modal"
      >
        <form onSubmit={handleAccountFormSubmit} className="space-y-3">
          {accountFormError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
              <AlertDescription>{accountFormError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="gl-acc-code">{t("accounting.accountForm.codeLabel")}</Label>
              <Input
                id="gl-acc-code"
                value={accCode}
                disabled={Boolean(editingAccount)}
                placeholder={t("accounting.accountForm.codePlaceholder")}
                onChange={(e) => setAccCode(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="gl-acc-type">{t("accounting.accountForm.typeLabel")}</Label>
              <Select
                id="gl-acc-type"
                value={accType}
                disabled={Boolean(editingAccount)}
                onChange={(e) => setAccType(e.target.value as GlAccountType)}
              >
                {ACCOUNT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {localizeStatus(type)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="gl-acc-name">{t("accounting.accountForm.nameLabel")}</Label>
            <Input
              id="gl-acc-name"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="gl-acc-name-my">{t("accounting.accountForm.nameSecondaryLabel")}</Label>
            <Input
              id="gl-acc-name-my"
              value={accNameSecondary}
              onChange={(e) => setAccNameSecondary(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="gl-acc-cf">{t("accounting.accounts.colCashFlow")}</Label>
            <Select
              id="gl-acc-cf"
              value={accCashFlow}
              onChange={(e) => setAccCashFlow(e.target.value as GlCashFlowCategory)}
            >
              {CASH_FLOW_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cashFlowCategoryLabel(cat)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="gl-acc-desc">{t("accounting.accountForm.descLabel")}</Label>
            <Input
              id="gl-acc-desc"
              value={accDescription}
              onChange={(e) => setAccDescription(e.target.value)}
            />
          </div>

          {editingAccount && !editingAccount.isSystem ? (
            <label
              htmlFor="gl-acc-active"
              className="erp-type-body flex cursor-pointer items-center gap-2"
            >
              <Checkbox
                id="gl-acc-active"
                checked={accIsActive}
                onChange={(e) => setAccIsActive(e.target.checked)}
              />
              <span>{t("accounting.accounts.activeToggleLabel")}</span>
            </label>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saveAccountMutation.isPending}
              onClick={() => setAccountModalOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={saveAccountMutation.isPending}>
              {saveAccountMutation.isPending ? t("actions.saving") : t("actions.save")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
