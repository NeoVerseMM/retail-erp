"use client";

import type { components } from "@retail-erp/api-client";
import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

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
  const { t, formatBilingualName, locale, localizeStatus } = useI18n();
  const canWriteExpenses = hasPermission("expenses.write");
  const canReadReports = hasPermission("reports.read");
  const canViewExpenses = canWriteExpenses || canReadReports;
  const canReadBranches = hasPermission("branches.read");

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [activeTab, setActiveTab] = useState<TabId>("expenses");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Filters & pagination for expenses list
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
    id: string;
    filename: string;
  } | null>(null);

  // Void dialog state
  const [voidTarget, setVoidTarget] = useState<ExpenseDto | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Attach receipt modal state for existing expense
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
    queryKey: ["expenses-branches"],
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
      setFeedbackSuccess(`Verified EXPENSE receipt attachment: ${verified.filename}.`);
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : "Failed to verify expense receipt upload.",
      );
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
      setFeedbackError(null);
      setFeedbackSuccess(
        `Recorded expense ${created.expenseNumber} (${formatMoneyDisplay(created.amount, currencyScale, currency)}).`,
      );
      setAmount("");
      setDescription("");
      setReceiptFile(null);
      setVerifiedAttachment(null);
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to record operating expense.");
    },
  });

  const voidExpenseMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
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
      setFeedbackSuccess(`Voided expense ${voided.expenseNumber} auditably.`);
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to void operating expense.");
    },
  });

  const attachExistingMutation = useMutation({
    mutationFn: async ({ expenseId, file }: { expenseId: string; file: File }) => {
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
      setFeedbackSuccess(
        `Attached verified receipt "${updated.attachmentFilename ?? ""}" to ${updated.expenseNumber}.`,
      );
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
      setFeedbackSuccess(`Created expense category "${created.name}".`);
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to create expense category.");
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: async (input: {
      id: string;
      name?: string;
      isActive?: boolean;
      archive?: boolean;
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
      setFeedbackSuccess(`Updated expense category "${updated.name}".`);
      void queryClient.invalidateQueries({ queryKey: ["expense-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to update expense category.");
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

  function handleCreateExpenseSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    createExpenseMutation.mutate();
  }

  function handleCreateCategorySubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    createCategoryMutation.mutate();
  }

  function handleVoidSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    if (!voidTarget) {
      return;
    }
    voidExpenseMutation.mutate({ id: voidTarget.id, reason: voidReason });
  }

  function handleAttachSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    if (!attachTarget || !attachModalFile) {
      return;
    }
    attachExistingMutation.mutate({ expenseId: attachTarget.id, file: attachModalFile });
  }

  if (!canViewExpenses) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          {t.pages.expenses.title}
        </h1>
        <PermissionDeniedAlert permission="expenses.write or reports.read" />
      </div>
    );
  }

  const expenses = expensesQuery.data?.data ?? [];
  const meta = expensesQuery.data?.meta;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          {t.pages.expenses.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{t.pages.expenses.subtitle}</p>
      </div>

      <div
        role="tablist"
        aria-label="Expense management sections"
        className="flex gap-4 border-b border-slate-200 dark:border-slate-700"
      >
        <button
          type="button"
          role="tab"
          id="tab-expenses"
          aria-selected={activeTab === "expenses"}
          className={`relative pb-2.5 text-sm font-medium ${
            activeTab === "expenses"
              ? "border-b-2 border-slate-900 text-slate-900 dark:border-sky-400 dark:text-sky-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
          onClick={() => setActiveTab("expenses")}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") setActiveTab("categories");
          }}
        >
          Operating Expenses
        </button>
        <button
          type="button"
          role="tab"
          id="tab-categories"
          aria-selected={activeTab === "categories"}
          className={`relative pb-2.5 text-sm font-medium ${
            activeTab === "categories"
              ? "border-b-2 border-slate-900 text-slate-900 dark:border-sky-400 dark:text-sky-300"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          }`}
          onClick={() => setActiveTab("categories")}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setActiveTab("expenses");
          }}
        >
          Expense Categories
        </button>
      </div>

      {feedbackError ? (
        <Alert variant="destructive" role="status" aria-live="polite">
          <AlertTitle>Operation failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}
      {feedbackSuccess ? (
        <Alert role="status" aria-live="polite">
          <AlertTitle>Completed</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div
        role="tabpanel"
        aria-labelledby="tab-expenses"
        hidden={activeTab !== "expenses"}
        className="space-y-6"
      >
        {canWriteExpenses ? (
          <Card>
            <CardHeader>
              <CardTitle>Record Operating Expense</CardTitle>
              <CardDescription>
                Posted entries receive a tenant-scoped number and can only be corrected by auditable
                void. Currency: {currency}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form method="post" onSubmit={handleCreateExpenseSubmit} className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="exp-branch">Branch</Label>
                    <select
                      id="exp-branch"
                      name="branchId"
                      className={SELECT_FIELD_CLASSNAME}
                      required
                      value={effectiveBranchId}
                      onChange={(e) => setBranchId(e.target.value)}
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
                      onChange={(e) => setCategoryId(e.target.value)}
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
                      name="amount"
                      inputMode="decimal"
                      placeholder="150000"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="exp-incurred-at">Incurred date &amp; time</Label>
                    <Input
                      id="exp-incurred-at"
                      name="incurredAt"
                      type="datetime-local"
                      required
                      value={incurredAt}
                      onChange={(e) => setIncurredAt(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="exp-description">Description (optional)</Label>
                    <Input
                      id="exp-description"
                      name="description"
                      maxLength={500}
                      placeholder="Shop electricity bill, van fuel, packaging tape..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="exp-receipt-file">
                      Supporting Receipt (PNG / JPEG / PDF, optional)
                    </Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="exp-receipt-file"
                        type="file"
                        accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
                        className="max-w-xs"
                        onChange={(e) => {
                          setReceiptFile(e.target.files?.[0] ?? null);
                          setVerifiedAttachment(null);
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!receiptFile || uploadNewReceiptMutation.isPending}
                        onClick={() => {
                          if (receiptFile) {
                            uploadNewReceiptMutation.mutate(receiptFile);
                          }
                        }}
                      >
                        {uploadNewReceiptMutation.isPending
                          ? "Verifying..."
                          : "Upload & Verify Receipt"}
                      </Button>
                    </div>
                    {verifiedAttachment ? (
                      <p className="text-xs font-medium text-emerald-700">
                        Verified receipt attached: {verifiedAttachment.filename}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    type="submit"
                    disabled={createExpenseMutation.isPending || activeCategories.length === 0}
                  >
                    {createExpenseMutation.isPending ? "Recording..." : "Record Expense"}
                  </Button>
                  {activeCategories.length === 0 ? (
                    <span className="text-xs text-amber-700">
                      Create an active expense category before posting expenses.
                    </span>
                  ) : null}
                </div>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle id="expenses-list-heading">Expense Ledger</CardTitle>
            <CardDescription>
              Filter posted and voided operating expenses across authorized branches.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
              <div className="space-y-1">
                <Label htmlFor="filter-exp-branch">Branch</Label>
                <select
                  id="filter-exp-branch"
                  className={SELECT_FIELD_CLASSNAME}
                  value={filterBranchId}
                  onChange={(e) => {
                    setFilterBranchId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="filter-exp-category">Category</Label>
                <select
                  id="filter-exp-category"
                  className={SELECT_FIELD_CLASSNAME}
                  value={filterCategoryId}
                  onChange={(e) => {
                    setFilterCategoryId(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="filter-exp-status">Status</Label>
                <select
                  id="filter-exp-status"
                  className={SELECT_FIELD_CLASSNAME}
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value as "" | "POSTED" | "VOIDED");
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  <option value="POSTED">POSTED</option>
                  <option value="VOIDED">VOIDED</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="filter-exp-from">From date</Label>
                <Input
                  id="filter-exp-from"
                  type="date"
                  value={filterFromDate}
                  onChange={(e) => {
                    setFilterFromDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="filter-exp-to">To date</Label>
                <Input
                  id="filter-exp-to"
                  type="date"
                  value={filterToDate}
                  onChange={(e) => {
                    setFilterToDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="filter-exp-search">Search</Label>
                <Input
                  id="filter-exp-search"
                  placeholder="EXP-# or note"
                  value={filterSearch}
                  onChange={(e) => {
                    setFilterSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            {expensesQuery.isError ? (
              <Alert variant="destructive">
                <AlertTitle>Failed to load expenses</AlertTitle>
                <AlertDescription>{expensesQuery.error.message}</AlertDescription>
              </Alert>
            ) : null}

            <ResponsiveTableWrapper headingId="expenses-list-heading">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-3 py-2">Expense #</th>
                    <th className="px-3 py-2">Branch</th>
                    <th className="px-3 py-2">Category</th>
                    <th className="px-3 py-2">Incurred</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Receipt</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                        {expensesQuery.isLoading
                          ? "Loading expenses..."
                          : "No operating expenses match the current filter."}
                      </td>
                    </tr>
                  ) : (
                    expenses.map((exp) => (
                      <tr
                        key={exp.id}
                        className="border-b border-slate-100 align-top dark:border-slate-800"
                      >
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          <div>{exp.expenseNumber}</div>
                          {exp.description ? (
                            <p className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              {exp.description}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">{exp.branchCode}</td>
                        <td className="px-3 py-2">{exp.categoryName}</td>
                        <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                          {new Date(exp.incurredAt).toLocaleString()}
                        </td>
                        <td className="tabular-nums px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {formatMoneyDisplay(exp.amount, currencyScale, currency)}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${
                              exp.status === "POSTED"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {locale === "MY" ? localizeStatus(exp.status) : exp.status}
                          </span>
                          {exp.voidReason ? (
                            <p className="mt-1 text-xs text-slate-500">Void: {exp.voidReason}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          {exp.attachmentId ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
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
                            <span className="text-xs text-slate-400">None</span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {canWriteExpenses && exp.status === "POSTED" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setVoidTarget(exp);
                                setVoidReason("");
                              }}
                            >
                              Void
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>

            {meta && meta.totalPages > 1 ? (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {meta.page} of {meta.totalPages} ({meta.totalItems} entries)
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

      <div
        role="tabpanel"
        aria-labelledby="tab-categories"
        hidden={activeTab !== "categories"}
        className="space-y-6"
      >
        {canWriteExpenses ? (
          <Card>
            <CardHeader>
              <CardTitle>Create Expense Category</CardTitle>
              <CardDescription>
                Categorize recurring operating costs (e.g., Rent, Delivery Fuel, Store Supplies).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                method="post"
                onSubmit={handleCreateCategorySubmit}
                className="flex flex-wrap items-end gap-4"
              >
                <div className="min-w-60 flex-1 space-y-1.5">
                  <Label htmlFor="cat-name">Category Name</Label>
                  <Input
                    id="cat-name"
                    name="name"
                    minLength={2}
                    maxLength={120}
                    required
                    placeholder="Packaging & Courier"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                  />
                </div>
                <div className="min-w-60 flex-1 space-y-1.5">
                  <Label htmlFor="cat-name-secondary">{t.common.secondaryNameLabel}</Label>
                  <Input
                    id="cat-name-secondary"
                    name="nameSecondary"
                    maxLength={120}
                    className="font-myanmar"
                    placeholder={t.common.secondaryNamePlaceholder}
                    value={newCategoryNameSecondary}
                    onChange={(e) => setNewCategoryNameSecondary(e.target.value)}
                  />
                </div>
                <label htmlFor="cat-active" className="flex items-center gap-2 pb-2 text-sm">
                  <input
                    id="cat-active"
                    type="checkbox"
                    checked={newCategoryActive}
                    onChange={(e) => setNewCategoryActive(e.target.checked)}
                  />
                  Active
                </label>
                <Button type="submit" disabled={createCategoryMutation.isPending}>
                  {createCategoryMutation.isPending ? "Saving..." : "Add Category"}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle id="expense-categories-heading">Expense Categories</CardTitle>
              <CardDescription>
                Manage tenant-scoped expense classification categories.
              </CardDescription>
            </div>
            <label htmlFor="cat-include-archived" className="flex items-center gap-2 text-sm">
              <input
                id="cat-include-archived"
                type="checkbox"
                checked={includeArchivedCats}
                onChange={(e) => setIncludeArchivedCats(e.target.checked)}
              />
              Show archived
            </label>
          </CardHeader>
          <CardContent>
            <ResponsiveTableWrapper headingId="expense-categories-heading">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="px-3 py-2">Category Name</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Created</th>
                    {canWriteExpenses ? <th className="px-3 py-2">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                        No expense categories configured yet.
                      </td>
                    </tr>
                  ) : (
                    categories.map((cat) => {
                      const catLabel = formatBilingualName(cat.name, cat.nameSecondary);
                      return (
                        <tr
                          key={cat.id}
                          className="border-b border-slate-100 dark:border-slate-800"
                        >
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {editingCategory?.id === cat.id ? (
                              <div className="flex items-center gap-2">
                                <Label htmlFor={`edit-cat-${cat.id}`} className="sr-only">
                                  Category name
                                </Label>
                                <Input
                                  id={`edit-cat-${cat.id}`}
                                  value={editingCategoryName}
                                  minLength={2}
                                  maxLength={120}
                                  onChange={(e) => setEditingCategoryName(e.target.value)}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    editingCategoryName.trim().length < 2 ||
                                    updateCategoryMutation.isPending
                                  }
                                  onClick={() =>
                                    updateCategoryMutation.mutate({
                                      id: cat.id,
                                      name: editingCategoryName.trim(),
                                    })
                                  }
                                >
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
                              </div>
                            ) : (
                              <div>
                                <div>{catLabel.primary}</div>
                                {catLabel.secondary ? (
                                  <div className="font-myanmar text-xs font-normal text-slate-500 dark:text-slate-400">
                                    {catLabel.secondary}
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {cat.archivedAt ? "Archived" : cat.isActive ? "Active" : "Inactive"}
                          </td>
                          <td className="px-3 py-2 text-xs text-slate-500">
                            {new Date(cat.createdAt).toLocaleDateString()}
                          </td>
                          {canWriteExpenses ? (
                            <td className="px-3 py-2">
                              {!cat.archivedAt ? (
                                <div className="flex flex-wrap gap-2">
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
                                    variant="outline"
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
                                    variant="ghost"
                                    onClick={() =>
                                      updateCategoryMutation.mutate({
                                        id: cat.id,
                                        archive: true,
                                      })
                                    }
                                  >
                                    Archive
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400">Archived</span>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>

      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Expense ${voidTarget?.expenseNumber ?? ""}`}
        description="Voiding preserves the immutable audit trail and excludes the amount from active operating totals."
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">Void Reason (minimum 3 characters)</Label>
            <Input
              id="void-reason"
              name="reason"
              required
              minLength={3}
              maxLength={500}
              placeholder="Duplicate entry or wrong bill amount"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={voidReason.trim().length < 3 || voidExpenseMutation.isPending}
            >
              {voidExpenseMutation.isPending ? "Voiding..." : "Confirm Void"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(attachTarget)}
        onClose={() => setAttachTarget(null)}
        title={`Attach Receipt to ${attachTarget?.expenseNumber ?? ""}`}
        description="Upload a PNG, JPEG, or PDF bill/receipt verified with EXPENSE attachment purpose."
      >
        <form onSubmit={handleAttachSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="attach-existing-file">Receipt File</Label>
            <Input
              id="attach-existing-file"
              type="file"
              required
              accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
              onChange={(e) => setAttachModalFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAttachTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!attachModalFile || attachExistingMutation.isPending}>
              {attachExistingMutation.isPending ? "Uploading..." : "Upload & Attach"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
