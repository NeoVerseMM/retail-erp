"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderTree, Plus, Receipt } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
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
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type ExpenseDto = components["schemas"]["ExpenseDto"];
type ExpenseCategoryDto = components["schemas"]["ExpenseCategoryDto"];
type TabId = "expenses" | "categories";

function currentLocalDateTimeInputValue(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

async function uploadAndVerifyExpenseReceipt(
  file: File,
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
    throw new Error(
      extractApiErrorMessage(presignErr, "Failed to presign expense receipt upload."),
    );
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
    throw new Error(`Receipt storage upload failed (${uploadRes.status}).`);
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, "Receipt attachment verification failed."));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

export default function AdminExpensesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canWriteExpenses = hasPermission("expenses.write");
  const canReadReports = hasPermission("reports.read");
  const canViewExpenses = canWriteExpenses || canReadReports;
  const canReadBranches = hasPermission("branches.read");

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [activeTab, setActiveTab] = useState<TabId>("expenses");
  const [recordDrawerOpen, setRecordDrawerOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Filters
  const [page, setPage] = useState(1);
  const [filterBranchId, setFilterBranchId] = useState("");
  const [filterCategoryId, setFilterCategoryId] = useState("");
  const [filterStatus, setFilterStatus] = useState<"" | "POSTED" | "VOIDED">("");
  const [filterFromDate, setFilterFromDate] = useState("");
  const [filterToDate, setFilterToDate] = useState("");
  const [filterSearch, setFilterSearch] = useState("");

  // Create expense form state
  const [branchId, setBranchId] = useState("");
  const [categoryId, setCategoryId] = useState("");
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
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load expense categories."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load expenses."));
      }
      return data;
    },
  });

  const branches = branchesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const activeCategories = categories.filter((c) => !c.archivedAt && c.isActive);
  const effectiveBranchId = branchId || branches[0]?.id || "";
  const effectiveCategoryId = categoryId || activeCategories[0]?.id || "";

  const uploadNewReceiptMutation = useMutation({
    mutationFn: uploadAndVerifyExpenseReceipt,
    onSuccess: (verified) => {
      setVerifiedAttachment(verified);
      setFeedbackError(null);
      const message = `Verified receipt attached: ${verified.filename}`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to upload receipt.");
    },
  });

  const createExpenseMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId) {
        throw new Error("Please select a branch.");
      }
      if (!effectiveCategoryId) {
        throw new Error("Please select an active expense category.");
      }
      const parsedDate = new Date(incurredAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error("Please enter a valid incurred date and time.");
      }
      const { data, error } = await apiClient.POST("/api/v1/expenses", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() },
        },
        body: {
          branchId: effectiveBranchId,
          categoryId: effectiveCategoryId,
          amount: amount.trim(),
          incurredAt: parsedDate.toISOString(),
          description: description.trim() || undefined,
          attachmentId: verifiedAttachment?.id,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to record operating expense."));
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
      const message = `Recorded expense ${created.expenseNumber} (${formatMoneyDisplay(
        created.amount,
        currencyScale,
        currency,
      )}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
      void queryClient.invalidateQueries({ queryKey: ["executive-dashboard"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to record expense.");
    },
  });

  const voidExpenseMutation = useMutation({
    mutationFn: async ({ id, reason }: { readonly id: string; readonly reason: string }) => {
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/void", {
        params: {
          path: { id },
          header: { [IDEMPOTENCY_KEY_HEADER]: crypto.randomUUID() },
        },
        body: { reason: reason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to void operating expense."));
      }
      return data;
    },
    onSuccess: (voided) => {
      setVoidTarget(null);
      setVoidReason("");
      setFeedbackError(null);
      const message = `Voided expense ${voided.expenseNumber} auditably.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to void expense.");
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
      const verified = await uploadAndVerifyExpenseReceipt(file);
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/attachment", {
        params: { path: { id: expenseId } },
        body: { attachmentId: verified.id },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to attach receipt to expense."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setAttachTarget(null);
      setAttachModalFile(null);
      setFeedbackError(null);
      const message = `Attached verified receipt "${updated.attachmentFilename ?? ""}" to ${updated.expenseNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to attach receipt.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to create expense category."));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setNewCategoryActive(true);
      setFeedbackError(null);
      const message = `Created expense category "${created.name}".`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to create expense category.");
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
        throw new Error(extractApiErrorMessage(error, "Failed to update expense category."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setEditingCategory(null);
      setEditingCategoryName("");
      setFeedbackError(null);
      const message = `Updated expense category "${updated.name}".`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update category.");
    },
  });

  async function handleDownloadReceipt(attachmentId: string): Promise<void> {
    setFeedbackError(null);
    const { data, error } = await apiClient.GET("/api/v1/attachments/{id}/download", {
      params: { path: { id: attachmentId } },
    });
    if (error || !data) {
      setFeedbackError(extractApiErrorMessage(error, "Failed to obtain receipt download link."));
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
        <PageHeader eyebrow={t.domains.finance} title={t.pages.expenses.title} />
        <PermissionDeniedAlert permission="expenses.write or reports.read" />
      </div>
    );
  }

  const expenses = expensesQuery.data?.data ?? [];
  const meta = expensesQuery.data?.meta;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.finance}
        title={t.pages.expenses.title}
        subtitle={t.pages.expenses.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Expense views"
              className="flex items-center rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "expenses"}
                onClick={() => setActiveTab("expenses")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "expenses"
                    ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Receipt className="size-3.5" aria-hidden="true" />
                <span>Operating Expenses</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "categories"}
                onClick={() => setActiveTab("categories")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "categories"
                    ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <FolderTree className="size-3.5" aria-hidden="true" />
                <span>Expense Categories</span>
              </button>
            </div>

            {canWriteExpenses && activeTab === "expenses" ? (
              <Button
                type="button"
                size="sm"
                data-testid="expenses-record-button"
                onClick={() => setRecordDrawerOpen(true)}
                className="gap-1.5"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{t.actions.recordExpense}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Expense error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Expense updated</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {activeTab === "expenses" ? (
        <div className="space-y-4">
          <FilterToolbar
            searchValue={filterSearch}
            onSearchChange={(val) => {
              setFilterSearch(val);
              setPage(1);
            }}
            searchInputId="filter-exp-search"
            searchLabel="Search"
            searchPlaceholder="Search EXP-# or description..."
            summaryText={`${meta?.totalItems ?? expenses.length} entries`}
            filters={
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="filter-exp-branch" className="sr-only">
                  Branch
                </Label>
                <select
                  id="filter-exp-branch"
                  aria-label="Branch"
                  className={`${SELECT_FIELD_CLASSNAME} w-40`}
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
                </select>

                <Label htmlFor="filter-exp-category" className="sr-only">
                  Category
                </Label>
                <select
                  id="filter-exp-category"
                  aria-label="Category"
                  className={`${SELECT_FIELD_CLASSNAME} w-44`}
                  value={filterCategoryId}
                  onChange={(event) => {
                    setFilterCategoryId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {formatBilingualName(c.name, c.nameSecondary).combined}
                    </option>
                  ))}
                </select>

                <Label htmlFor="filter-exp-status" className="sr-only">
                  Status
                </Label>
                <select
                  id="filter-exp-status"
                  aria-label="Status"
                  className={`${SELECT_FIELD_CLASSNAME} w-36`}
                  value={filterStatus}
                  onChange={(event) => {
                    setFilterStatus(event.target.value as "" | "POSTED" | "VOIDED");
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  <option value="POSTED">Posted</option>
                  <option value="VOIDED">Voided</option>
                </select>

                <Label htmlFor="filter-exp-from" className="sr-only">
                  From date
                </Label>
                <Input
                  id="filter-exp-from"
                  type="date"
                  aria-label="From date"
                  className="w-36"
                  value={filterFromDate}
                  onChange={(event) => {
                    setFilterFromDate(event.target.value);
                    setPage(1);
                  }}
                />

                <Label htmlFor="filter-exp-to" className="sr-only">
                  To date
                </Label>
                <Input
                  id="filter-exp-to"
                  type="date"
                  aria-label="To date"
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

          <Card>
            <CardHeader>
              <CardTitle id="expenses-ledger-heading" className="text-base">
                Operating Expense Ledger
              </CardTitle>
              <CardDescription>
                Posted disbursements feed P&amp;L and branch expense reports immediately.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {expensesQuery.isLoading ? (
                <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
              ) : expenses.length === 0 ? (
                <EmptyState
                  title={t.emptyStates.noRecords}
                  description={t.emptyStates.tryDifferentFilter}
                  actionLabel={canWriteExpenses ? t.actions.recordExpense : undefined}
                  onAction={canWriteExpenses ? () => setRecordDrawerOpen(true) : undefined}
                />
              ) : (
                <ResponsiveTableWrapper headingId="expenses-ledger-heading" mode="scroll">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Expense #</th>
                        <th>{t.table.branch}</th>
                        <th>{t.table.category}</th>
                        <th>Incurred At</th>
                        <th>{t.table.amount}</th>
                        <th>{t.table.status}</th>
                        <th>Receipt</th>
                        <th>{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((exp) => (
                        <tr key={exp.id}>
                          <td data-label="Expense #">
                            <div className="font-mono text-xs font-semibold whitespace-nowrap text-slate-900 dark:text-slate-100">
                              {exp.expenseNumber}
                            </div>
                            {exp.description ? (
                              <div className="text-xs text-slate-600 dark:text-slate-300">
                                {exp.description}
                              </div>
                            ) : null}
                          </td>
                          <td
                            data-label={t.table.branch}
                            className="font-mono text-xs whitespace-nowrap"
                          >
                            {exp.branchCode}
                          </td>
                          <td data-label={t.table.category}>{exp.categoryName}</td>
                          <td
                            data-label="Incurred At"
                            className="text-xs whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {new Date(exp.incurredAt).toLocaleString()}
                          </td>
                          <td
                            data-label={t.table.amount}
                            className="font-mono font-semibold whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(exp.amount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge status={exp.status} label={localizeStatus(exp.status)} />
                            {exp.voidReason ? (
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Void: {exp.voidReason}
                              </p>
                            ) : null}
                          </td>
                          <td data-label="Receipt">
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
                                Download ({exp.attachmentFilename ?? "receipt"})
                              </Button>
                            ) : canWriteExpenses && exp.status === "POSTED" ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setAttachTarget(exp);
                                  setAttachModalFile(null);
                                }}
                              >
                                Attach Receipt
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-500 dark:text-slate-400">—</span>
                            )}
                          </td>
                          <td data-label={t.table.actions}>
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
                                Void
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-500 dark:text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}

              {meta && meta.totalPages > 1 ? (
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    Page {meta.page} of {meta.totalPages} ({meta.totalItems} total)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {canWriteExpenses ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Expense Category</CardTitle>
                <CardDescription>
                  Organize store disbursements for branch and consolidated financial reporting.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    createCategoryMutation.mutate();
                  }}
                >
                  <div className="space-y-1">
                    <Label htmlFor="cat-name">Category Name</Label>
                    <Input
                      id="cat-name"
                      value={newCategoryName}
                      onChange={(event) => setNewCategoryName(event.target.value)}
                      placeholder="e.g., Delivery & Fuel"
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
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={newCategoryActive}
                      onChange={(event) => setNewCategoryActive(event.target.checked)}
                    />
                    <span>Active category</span>
                  </label>
                  <Button type="submit" size="sm" disabled={createCategoryMutation.isPending}>
                    {createCategoryMutation.isPending ? "Adding..." : "Add Category"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card className={canWriteExpenses ? "lg:col-span-2" : "lg:col-span-3"}>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle id="exp-categories-heading" className="text-base">
                  Expense Categories
                </CardTitle>
                <CardDescription>
                  Rename, activate/deactivate, or archive unused buckets.
                </CardDescription>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={includeArchivedCats}
                  onChange={(event) => setIncludeArchivedCats(event.target.checked)}
                />
                <span>Include archived</span>
              </label>
            </CardHeader>
            <CardContent>
              <ResponsiveTableWrapper headingId="exp-categories-heading" mode="scroll">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.name}</th>
                      <th>{t.table.status}</th>
                      <th>{t.table.date}</th>
                      <th>{t.table.actions}</th>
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
                                  Category name
                                </Label>
                                <Input
                                  id={`edit-cat-${cat.id}`}
                                  value={editingCategoryName}
                                  onChange={(event) => setEditingCategoryName(event.target.value)}
                                  className="h-8 w-44"
                                  required
                                />
                                <Button type="submit" size="sm">
                                  Save
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditingCategory(null)}
                                >
                                  Cancel
                                </Button>
                              </form>
                            ) : (
                              <div>
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {catLabel.primary}
                                </div>
                                {catLabel.secondary ? (
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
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
                                cat.archivedAt ? "Archived" : cat.isActive ? "Active" : "Inactive"
                              }
                            />
                          </td>
                          <td
                            data-label={t.table.date}
                            className="text-xs text-slate-600 dark:text-slate-300"
                          >
                            {new Date(cat.createdAt).toLocaleDateString()}
                          </td>
                          <td data-label={t.table.actions}>
                            {!cat.archivedAt && canWriteExpenses ? (
                              <div className="flex flex-wrap gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingCategory(cat);
                                    setEditingCategoryName(cat.name);
                                  }}
                                >
                                  Rename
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
                                  {cat.isActive ? "Deactivate" : "Activate"}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  onClick={() =>
                                    updateCategoryMutation.mutate({ id: cat.id, archive: true })
                                  }
                                >
                                  Archive
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500 dark:text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Record Expense Slide-Over Drawer */}
      <SlideOverDrawer
        open={recordDrawerOpen}
        onClose={() => setRecordDrawerOpen(false)}
        title="Record Operating Expense"
        description="Post a branch disbursement with optional verified receipt attachment."
        testId="expenses-record-drawer"
        size="lg"
      >
        <form onSubmit={handleCreateExpenseSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="exp-branch">Branch</Label>
            <select
              id="exp-branch"
              className={SELECT_FIELD_CLASSNAME}
              value={effectiveBranchId}
              onChange={(event) => setBranchId(event.target.value)}
              required
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-category">Expense Category</Label>
            <select
              id="exp-category"
              name="categoryId"
              className={SELECT_FIELD_CLASSNAME}
              required
              value={effectiveCategoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatBilingualName(c.name, c.nameSecondary).combined}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-amount">Amount ({currency})</Label>
            <Input
              id="exp-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="45000"
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-incurred-at">Incurred date &amp; time</Label>
            <Input
              id="exp-incurred-at"
              type="datetime-local"
              value={incurredAt}
              onChange={(event) => setIncurredAt(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="exp-description">Description (optional)</Label>
            <Input
              id="exp-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Fuel / van courier / storefront maintenance"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:col-span-2 dark:border-slate-800 dark:bg-slate-950/60">
            <Label htmlFor="exp-receipt-file">Receipt Image / PDF (optional)</Label>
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
                {uploadNewReceiptMutation.isPending ? "Verifying..." : "Upload & Verify Receipt"}
              </Button>
            </div>
            {verifiedAttachment ? (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Verified receipt attached: {verifiedAttachment.filename}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setRecordDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createExpenseMutation.isPending}>
              {createExpenseMutation.isPending ? "Recording..." : "Record Expense"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Void Expense Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Expense ${voidTarget?.expenseNumber ?? ""}`}
        description="Voided expenses remain visible in the audit ledger but are excluded from financial spend totals."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (voidTarget) {
              voidExpenseMutation.mutate({ id: voidTarget.id, reason: voidReason });
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Void Reason (minimum 3 characters)</Label>
            <Input
              id="void-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder="Duplicate entry or wrong amount"
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidExpenseMutation.isPending}>
              {voidExpenseMutation.isPending ? "Voiding..." : "Confirm Void"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Late Receipt Attachment Modal */}
      <ModalDialog
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title={`Attach Receipt — ${attachTarget?.expenseNumber ?? ""}`}
        description="Upload and verify a digital copy of the vendor receipt."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (attachTarget && attachModalFile) {
              attachExistingMutation.mutate({ expenseId: attachTarget.id, file: attachModalFile });
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="attach-existing-file">Receipt File</Label>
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
              {attachExistingMutation.isPending ? "Attaching..." : "Upload & Attach"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
