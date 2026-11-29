"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { generateSafeUuid, sumMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FolderTree, Plus, Receipt, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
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
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { ExpensesMessages } from "@/i18n/modules/expenses";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type ExpenseDto = components["schemas"]["ExpenseDto"];
type ExpenseCategoryDto = components["schemas"]["ExpenseCategoryDto"];
type ExpensePayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";
type TabId = "expenses" | "categories";

function currentLocalDateTimeInputValue(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

async function uploadAndVerifyExpenseReceipt(
  file: File,
  ex: ExpensesMessages,
): Promise<{ id: string; filename: string }> {
  const { data: presigned, error: presignErr } = await apiClient.POST(
    "/api/v1/attachments/presign",
    {
      body: {
        purpose: "EXPENSE",
        filename: file.name,
        mimeType: file.type || "image/png",
        byteSize: file.size,
      },
    },
  );
  if (presignErr || !presigned) {
    throw new Error(extractApiErrorMessage(presignErr, ex.presignReceiptError));
  }

  const formData = new FormData();
  for (const [key, value] of Object.entries(presigned.upload.fields)) {
    formData.append(key, value);
  }
  formData.append("file", file);

  const uploadTarget = presigned.upload.uploadUrl.startsWith("/")
    ? `${API_BASE_URL}${presigned.upload.uploadUrl}`
    : presigned.upload.uploadUrl;

  const uploadRes = await fetch(uploadTarget, {
    method: presigned.upload.method,
    body: formData,
  });
  if (!uploadRes.ok) {
    throw new Error(formatMessage(ex.storageUploadError, { status: uploadRes.status }));
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, ex.verifyReceiptError));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

export default function AdminExpensesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();
  const ex = t.modules.expenses;
  const { pushToast } = useToast();

  const canWriteExpenses = hasPermission("expenses.write");
  const canReadReports = hasPermission("reports.read");
  const canViewExpenses = canWriteExpenses || canReadReports;
  const canReadBranches = hasPermission("branches.read");

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [activeTab, setActiveTab] = useState<TabId>("expenses");
  const [recordDrawerOpen, setRecordDrawerOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Filters
  const [page, setPage] = useState(1);
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterStatus, setFilterStatus] = useState<"" | "POSTED" | "VOIDED">("");
  const [missingReceiptOnly, setMissingReceiptOnly] = useState(false);
  const [filterFromDate, setFilterFromDate] = useState("");
  const [filterToDate, setFilterToDate] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  // Create expense form state
  const [branchId, setBranchId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<ExpensePayMethod>("CASH");
  const [amount, setAmount] = useState("");
  const [incurredAt, setIncurredAt] = useState<string>(() => currentLocalDateTimeInputValue());
  const [description, setDescription] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [verifiedAttachment, setVerifiedAttachment] = useState<{
    readonly id: string;
    readonly filename: string;
  } | null>(null);

  // Void & Late attach dialogs
  const [voidTarget, setVoidTarget] = useState<ExpenseDto | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [attachTarget, setAttachTarget] = useState<ExpenseDto | null>(null);
  const [attachModalFile, setAttachModalFile] = useState<File | null>(null);

  // Categories tab state
  const [includeArchivedCats, setIncludeArchivedCats] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryNameSecondary, setNewCategoryNameSecondary] = useState("");
  const [newCategoryActive, setNewCategoryActive] = useState(true);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategoryDto | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canViewExpenses && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, ex.loadBranchesError));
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
        throw new Error(extractApiErrorMessage(error, ex.loadCategoriesError));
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
        throw new Error(extractApiErrorMessage(error, ex.loadExpensesError));
      }
      return data;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const categories = categoriesQuery.data ?? [];
  const activeCategories = categories.filter((c) => !c.archivedAt && c.isActive);
  const effectiveBranchId =
    branchId || session?.branchId || branches.find((b) => b.isDefault)?.id || branches[0]?.id || "";
  const effectiveCategoryId = categoryId || activeCategories[0]?.id || "";

  const uploadNewReceiptMutation = useMutation({
    mutationFn: (file: File) => uploadAndVerifyExpenseReceipt(file, ex),
    onSuccess: (verified) => {
      setVerifiedAttachment(verified);
      setFeedbackError(null);
      const message = formatMessage(ex.verifiedReceiptToast, { filename: verified.filename });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.uploadReceiptError);
    },
  });

  const createExpenseMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId) {
        throw new Error(ex.selectBranchError);
      }
      if (!effectiveCategoryId) {
        throw new Error(ex.selectCategoryError);
      }
      const parsedDate = new Date(incurredAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error(ex.invalidIncurredAtError);
      }
      const { data, error } = await apiClient.POST("/api/v1/expenses", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: generateSafeUuid() },
        },
        body: {
          branchId: effectiveBranchId,
          categoryId: effectiveCategoryId,
          paymentMethod,
          amount: amount.trim(),
          incurredAt: parsedDate.toISOString(),
          description: description.trim() || undefined,
          attachmentId: verifiedAttachment?.id,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, ex.recordExpenseApiError));
      }
      return data;
    },
    onSuccess: (created) => {
      setAmount("");
      setDescription("");
      setReceiptFile(null);
      setVerifiedAttachment(null);
      setRecordDrawerOpen(false);
      setFeedbackError(null);
      const message = formatMessage(ex.recordedExpenseToast, {
        expenseNumber: created.expenseNumber,
        amount: formatMoneyDisplay(created.amount, currencyScale, currency),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
      void queryClient.invalidateQueries({ queryKey: ["executive-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.recordExpenseError);
    },
  });

  const voidExpenseMutation = useMutation({
    mutationFn: async ({ id, reason }: { readonly id: string; readonly reason: string }) => {
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/void", {
        params: {
          path: { id },
          header: { [IDEMPOTENCY_KEY_HEADER]: generateSafeUuid() },
        },
        body: { reason: reason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, ex.voidExpenseApiError));
      }
      return data;
    },
    onSuccess: (voided) => {
      setVoidTarget(null);
      setVoidReason("");
      setFeedbackError(null);
      const message = formatMessage(ex.voidedExpenseToast, {
        expenseNumber: voided.expenseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.voidExpenseError);
    },
  });

  const attachExistingMutation = useMutation({
    mutationFn: async ({
      expenseId,
      file,
    }: {
      readonly expenseId: string;
      readonly file: File;
    }) => {
      const verified = await uploadAndVerifyExpenseReceipt(file, ex);
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/attachment", {
        params: { path: { id: expenseId } },
        body: { attachmentId: verified.id },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, ex.attachReceiptApiError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setAttachTarget(null);
      setAttachModalFile(null);
      setFeedbackError(null);
      const message = formatMessage(ex.attachedReceiptToast, {
        filename: updated.attachmentFilename ?? "",
        expenseNumber: updated.expenseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.attachReceiptError);
    },
  });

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
        throw new Error(extractApiErrorMessage(error, ex.createCategoryApiError));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setNewCategoryActive(true);
      setFeedbackError(null);
      const message = formatMessage(ex.createdCategoryToast, { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.createCategoryApiError);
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
        throw new Error(extractApiErrorMessage(error, ex.updateCategoryApiError));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingCategory(null);
      setEditingCategoryName("");
      setFeedbackError(null);
      const message = formatMessage(ex.updatedCategoryToast, { name: updated.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : ex.updateCategoryError);
    },
  });

  async function handleDownloadReceipt(attachmentId: string): Promise<void> {
    setFeedbackError(null);
    const { data, error } = await apiClient.GET("/api/v1/attachments/{id}/download", {
      params: { path: { id: attachmentId } },
    });
    if (error || !data) {
      setFeedbackError(extractApiErrorMessage(error, ex.downloadReceiptError));
      return;
    }
    const url = data.downloadUrl.startsWith("/")
      ? `${API_BASE_URL}${data.downloadUrl}`
      : data.downloadUrl;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleCreateExpenseSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    createExpenseMutation.mutate();
  }

  if (!canViewExpenses) {
    return (
      <div className="space-y-4">
        <PageHeader compact title={t.pages.expenses.title} />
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

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        title={t.pages.expenses.title}
        subtitle={t.pages.expenses.subtitle}
        actions={
          canWriteExpenses ? (
            <Button
              type="button"
              size="sm"
              data-testid="expenses-record-button"
              onClick={() => setRecordDrawerOpen(true)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>{t.actions.recordExpense}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{ex.errorAlertTitle}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{ex.successAlertTitle}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={ex.summaryAria}
        items={[
          {
            id: "exp-posted-spend",
            label: ex.kpiPostedSpend,
            value: formatMoneyDisplay(visiblePostedSpend, currencyScale, currency),
            detail: formatMessage(ex.kpiPostedSpendDetail, { count: postedExpenses.length }),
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
            label: ex.kpiPostedEntries,
            value: postedExpenses.length,
            detail: ex.kpiPostedEntriesDetail,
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
            label: ex.kpiMissingProof,
            value: missingReceiptCount,
            detail: missingReceiptOnly ? ex.kpiMissingProofActive : ex.kpiMissingProofDetail,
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
            label: ex.kpiActiveCategories,
            value: activeCategories.length,
            detail: formatMessage(ex.kpiActiveCategoriesDetail, { count: categories.length }),
            icon: <FolderTree className="size-4" />,
            active: activeTab === "categories",
            onClick: () => setActiveTab("categories"),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div role="tablist" aria-label={ex.tabsAria} className="erp-tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "expenses"}
              onClick={() => setActiveTab("expenses")}
              className="erp-tab inline-flex items-center gap-1.5"
            >
              <Receipt className="size-3.5" aria-hidden="true" />
              <span>{ex.tabOperatingExpenses}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "categories"}
              onClick={() => setActiveTab("categories")}
              className="erp-tab inline-flex items-center gap-1.5"
            >
              <FolderTree className="size-3.5" aria-hidden="true" />
              <span>{ex.tabExpenseCategories}</span>
            </button>
          </div>

          {activeTab === "expenses" ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { value: "", label: ex.filterAllStatuses },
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
                {formatMessage(ex.filterMissingReceipt, { count: missingReceiptCount })}
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <Checkbox
                checked={includeArchivedCats}
                onChange={(event) => setIncludeArchivedCats(event.target.checked)}
              />
              <span>{ex.includeArchived}</span>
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
              searchLabel={t.actions.search}
              searchPlaceholder={ex.searchPlaceholder}
              summaryText={formatMessage(ex.entriesSummary, {
                count: meta?.totalItems ?? expenses.length,
              })}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  {showBranchSelector ? (
                    <>
                      <Label htmlFor="filter-exp-branch" className="sr-only">
                        {t.table.branch}
                      </Label>
                      <Select
                        id="filter-exp-branch"
                        aria-label={t.table.branch}
                        className="w-36"
                        value={filterBranchId}
                        onChange={(event) => {
                          setFilterBranchId(event.target.value);
                          setPage(1);
                        }}
                      >
                        <option value="">{t.common.allBranches}</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} — {b.name}
                          </option>
                        ))}
                      </Select>
                    </>
                  ) : null}

                  <Label htmlFor="filter-exp-category" className="sr-only">
                    {t.table.category}
                  </Label>
                  <Select
                    id="filter-exp-category"
                    aria-label={t.table.category}
                    className="w-40"
                    value={filterCategoryId}
                    onChange={(event) => {
                      setFilterCategoryId(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">{ex.allCategoriesOption}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatBilingualName(c.name, c.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>

                  <Label htmlFor="filter-exp-from" className="sr-only">
                    {ex.fromDateLabel}
                  </Label>
                  <Input
                    id="filter-exp-from"
                    type="date"
                    aria-label={ex.fromDateLabel}
                    className="w-36"
                    value={filterFromDate}
                    onChange={(event) => {
                      setFilterFromDate(event.target.value);
                      setPage(1);
                    }}
                  />

                  <Label htmlFor="filter-exp-to" className="sr-only">
                    {ex.toDateLabel}
                  </Label>
                  <Input
                    id="filter-exp-to"
                    type="date"
                    aria-label={ex.toDateLabel}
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
                {ex.ledgerHeading}
              </h2>
              {expensesQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
                </div>
              ) : expensesQuery.isError ? (
                <div className="p-4">
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{ex.loadFailedTitle}</AlertTitle>
                    <AlertDescription>{expensesQuery.error.message}</AlertDescription>
                  </Alert>
                </div>
              ) : visibleExpenses.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                    actionLabel={canWriteExpenses ? t.actions.recordExpense : undefined}
                    onAction={canWriteExpenses ? () => setRecordDrawerOpen(true) : undefined}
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
                        <th className="min-w-[140px]">{ex.colExpenseNumber}</th>
                        <th>{t.table.branch}</th>
                        <th className="min-w-[120px]">{t.table.category}</th>
                        <th>{t.table.method}</th>
                        <th>{ex.colIncurredAt}</th>
                        <th className="text-end">{t.table.amount}</th>
                        <th>{t.table.status}</th>
                        <th>{ex.colReceipt}</th>
                        <th className="text-end">{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleExpenses.map((exp) => (
                        <tr key={exp.id}>
                          <td
                            data-label={ex.colExpenseNumber}
                            data-stack-primary
                            className="min-w-[140px] max-w-[240px]"
                          >
                            <div className="min-w-0">
                              <div className="font-mono text-xs leading-tight font-semibold whitespace-nowrap text-[var(--text-primary)]">
                                {exp.expenseNumber}
                              </div>
                              {exp.description ? (
                                <div
                                  className="font-myanmar erp-cell-clamp text-[11px] text-[var(--text-secondary)]"
                                  title={exp.description}
                                >
                                  {exp.description}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t.table.branch}
                            className="font-mono text-xs whitespace-nowrap"
                          >
                            {exp.branchCode}
                          </td>
                          <td
                            data-label={t.table.category}
                            className="font-myanmar min-w-[120px] max-w-[180px]"
                          >
                            <span className="erp-cell-clamp" title={exp.categoryName}>
                              {exp.categoryName}
                            </span>
                          </td>
                          <td data-label={t.table.method} className="text-xs whitespace-nowrap">
                            {localizeStatus(exp.paymentMethod ?? "CASH")}
                          </td>
                          <td
                            data-label={ex.colIncurredAt}
                            className="text-xs whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            {formatDisplayDateTime(exp.incurredAt, locale)}
                          </td>
                          <td
                            data-label={t.table.amount}
                            className="text-end font-mono font-semibold whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(exp.amount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge status={exp.status} label={localizeStatus(exp.status)} />
                            {exp.voidReason ? (
                              <p className="mt-1 text-xs text-[var(--text-muted)]">
                                {formatMessage(ex.voidReasonPrefix, { reason: exp.voidReason })}
                              </p>
                            ) : null}
                          </td>
                          <td data-label={ex.colReceipt}>
                            {exp.attachmentId ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  if (exp.attachmentId) {
                                    void handleDownloadReceipt(exp.attachmentId);
                                  }
                                }}
                              >
                                {formatMessage(ex.downloadReceiptButton, {
                                  filename: exp.attachmentFilename ?? ex.receiptFallbackName,
                                })}
                              </Button>
                            ) : canWriteExpenses && exp.status === "POSTED" ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-transparent bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] hover:opacity-90"
                                onClick={() => {
                                  setAttachTarget(exp);
                                  setAttachModalFile(null);
                                }}
                              >
                                {ex.missingAttachReceipt}
                              </Button>
                            ) : (
                              <span className="text-xs text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td data-label={t.table.actions} className="whitespace-nowrap text-end">
                            {canWriteExpenses && exp.status === "POSTED" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() => {
                                  setVoidTarget(exp);
                                  setVoidReason("");
                                }}
                              >
                                {t.actions.voidAction}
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
              )}

              {meta && meta.totalPages > 1 ? (
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                  <span>
                    {formatMessage(ex.paginationSummary, {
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
                      {ex.previousPage}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {ex.nextPage}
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
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    {ex.addCategoryTitle}
                  </h2>
                  <p className="mt-0.5 mb-3 text-xs text-[var(--text-secondary)]">
                    {ex.addCategoryDesc}
                  </p>
                  <form
                    className="space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      createCategoryMutation.mutate();
                    }}
                  >
                    <div className="space-y-1">
                      <Label htmlFor="cat-name">{ex.categoryNameLabel}</Label>
                      <Input
                        id="cat-name"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder={ex.categoryNamePlaceholder}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cat-name-secondary">{t.common.secondaryNameLabel}</Label>
                      <Input
                        id="cat-name-secondary"
                        name="nameSecondary"
                        value={newCategoryNameSecondary}
                        onChange={(event) => setNewCategoryNameSecondary(event.target.value)}
                        placeholder={t.common.secondaryNamePlaceholder}
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                      <Checkbox
                        checked={newCategoryActive}
                        onChange={(event) => setNewCategoryActive(event.target.checked)}
                      />
                      <span>{ex.activeCategoryCheckbox}</span>
                    </label>
                    <Button type="submit" size="sm" disabled={createCategoryMutation.isPending}>
                      {createCategoryMutation.isPending ? ex.addingCategory : ex.addCategoryButton}
                    </Button>
                  </form>
                </div>
              ) : null}

              <div className={canWriteExpenses ? "lg:col-span-8" : "lg:col-span-12"}>
                <h2 id="exp-categories-heading" className="sr-only">
                  {ex.tabExpenseCategories}
                </h2>
                <ResponsiveTableWrapper headingId="exp-categories-heading" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t.table.name}</th>
                        <th>{t.table.status}</th>
                        <th>{t.table.date}</th>
                        <th className="text-end">{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categories.map((cat) => {
                        const catLabel = formatBilingualName(cat.name, cat.nameSecondary);
                        return (
                          <tr key={cat.id}>
                            <td data-label={t.table.name}>
                              {editingCategory?.id === cat.id ? (
                                <form
                                  className="flex items-center gap-2"
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    updateCategoryMutation.mutate({
                                      id: cat.id,
                                      name: editingCategoryName.trim(),
                                    });
                                  }}
                                >
                                  <Label htmlFor={`edit-cat-${cat.id}`} className="sr-only">
                                    {ex.categoryNameSrLabel}
                                  </Label>
                                  <Input
                                    id={`edit-cat-${cat.id}`}
                                    value={editingCategoryName}
                                    onChange={(event) => setEditingCategoryName(event.target.value)}
                                    className="h-8 w-44"
                                    required
                                  />
                                  <Button type="submit" size="sm">
                                    {t.actions.save}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setEditingCategory(null)}
                                  >
                                    {t.common.cancel}
                                  </Button>
                                </form>
                              ) : (
                                <div>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {catLabel.primary}
                                  </div>
                                  {catLabel.secondary ? (
                                    <div className="text-xs text-[var(--text-muted)]">
                                      {catLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              )}
                            </td>
                            <td data-label={t.table.status}>
                              <StatusBadge
                                status={
                                  cat.archivedAt ? "ARCHIVED" : cat.isActive ? "ACTIVE" : "INACTIVE"
                                }
                                label={
                                  cat.archivedAt
                                    ? ex.archivedStatus
                                    : cat.isActive
                                      ? t.common.active
                                      : t.common.inactive
                                }
                              />
                            </td>
                            <td
                              data-label={t.table.date}
                              className="text-xs text-[var(--text-secondary)]"
                            >
                              {formatDisplayDate(cat.createdAt, locale)}
                            </td>
                            <td data-label={t.table.actions} className="whitespace-nowrap text-end">
                              {!cat.archivedAt && canWriteExpenses ? (
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingCategory(cat);
                                      setEditingCategoryName(cat.name);
                                    }}
                                  >
                                    {ex.renameButton}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      updateCategoryMutation.mutate({
                                        id: cat.id,
                                        isActive: !cat.isActive,
                                      })
                                    }
                                  >
                                    {cat.isActive ? ex.deactivateButton : ex.activateButton}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="destructive"
                                    onClick={() =>
                                      updateCategoryMutation.mutate({ id: cat.id, archive: true })
                                    }
                                  >
                                    {ex.archiveButton}
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">—</span>
                              )}
                            </td>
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

      {/* Record Expense Slide-Over Drawer */}
      <SlideOverDrawer
        open={recordDrawerOpen}
        onClose={() => setRecordDrawerOpen(false)}
        title={ex.recordDrawerTitle}
        description={ex.recordDrawerDesc}
        testId="expenses-record-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRecordDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="expenses-record-form"
              disabled={createExpenseMutation.isPending}
            >
              {createExpenseMutation.isPending ? ex.recordingExpense : t.actions.recordExpense}
            </Button>
          </div>
        }
      >
        <form
          id="expenses-record-form"
          onSubmit={handleCreateExpenseSubmit}
          className="grid gap-3 sm:grid-cols-2"
        >
          {feedbackError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>{ex.errorAlertTitle}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          {showBranchSelector ? (
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="exp-branch">{t.table.branch}</Label>
              <Select
                id="exp-branch"
                value={effectiveBranchId}
                onChange={(event) => setBranchId(event.target.value)}
                required
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="exp-category">{ex.expenseCategoryLabel}</Label>
            <Select
              id="exp-category"
              name="categoryId"
              required
              value={effectiveCategoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatBilingualName(c.name, c.nameSecondary).combined}
                </option>
              ))}
            </Select>
            {activeCategories.length === 0 ? (
              <p className="text-[11px] text-[var(--status-warning-fg)]">
                {ex.noActiveCategoryHint}
              </p>
            ) : null}
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="exp-payment-method">{t.table.method}</Label>
            <Select
              id="exp-payment-method"
              name="paymentMethod"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as ExpensePayMethod)}
            >
              <option value="CASH">{localizeStatus("CASH")}</option>
              <option value="MMQR">{localizeStatus("MMQR")}</option>
              <option value="KPAY">{localizeStatus("KPAY")}</option>
              <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
              <option value="OTHER">{localizeStatus("OTHER")}</option>
            </Select>
            {paymentMethod === "CASH" ? (
              <p className="text-[11px] text-[var(--text-muted)]">{ex.cashDrawerDeductHint}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-amount">{formatMessage(ex.amountLabel, { currency })}</Label>
            <Input
              id="exp-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={ex.amountPlaceholder}
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-incurred-at">{ex.incurredAtLabel}</Label>
            <Input
              id="exp-incurred-at"
              type="datetime-local"
              value={incurredAt}
              onChange={(event) => setIncurredAt(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-description">{ex.descriptionLabel}</Label>
            <Input
              id="exp-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={ex.descriptionPlaceholder}
            />
          </div>

          <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3 sm:col-span-2">
            <Label htmlFor="exp-receipt-file">{ex.receiptFileOptionalLabel}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="exp-receipt-file"
                type="file"
                accept="image/*,application/pdf"
                onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!receiptFile || uploadNewReceiptMutation.isPending}
                onClick={() => {
                  if (receiptFile) {
                    uploadNewReceiptMutation.mutate(receiptFile);
                  }
                }}
              >
                {uploadNewReceiptMutation.isPending
                  ? ex.verifyingReceipt
                  : ex.uploadVerifyReceiptButton}
              </Button>
            </div>
            {verifiedAttachment ? (
              <p className="text-xs font-medium text-[var(--status-success-fg)]">
                {formatMessage(ex.verifiedReceiptToast, { filename: verifiedAttachment.filename })}
              </p>
            ) : null}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Void Expense Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={formatMessage(ex.voidModalTitle, {
          expenseNumber: voidTarget?.expenseNumber ?? "",
        })}
        description={ex.voidModalDesc}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (voidTarget) {
              voidExpenseMutation.mutate({ id: voidTarget.id, reason: voidReason });
            }
          }}
        >
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{ex.voidFailedTitle}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">{ex.voidReasonLabel}</Label>
            <Input
              id="void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder={ex.voidReasonPlaceholder}
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidExpenseMutation.isPending}>
              {voidExpenseMutation.isPending ? ex.voiding : ex.confirmVoidButton}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Late Receipt Attachment Modal */}
      <ModalDialog
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title={formatMessage(ex.attachModalTitle, {
          expenseNumber: attachTarget?.expenseNumber ?? "",
        })}
        description={ex.attachModalDesc}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (attachTarget && attachModalFile) {
              attachExistingMutation.mutate({ expenseId: attachTarget.id, file: attachModalFile });
            }
          }}
        >
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{ex.attachFailedTitle}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="attach-existing-file">{ex.receiptFileLabel}</Label>
            <Input
              id="attach-existing-file"
              type="file"
              accept="image/*,application/pdf"
              onChange={(event) => setAttachModalFile(event.target.files?.[0] ?? null)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAttachTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={!attachModalFile || attachExistingMutation.isPending}>
              {attachExistingMutation.isPending ? ex.attaching : ex.uploadAttachButton}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
