"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { PageHeader, TableSkeleton, UploadProgressBar } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  currentLocalDateTimeInputValue,
  uploadAndVerifyExpenseReceipt,
} from "@/features/expenses/expense-upload-helper";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type ExpensePayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";

function NewExpenseFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={2} label={t("actions.loading")} />;
}

export default function NewExpensePage() {
  return (
    <Suspense fallback={<NewExpenseFallback />}>
      <NewExpensePageContent />
    </Suspense>
  );
}

function NewExpensePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/expenses");
  const canWriteExpenses = hasPermission("expenses.write");
  const canReadBranches = hasPermission("branches.read");

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const { filterMethods: filterPaymentMethods, getMethodLabel } = useTenantPaymentMethods();
  const availablePayMethods = filterPaymentMethods([
    "CASH",
    "MMQR",
    "KPAY",
    "BANK_TRANSFER",
    "OTHER",
  ] as const);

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
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const submitLock = useSubmitLock();

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canWriteExpenses && canReadBranches,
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
    queryKey: ["expense-categories", { includeArchived: false }],
    enabled: canWriteExpenses,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expense-categories", {
        params: {
          query: {
            page: 1,
            limit: 100,
            sortOrder: "asc",
            includeArchived: false,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadExpenseCategories")));
      }
      return data.data;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const activeCategories = (categoriesQuery.data ?? []).filter((c) => !c.archivedAt && c.isActive);
  const effectiveBranchId =
    branchId || session?.branchId || branches.find((b) => b.isDefault)?.id || branches[0]?.id || "";
  const effectiveCategoryId = categoryId || activeCategories[0]?.id || "";

  const uploadNewReceiptMutation = useMutation({
    mutationFn: (file: File) => {
      setUploadProgress(0);
      return uploadAndVerifyExpenseReceipt(file, t, {
        onProgress: setUploadProgress,
      });
    },
    onSuccess: (verified) => {
      setVerifiedAttachment(verified);
      setFeedbackError(null);
      pushToast({
        title: t("expenses.verifiedReceiptToast", { filename: verified.filename }),
        variant: "success",
      });
    },
    onError: (err) => {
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
      const effectivePayMethod = availablePayMethods.includes(paymentMethod)
        ? paymentMethod
        : "CASH";
      const body = {
        branchId: effectiveBranchId,
        categoryId: effectiveCategoryId,
        paymentMethod: effectivePayMethod,
        amount: amount.trim(),
        incurredAt: parsedDate.toISOString(),
        description: description.trim() || undefined,
        attachmentId: verifiedAttachment?.id,
      };
      const { data, error } = await apiClient.POST("/api/v1/expenses", {
        params: {
          header: { [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("create-expense", body) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.recordExpenseApiError")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.reset("create-expense");
      setFeedbackError(null);
      pushToast({
        title: t("expenses.recordedExpenseToast", {
          expenseNumber: created.expenseNumber,
          amount: formatMoneyDisplay(created.amount, currencyScale, currency),
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
      void queryClient.invalidateQueries({ queryKey: ["executive-dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      router.push(returnTo);
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("expenses.recordExpenseError"));
    },
  });

  const breadcrumbs = [
    { label: t("pages.expenses.title"), href: returnTo },
    { label: t("detailNav.newExpense") },
  ];

  if (!canWriteExpenses) {
    return (
      <div className="space-y-3" data-testid="expenses-record-page">
        <PageHeader
          compact
          eyebrow={t("domains.finance")}
          title={t("detailNav.newExpense")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.expenses.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="expenses.write" />
      </div>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    triggerLockedMutation(submitLock, createExpenseMutation.isPending, (release) => {
      createExpenseMutation.mutate(undefined, { onSettled: release });
    });
  }

  return (
    <div className="space-y-3" data-testid="expenses-record-page">
      <PageHeader
        compact
        eyebrow={t("domains.finance")}
        title={t("expenses.recordDrawerTitle")}
        subtitle={t("expenses.recordDrawerDesc")}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.expenses.title") })}
        breadcrumbs={breadcrumbs}
      />

      <Card variant="form" className="max-w-3xl">
        <CardHeader>
          <CardTitle>{t("expenses.recordDrawerTitle")}</CardTitle>
          <CardDescription>{t("expenses.recordDrawerDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            id="expenses-record-form"
            onSubmit={handleSubmit}
            className="grid gap-3.5 sm:grid-cols-2"
          >
            {feedbackError ? (
              <Alert variant="destructive" role="alert" className="sm:col-span-2">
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
              {!categoriesQuery.isLoading && activeCategories.length === 0 ? (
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
                value={availablePayMethods.includes(paymentMethod) ? paymentMethod : "CASH"}
                onChange={(event) => setPaymentMethod(event.target.value as ExpensePayMethod)}
              >
                {availablePayMethods.map((method) => (
                  <option key={method} value={method}>
                    {getMethodLabel(method)}
                  </option>
                ))}
              </Select>
              {(availablePayMethods.includes(paymentMethod) ? paymentMethod : "CASH") === "CASH" ? (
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
              {uploadNewReceiptMutation.isPending ? (
                <UploadProgressBar
                  percent={uploadProgress}
                  label={t("actions.uploadingProgress", { percent: uploadProgress })}
                  testId="expense-receipt-upload-progress"
                />
              ) : null}
              {verifiedAttachment ? (
                <p className="erp-type-helper-text font-medium text-[var(--status-success-fg)]">
                  {t("expenses.verifiedReceiptToast", { filename: verifiedAttachment.filename })}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-3 sm:col-span-2">
              <Button asChild type="button" variant="outline" size="sm">
                <Link href={returnTo}>{t("common.cancel")}</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid="expenses-record-submit"
                disabled={createExpenseMutation.isPending}
              >
                {createExpenseMutation.isPending
                  ? t("actions.recording")
                  : t("actions.recordExpense")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
