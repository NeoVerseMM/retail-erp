"use client";

import type { components } from "@retail-erp/api-client";
import { sumMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FolderTree, Plus, Receipt, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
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
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type ExpenseCategoryDto = components["schemas"]["ExpenseCategoryDto"];
type TabId = "expenses" | "categories";

function ExpensesPageFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />;
}

export default function AdminExpensesPage() {
  return (
    <Suspense fallback={<ExpensesPageFallback />}>
      <AdminExpensesPageContent />
    </Suspense>
  );
}

function AdminExpensesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canWriteExpenses = hasPermission("expenses.write");
  const canReadReports = hasPermission("reports.read");
  const canViewExpenses = canWriteExpenses || canReadReports;
  const canReadBranches = hasPermission("branches.read");

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [activeTab, setActiveTab] = useState<TabId>(() =>
    searchParams.get("tab") === "categories" ? "categories" : "expenses",
  );
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Filters (initialized from URL search params)
  const [page, setPage] = useState(() => {
    const parsed = Number.parseInt(searchParams.get("page") ?? "1", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  });
  const [filterBranchId, setFilterBranchId] = useState(() => searchParams.get("branchId") ?? "");
  const [filterCategoryId, setFilterCategoryId] = useState(
    () => searchParams.get("categoryId") ?? "",
  );
  const rawStatus = searchParams.get("status");
  const [filterStatus, setFilterStatus] = useState<"" | "POSTED" | "VOIDED">(() =>
    rawStatus === "POSTED" || rawStatus === "VOIDED" ? rawStatus : "",
  );
  const [missingReceiptOnly, setMissingReceiptOnly] = useState(
    () => searchParams.get("missingReceipt") === "1",
  );
  const [filterFromDate, setFilterFromDate] = useState(() => searchParams.get("fromDate") ?? "");
  const [filterToDate, setFilterToDate] = useState(() => searchParams.get("toDate") ?? "");
  const [filterSearch, setFilterSearch] = useState(() => searchParams.get("search") ?? "");

  // Category modal & tab state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [includeArchivedCats, setIncludeArchivedCats] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryNameSecondary, setNewCategoryNameSecondary] = useState("");
  const [newCategoryActive, setNewCategoryActive] = useState(true);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategoryDto | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");

  const listParams = new URLSearchParams();
  if (activeTab === "categories") listParams.set("tab", "categories");
  if (filterBranchId) listParams.set("branchId", filterBranchId);
  if (filterCategoryId) listParams.set("categoryId", filterCategoryId);
  if (filterStatus) listParams.set("status", filterStatus);
  if (missingReceiptOnly) listParams.set("missingReceipt", "1");
  if (filterFromDate) listParams.set("fromDate", filterFromDate);
  if (filterToDate) listParams.set("toDate", filterToDate);
  if (filterSearch.trim()) listParams.set("search", filterSearch.trim());
  if (page > 1) listParams.set("page", String(page));
  const currentQueryString = listParams.toString();
  const currentReturnTo = buildReturnTo("/admin/expenses", currentQueryString);
  const newExpenseHref = appendReturnTo("/admin/expenses/new", currentReturnTo);
  const prevQueryRef = useRef(currentQueryString);

  useEffect(() => {
    if (prevQueryRef.current !== currentQueryString) {
      prevQueryRef.current = currentQueryString;
      router.replace(currentReturnTo, { scroll: false });
    }
  }, [currentQueryString, currentReturnTo, router]);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canViewExpenses && canReadBranches,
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

  const categoriesQuery = useQuery({
    queryKey: ["expense-categories", { includeArchived: includeArchivedCats }],
    enabled: canViewExpenses,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expense-categories", {
        params: {
          query: {
            page: 1,
            limit: 100,
            sortOrder: "asc",
            includeArchived: includeArchivedCats,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadExpenseCategories")));
      }
      return data.data;
    },
  });

  const expensesQuery = useQuery({
    queryKey: [
      "expenses-list",
      {
        page,
        filterBranchId,
        filterCategoryId,
        filterStatus,
        filterFromDate,
        filterToDate,
        filterSearch,
      },
    ],
    enabled: canViewExpenses,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expenses", {
        params: {
          query: {
            page,
            limit: 20,
            sortBy: "incurredAt",
            sortOrder: "desc",
            branchId: filterBranchId || undefined,
            categoryId: filterCategoryId || undefined,
            status: filterStatus || undefined,
            fromDate: filterFromDate || undefined,
            toDate: filterToDate || undefined,
            search: filterSearch.trim() || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.loadExpensesError")));
      }
      return data;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const categories = categoriesQuery.data ?? [];
  const activeCategories = categories.filter((c) => !c.archivedAt && c.isActive);

  const createCategoryMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/expense-categories", {
        body: {
          name: newCategoryName.trim(),
          nameSecondary: newCategoryNameSecondary.trim() || null,
          isActive: newCategoryActive,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.createCategoryApiError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setNewCategoryActive(true);
      setFeedbackError(null);
      const message = t("expenses.createdCategoryToast", { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("expenses.createCategoryApiError"));
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: async (input: {
      readonly id: string;
      readonly name?: string;
      readonly isActive?: boolean;
      readonly archive?: boolean;
    }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/expense-categories/{id}", {
        params: { path: { id: input.id } },
        body: {
          name: input.name,
          isActive: input.isActive,
          archive: input.archive,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.updateCategoryApiError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingCategory(null);
      setEditingCategoryName("");
      setFeedbackError(null);
      const message = t("expenses.updatedCategoryToast", { name: updated.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("expenses.updateCategoryError"));
    },
  });

  if (!canViewExpenses) {
    return (
      <div className="space-y-4">
        <PageHeader
          compact
          eyebrow={t("domains.finance")}
          title={t("pages.expenses.title")}
          subtitle={t("pages.expenses.subtitle")}
        />
        <PermissionDeniedAlert permission="expenses.write or reports.read" />
      </div>
    );
  }

  const expenses = expensesQuery.data?.data ?? [];
  const meta = expensesQuery.data?.meta;

  const postedExpenses = expenses.filter((e) => e.status === "POSTED");
  const visiblePostedSpend = sumMoney(
    postedExpenses.map((e) => e.amount),
    currencyScale,
  );
  const missingReceiptCount = postedExpenses.filter((e) => !e.attachmentId).length;
  const visibleExpenses = missingReceiptOnly
    ? expenses.filter((e) => e.status === "POSTED" && !e.attachmentId)
    : expenses;
  const selectedCategory = selectedCategoryId
    ? (categories.find((item) => item.id === selectedCategoryId) ?? null)
    : null;

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.finance")}
        title={t("pages.expenses.title")}
        subtitle={t("pages.expenses.subtitle")}
        actions={
          canWriteExpenses ? (
            <Button asChild size="sm" data-testid="expenses-record-button" className="gap-1.5">
              <Link href={newExpenseHref}>
                <Plus className="size-3.5" aria-hidden="true" />
                <span>{t("actions.recordExpense")}</span>
              </Link>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("expenses.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("expenses.successAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("expenses.summaryAria")}
        items={[
          {
            id: "exp-posted-spend",
            label: t("expenses.kpiPostedSpend"),
            value: formatMoneyDisplay(visiblePostedSpend, currencyScale, currency),
            detail: t("expenses.kpiPostedSpendDetail", { count: postedExpenses.length }),
            tone: "accent",
            icon: <Wallet className="size-4" />,
            active: activeTab === "expenses" && !missingReceiptOnly && filterStatus === "",
            onClick: () => {
              setActiveTab("expenses");
              setMissingReceiptOnly(false);
              setFilterStatus("");
            },
          },
          {
            id: "exp-posted-count",
            label: t("expenses.kpiPostedEntries"),
            value: postedExpenses.length,
            detail: t("expenses.kpiPostedEntriesDetail"),
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
            active: activeTab === "expenses" && filterStatus === "POSTED" && !missingReceiptOnly,
            onClick: () => {
              setActiveTab("expenses");
              setMissingReceiptOnly(false);
              setFilterStatus((prev) => (prev === "POSTED" ? "" : "POSTED"));
              setPage(1);
            },
          },
          {
            id: "exp-missing-proof",
            label: t("expenses.kpiMissingProof"),
            value: missingReceiptCount,
            detail: missingReceiptOnly
              ? t("expenses.kpiMissingProofActive")
              : t("expenses.kpiMissingProofDetail"),
            tone: missingReceiptCount > 0 ? "warning" : "neutral",
            icon: <AlertCircle className="size-4" />,
            active: activeTab === "expenses" && missingReceiptOnly,
            onClick: () => {
              setActiveTab("expenses");
              setMissingReceiptOnly((prev) => !prev);
            },
          },
          {
            id: "exp-categories-count",
            label: t("expenses.kpiActiveCategories"),
            value: activeCategories.length,
            detail: t("expenses.kpiActiveCategoriesDetail", { count: categories.length }),
            icon: <FolderTree className="size-4" />,
            active: activeTab === "categories",
            onClick: () => setActiveTab("categories"),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div
            role="tablist"
            aria-label={t("expenses.tabsAria")}
            className="erp-tablist erp-tablist--wrap max-w-full min-w-0 gap-y-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "expenses"}
              onClick={() => setActiveTab("expenses")}
              className="erp-tab inline-flex items-center gap-1.5"
            >
              <Receipt className="size-3.5" aria-hidden="true" />
              <span>{t("table.operatingExpenses")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "categories"}
              onClick={() => setActiveTab("categories")}
              className="erp-tab inline-flex items-center gap-1.5"
            >
              <FolderTree className="size-3.5" aria-hidden="true" />
              <span>{t("expenses.tabExpenseCategories")}</span>
            </button>
          </div>

          {activeTab === "expenses" ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { value: "", label: t("filters.allStatuses") },
                  { value: "POSTED", label: localizeStatus("POSTED") },
                  { value: "VOIDED", label: localizeStatus("VOIDED") },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  aria-pressed={!missingReceiptOnly && filterStatus === opt.value}
                  onClick={() => {
                    setMissingReceiptOnly(false);
                    setFilterStatus(opt.value);
                    setPage(1);
                  }}
                  className="erp-chip"
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={missingReceiptOnly}
                onClick={() => setMissingReceiptOnly((prev) => !prev)}
                className="erp-chip"
              >
                {t("expenses.filterMissingReceipt", { count: missingReceiptCount })}
              </button>
            </div>
          ) : (
            <label className="erp-type-label flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={includeArchivedCats}
                onChange={(event) => setIncludeArchivedCats(event.target.checked)}
              />
              <span>{t("filters.includeArchived")}</span>
            </label>
          )}
        </div>

        {activeTab === "expenses" ? (
          <>
            <FilterToolbar
              embedded
              searchValue={filterSearch}
              onSearchChange={(val) => {
                setFilterSearch(val);
                setPage(1);
              }}
              searchInputId="filter-exp-search"
              searchLabel={t("actions.search")}
              searchPlaceholder={t("expenses.searchPlaceholder")}
              summaryText={t("expenses.entriesSummary", {
                count: meta?.totalItems ?? expenses.length,
              })}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {showBranchSelector ? (
                    <>
                      <Label htmlFor="filter-exp-branch" className="sr-only">
                        {t("table.branch")}
                      </Label>
                      <Select
                        id="filter-exp-branch"
                        aria-label={t("table.branch")}
                        className="w-36"
                        value={filterBranchId}
                        onChange={(event) => {
                          setFilterBranchId(event.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">{t("common.allBranches")}</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} — {b.name}
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : null}

                  <Label htmlFor="filter-exp-category" className="sr-only">
                    {t("table.category")}
                  </Label>
                  <Select
                    id="filter-exp-category"
                    aria-label={t("table.category")}
                    className="w-40"
                    value={filterCategoryId}
                    onChange={(event) => {
                      setFilterCategoryId(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{t("filters.allCategories")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatBilingualName(c.name, c.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>

                  <Label htmlFor="filter-exp-from" className="sr-only">
                    {t("filters.fromDate")}
                  </Label>
                  <Input
                    id="filter-exp-from"
                    type="date"
                    aria-label={t("filters.fromDate")}
                    className="w-36"
                    value={filterFromDate}
                    onChange={(event) => {
                      setFilterFromDate(event.target.value);
                      setPage(1);
                    }}
                  />

                  <Label htmlFor="filter-exp-to" className="sr-only">
                    {t("filters.toDate")}
                  </Label>
                  <Input
                    id="filter-exp-to"
                    type="date"
                    aria-label={t("filters.toDate")}
                    className="w-36"
                    value={filterToDate}
                    onChange={(event) => {
                      setFilterToDate(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              }
            />

            <CardContent className="p-0">
              <h2 id="expenses-ledger-heading" className="sr-only">
                {t("expenses.ledgerHeading")}
              </h2>
              {expensesQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
                </div>
              ) : expensesQuery.isError ? (
                <div className="p-4">
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("expenses.loadFailedTitle")}</AlertTitle>
                    <AlertDescription>{expensesQuery.error.message}</AlertDescription>
                  </Alert>
                </div>
              ) : visibleExpenses.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    description={t("emptyStates.tryDifferentFilter")}
                    actionLabel={canWriteExpenses ? t("actions.recordExpense") : undefined}
                    onAction={canWriteExpenses ? () => router.push(newExpenseHref) : undefined}
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="expenses-ledger-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th className="min-w-[140px]">{t("expenses.colExpenseNumber")}</th>
                        <th>{t("table.branch")}</th>
                        <th className="min-w-[120px]">{t("table.category")}</th>
                        <th>{t("expenses.colIncurredAt")}</th>
                        <th className="text-end">{t("table.amount")}</th>
                        <th>{t("table.status")}</th>
                        <th>{t("common.receipt")}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t("actions.viewDetails")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleExpenses.map((exp) => {
                        const detailHref = appendReturnTo(
                          `/admin/expenses/${exp.id}`,
                          currentReturnTo,
                        );
                        return (
                          <tr
                            key={exp.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              router.push(detailHref);
                            }}
                          >
                            <td
                              data-label={t("expenses.colExpenseNumber")}
                              data-stack-primary
                              className="min-w-[140px] max-w-[240px]"
                            >
                              <div className="min-w-0">
                                <div className="erp-type-table-cell font-mono font-semibold leading-tight whitespace-nowrap">
                                  {exp.expenseNumber}
                                </div>
                                {exp.description ? (
                                  <div
                                    className="font-myanmar erp-cell-clamp erp-type-caption text-[var(--text-secondary)]"
                                    title={exp.description}
                                  >
                                    {exp.description}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={t("table.branch")}
                              className="erp-type-table-cell font-mono whitespace-nowrap"
                            >
                              {exp.branchCode}
                            </td>
                            <td
                              data-label={t("table.category")}
                              className="font-myanmar min-w-[120px] max-w-[200px]"
                            >
                              <span className="erp-cell-clamp" title={exp.categoryName}>
                                {exp.categoryName}
                              </span>
                            </td>
                            <td
                              data-label={t("expenses.colIncurredAt")}
                              className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)]"
                            >
                              {formatDisplayDate(exp.incurredAt, locale)}
                            </td>
                            <td
                              data-label={t("table.amount")}
                              className="erp-type-table-cell text-end font-semibold whitespace-nowrap"
                            >
                              {formatMoneyDisplay(exp.amount, currencyScale, currency)}
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={exp.status} />
                            </td>
                            <td data-label={t("common.receipt")} className="whitespace-nowrap">
                              {exp.attachmentId ? (
                                <StatusBadge status="ACTIVE" label={t("common.attached")} />
                              ) : exp.status === "POSTED" ? (
                                <StatusBadge status="PENDING" label={t("common.missing")} />
                              ) : (
                                <span className="erp-type-caption">—</span>
                              )}
                            </td>
                            <RowChevronCell
                              label={`${t("actions.viewDetails")}: ${exp.expenseNumber}`}
                              dataLabel={t("actions.viewDetails")}
                              href={detailHref}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}

              {meta && meta.totalPages > 1 ? (
                <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                  <span>
                    {t("expenses.paginationSummary", {
                      page: meta.page,
                      totalPages: meta.totalPages,
                      totalItems: meta.totalItems,
                    })}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {t("pagination.next")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </>
        ) : (
          <CardContent className="p-4">
            <div className="grid gap-4 lg:grid-cols-12">
              {canWriteExpenses ? (
                <div className="erp-surface-subtle rounded-[var(--radius-md)] p-3.5 lg:col-span-4">
                  <h2 className="erp-type-subsection-title">{t("expenses.addCategoryTitle")}</h2>
                  <p className="erp-type-helper-text mt-0.5 mb-3 text-[var(--text-secondary)]">
                    {t("expenses.addCategoryDesc")}
                  </p>
                  <form
                    className="space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      createCategoryMutation.mutate();
                    }}
                  >
                    <div className="space-y-1">
                      <Label htmlFor="cat-name">{t("expenses.categoryNameLabel")}</Label>
                      <Input
                        id="cat-name"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder={t("expenses.categoryNamePlaceholder")}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cat-name-secondary">{t("common.secondaryNameLabel")}</Label>
                      <Input
                        id="cat-name-secondary"
                        name="nameSecondary"
                        value={newCategoryNameSecondary}
                        onChange={(event) => setNewCategoryNameSecondary(event.target.value)}
                        placeholder={t("common.secondaryNamePlaceholder")}
                      />
                    </div>
                    <label className="erp-type-label flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={newCategoryActive}
                        onChange={(event) => setNewCategoryActive(event.target.checked)}
                      />
                      <span>{t("expenses.activeCategoryCheckbox")}</span>
                    </label>
                    <Button type="submit" size="sm" disabled={createCategoryMutation.isPending}>
                      {createCategoryMutation.isPending
                        ? t("expenses.addingCategory")
                        : t("actions.addCategory")}
                    </Button>
                  </form>
                </div>
              ) : null}

              <div className={canWriteExpenses ? "lg:col-span-8" : "lg:col-span-12"}>
                <h2 id="exp-categories-heading" className="sr-only">
                  {t("expenses.tabExpenseCategories")}
                </h2>
                <ResponsiveTableWrapper headingId="exp-categories-heading" mode="stack" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.name")}</th>
                        <th>{t("table.status")}</th>
                        <th>{t("table.date")}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t("actions.viewDetails")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((cat) => {
                        const catLabel = formatBilingualName(cat.name, cat.nameSecondary);
                        return (
                          <tr
                            key={cat.id}
                            className="erp-row-clickable"
                            data-selected={selectedCategoryId === cat.id ? "true" : "false"}
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              setSelectedCategoryId(cat.id);
                              setEditingCategory(null);
                            }}
                          >
                            <td data-label={t("table.name")} data-stack-primary>
                              <div className="min-w-0">
                                <div className="erp-cell-clamp erp-type-body-strong">
                                  {catLabel.primary}
                                </div>
                                {catLabel.secondary ? (
                                  <div className="font-myanmar erp-cell-clamp erp-type-caption">
                                    {catLabel.secondary}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge
                                status={
                                  cat.archivedAt ? "ARCHIVED" : cat.isActive ? "ACTIVE" : "INACTIVE"
                                }
                              />
                            </td>
                            <td
                              data-label={t("table.date")}
                              className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)]"
                            >
                              {formatDisplayDate(cat.createdAt, locale)}
                            </td>
                            <RowChevronCell
                              label={`${t("actions.viewDetails")}: ${catLabel.primary}`}
                              dataLabel={t("actions.viewDetails")}
                              onOpen={() => {
                                setSelectedCategoryId(cat.id);
                                setEditingCategory(null);
                              }}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      {/* Expense Category Detail & Inline Edit Modal */}
      <ModalDialog
        open={Boolean(selectedCategory)}
        onClose={() => {
          setSelectedCategoryId(null);
          setEditingCategory(null);
        }}
        title={
          selectedCategory
            ? formatBilingualName(selectedCategory.name, selectedCategory.nameSecondary).primary
            : t("common.recordDetails")
        }
        description={t("expenses.tabExpenseCategories")}
        testId="expense-category-detail-modal"
        maxWidthClassName="max-w-lg"
      >
        {selectedCategory ? (
          <div className="space-y-3.5">
            <DetailSummaryGrid>
              <DetailField label={t("table.name")} value={selectedCategory.name} fullWidth />
              {selectedCategory.nameSecondary ? (
                <DetailField
                  label={t("common.secondaryNameLabel")}
                  value={selectedCategory.nameSecondary}
                  fullWidth
                />
              ) : null}
              <DetailField
                label={t("table.status")}
                value={
                  <StatusBadge
                    status={
                      selectedCategory.archivedAt
                        ? "ARCHIVED"
                        : selectedCategory.isActive
                          ? "ACTIVE"
                          : "INACTIVE"
                    }
                  />
                }
              />
              <DetailField
                label={t("table.date")}
                value={formatDisplayDate(selectedCategory.createdAt, locale)}
              />
            </DetailSummaryGrid>

            {!selectedCategory.archivedAt && canWriteExpenses ? (
              <>
                {editingCategory?.id === selectedCategory.id ? (
                  <form
                    className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      updateCategoryMutation.mutate({
                        id: selectedCategory.id,
                        name: editingCategoryName.trim(),
                      });
                    }}
                  >
                    <div className="space-y-1">
                      <Label htmlFor="edit-cat-modal-name">{t("expenses.categoryNameLabel")}</Label>
                      <Input
                        id="edit-cat-modal-name"
                        value={editingCategoryName}
                        onChange={(event) => setEditingCategoryName(event.target.value)}
                        required
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingCategory(null)}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button type="submit" size="sm" disabled={updateCategoryMutation.isPending}>
                        {t("actions.save")}
                      </Button>
                    </div>
                  </form>
                ) : null}

                <DetailActionSection title={t("table.actions")}>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingCategory(selectedCategory);
                      setEditingCategoryName(selectedCategory.name);
                    }}
                  >
                    {t("expenses.renameButton")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={updateCategoryMutation.isPending}
                    onClick={() =>
                      updateCategoryMutation.mutate({
                        id: selectedCategory.id,
                        isActive: !selectedCategory.isActive,
                      })
                    }
                  >
                    {selectedCategory.isActive ? t("actions.deactivate") : t("actions.activate")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={updateCategoryMutation.isPending}
                    onClick={() =>
                      updateCategoryMutation.mutate({ id: selectedCategory.id, archive: true })
                    }
                  >
                    {t("actions.archive")}
                  </Button>
                </DetailActionSection>
              </>
            ) : null}

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedCategoryId(null);
                  setEditingCategory(null);
                }}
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
