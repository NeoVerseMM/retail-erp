"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { generateSafeUuid, sumMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FolderTree, Plus, Receipt, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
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
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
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
  t: TranslateFn,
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
    throw new Error(extractApiErrorMessage(presignErr, t("expenses.presignReceiptError")));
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
    throw new Error(t("expenses.storageUploadError", { status: uploadRes.status }));
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, t("expenses.verifyReceiptError")));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

export default function AdminExpensesPage() {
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

  // Detail drawers
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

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
  const effectiveBranchId =
    branchId || session?.branchId || branches.find((b) => b.isDefault)?.id || branches[0]?.id || "";
  const effectiveCategoryId = categoryId || activeCategories[0]?.id || "";

  const uploadNewReceiptMutation = useMutation({
    mutationFn: (file: File) => uploadAndVerifyExpenseReceipt(file, t),
    onSuccess: (verified) => {
      setVerifiedAttachment(verified);
      setFeedbackError(null);
      const message = t("expenses.verifiedReceiptToast", { filename: verified.filename });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("expenses.uploadReceiptError"));
    },
  });

  const createExpenseMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId) {
        throw new Error(t("expenses.selectBranchError"));
      }
      if (!effectiveCategoryId) {
        throw new Error(t("expenses.selectCategoryError"));
      }
      const parsedDate = new Date(incurredAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error(t("expenses.invalidIncurredAtError"));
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
        throw new Error(extractApiErrorMessage(error, t("expenses.recordExpenseApiError")));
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
      const message = t("expenses.recordedExpenseToast", {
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
      setFeedbackError(err instanceof Error ? err.message : t("expenses.recordExpenseError"));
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
        throw new Error(extractApiErrorMessage(error, t("expenses.voidExpenseApiError")));
      }
      return data;
    },
    onSuccess: (voided) => {
      setVoidTarget(null);
      setVoidReason("");
      setFeedbackError(null);
      const message = t("expenses.voidedExpenseToast", {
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
      setFeedbackError(err instanceof Error ? err.message : t("expenses.voidExpenseError"));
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
      const verified = await uploadAndVerifyExpenseReceipt(file, t);
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/attachment", {
        params: { path: { id: expenseId } },
        body: { attachmentId: verified.id },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.attachReceiptApiError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setAttachTarget(null);
      setAttachModalFile(null);
      setFeedbackError(null);
      const message = t("expenses.attachedReceiptToast", {
        filename: updated.attachmentFilename ?? "",
        expenseNumber: updated.expenseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("expenses.attachReceiptError"));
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

  async function handleDownloadReceipt(attachmentId: string): Promise<void> {
    setFeedbackError(null);
    const { data, error } = await apiClient.GET("/api/v1/attachments/{id}/download", {
      params: { path: { id: attachmentId } },
    });
    if (error || !data) {
      setFeedbackError(extractApiErrorMessage(error, t("expenses.downloadReceiptError")));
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
  const selectedExpense = selectedExpenseId
    ? (expenses.find((item) => item.id === selectedExpenseId) ?? null)
    : null;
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
            <Button
              type="button"
              size="sm"
              data-testid="expenses-record-button"
              onClick={() => setRecordDrawerOpen(true)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>{t("actions.recordExpense")}</span>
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
                      {visibleExpenses.map((exp) => (
                        <tr
                          key={exp.id}
                          className="erp-row-clickable"
                          data-selected={selectedExpenseId === exp.id ? "true" : "false"}
                          onClick={(event) => {
                            if (isInteractiveRowTarget(event.target)) return;
                            setSelectedExpenseId(exp.id);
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
                            <StatusBadge status={exp.status} label={localizeStatus(exp.status)} />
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
                            onOpen={() => setSelectedExpenseId(exp.id)}
                          />
                        </tr>
                      ))}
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
                                label={
                                  cat.archivedAt
                                    ? t("common.archived")
                                    : cat.isActive
                                      ? t("status.ACTIVE")
                                      : t("status.INACTIVE")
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

      {/* Record Expense Slide-Over Drawer */}
      <SlideOverDrawer
        open={recordDrawerOpen}
        onClose={() => setRecordDrawerOpen(false)}
        title={t("expenses.recordDrawerTitle")}
        description={t("expenses.recordDrawerDesc")}
        testId="expenses-record-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRecordDrawerOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="expenses-record-form"
              disabled={createExpenseMutation.isPending}
            >
              {createExpenseMutation.isPending
                ? t("actions.recording")
                : t("actions.recordExpense")}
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
              <AlertTitle>{t("expenses.errorAlertTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          {showBranchSelector ? (
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="exp-branch">{t("table.branch")}</Label>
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
            <Label htmlFor="exp-category">{t("expenses.expenseCategoryLabel")}</Label>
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
              <p className="erp-type-helper-text text-[var(--status-warning-fg)]">
                {t("expenses.noActiveCategoryHint")}
              </p>
            ) : null}
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="exp-payment-method">{t("table.method")}</Label>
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
              <p className="erp-type-helper-text">{t("expenses.cashDrawerDeductHint")}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-amount">{t("expenses.amountLabel", { currency })}</Label>
            <Input
              id="exp-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={t("expenses.amountPlaceholder")}
              className="tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-incurred-at">{t("expenses.incurredAtLabel")}</Label>
            <Input
              id="exp-incurred-at"
              type="datetime-local"
              value={incurredAt}
              onChange={(event) => setIncurredAt(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-description">{t("common.descriptionOptional")}</Label>
            <Input
              id="exp-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t("expenses.descriptionPlaceholder")}
            />
          </div>

          <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3 sm:col-span-2">
            <Label htmlFor="exp-receipt-file">{t("expenses.receiptFileOptionalLabel")}</Label>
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
                  ? t("actions.verifying")
                  : t("actions.uploadVerifyReceipt")}
              </Button>
            </div>
            {verifiedAttachment ? (
              <p className="erp-type-helper-text font-medium text-[var(--status-success-fg)]">
                {t("expenses.verifiedReceiptToast", { filename: verifiedAttachment.filename })}
              </p>
            ) : null}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Expense Detail Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedExpense)}
        onClose={() => setSelectedExpenseId(null)}
        title={selectedExpense?.expenseNumber ?? t("common.recordDetails")}
        description={selectedExpense?.categoryName}
        testId="expense-detail-drawer"
      >
        {selectedExpense ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge
                status={selectedExpense.status}
                label={localizeStatus(selectedExpense.status)}
              />
              <span className="erp-type-financial-amount">
                {formatMoneyDisplay(selectedExpense.amount, currencyScale, currency)}
              </span>
            </div>

            <DetailSummaryGrid>
              <DetailField
                label={t("expenses.colExpenseNumber")}
                value={selectedExpense.expenseNumber}
                mono
              />
              <DetailField label={t("table.branch")} value={selectedExpense.branchCode} mono />
              <DetailField label={t("table.category")} value={selectedExpense.categoryName} />
              <DetailField
                label={t("table.method")}
                value={localizeStatus(selectedExpense.paymentMethod ?? "CASH")}
              />
              <DetailField
                label={t("expenses.colIncurredAt")}
                value={formatDisplayDateTime(selectedExpense.incurredAt, locale)}
              />
              <DetailField
                label={t("common.receipt")}
                value={
                  selectedExpense.attachmentId
                    ? (selectedExpense.attachmentFilename ?? t("common.attached"))
                    : t("common.missing")
                }
              />
              <DetailField
                label={t("common.descriptionOptional")}
                value={selectedExpense.description || "—"}
                fullWidth
              />
              {selectedExpense.voidReason ? (
                <DetailField
                  label={t("expenses.voidReasonLabel")}
                  value={
                    <span className="font-medium text-[var(--status-danger-fg)]">
                      {selectedExpense.voidReason}
                    </span>
                  }
                  fullWidth
                />
              ) : null}
            </DetailSummaryGrid>

            {selectedExpense.attachmentId ||
            (canWriteExpenses && selectedExpense.status === "POSTED") ? (
              <DetailActionSection title={t("table.actions")}>
                {selectedExpense.attachmentId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (selectedExpense.attachmentId) {
                        void handleDownloadReceipt(selectedExpense.attachmentId);
                      }
                    }}
                  >
                    {t("expenses.downloadReceiptButton", {
                      filename:
                        selectedExpense.attachmentFilename ?? t("expenses.receiptFallbackName"),
                    })}
                  </Button>
                ) : canWriteExpenses && selectedExpense.status === "POSTED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAttachTarget(selectedExpense);
                      setAttachModalFile(null);
                    }}
                  >
                    {t("expenses.missingAttachReceipt")}
                  </Button>
                ) : null}

                {canWriteExpenses && selectedExpense.status === "POSTED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setVoidTarget(selectedExpense);
                      setVoidReason("");
                    }}
                  >
                    {t("actions.voidAction")}
                  </Button>
                ) : null}
              </DetailActionSection>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Expense Category Detail & Edit Slide-Over Drawer */}
      <SlideOverDrawer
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
        testId="expense-category-detail-drawer"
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
                    label={
                      selectedCategory.archivedAt
                        ? t("common.archived")
                        : selectedCategory.isActive
                          ? t("status.ACTIVE")
                          : t("status.INACTIVE")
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
                      <Label htmlFor="edit-cat-drawer-name">
                        {t("expenses.categoryNameLabel")}
                      </Label>
                      <Input
                        id="edit-cat-drawer-name"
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
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Void Expense Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={t("expenses.voidModalTitle", {
          expenseNumber: voidTarget?.expenseNumber ?? "",
        })}
        description={t("expenses.voidModalDesc")}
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
              <AlertTitle>{t("errors.voidFailed")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">{t("expenses.voidReasonLabel")}</Label>
            <Input
              id="void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder={t("expenses.voidReasonPlaceholder")}
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidExpenseMutation.isPending}>
              {voidExpenseMutation.isPending ? t("actions.voiding") : t("actions.confirmVoid")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Late Receipt Attachment Modal */}
      <ModalDialog
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title={t("expenses.attachModalTitle", {
          expenseNumber: attachTarget?.expenseNumber ?? "",
        })}
        description={t("expenses.attachModalDesc")}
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
              <AlertTitle>{t("expenses.attachFailedTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="attach-existing-file">{t("expenses.receiptFileLabel")}</Label>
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
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!attachModalFile || attachExistingMutation.isPending}>
              {attachExistingMutation.isPending
                ? t("expenses.attaching")
                : t("expenses.uploadAttachButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
