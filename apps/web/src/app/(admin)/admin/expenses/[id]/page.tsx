"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { uploadAndVerifyExpenseReceipt } from "@/features/expenses/expense-upload-helper";
import { useI18n } from "@/i18n/i18n-provider";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { isSafeDownloadUrl } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

function ExpenseDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function ExpenseDetailPage() {
  return (
    <Suspense fallback={<ExpenseDetailFallback />}>
      <ExpenseDetailContent />
    </Suspense>
  );
}

function ExpenseDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { getMethodLabel } = useTenantPaymentMethods();
  const { pushToast } = useToast();

  const rawId = params?.id;
  const expenseId = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/expenses");

  const canWriteExpenses = hasPermission("expenses.write");
  const canReadReports = hasPermission("reports.read");
  const canViewExpenses = canWriteExpenses || canReadReports;

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [attachModalFile, setAttachModalFile] = useState<File | null>(null);

  const expenseQuery = useQuery({
    queryKey: ["expense-detail", expenseId],
    enabled: canViewExpenses && Boolean(expenseId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expenses/{id}", {
        params: { path: { id: expenseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("expenses.loadExpensesError")));
      }
      return data;
    },
  });

  const voidExpenseMutation = useMutation({
    mutationFn: async (reason: string) => {
      const { data, error } = await apiClient.POST("/api/v1/expenses/{id}/void", {
        params: {
          path: { id: expenseId },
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
      setVoidModalOpen(false);
      setVoidReason("");
      setFeedbackError(null);
      pushToast({
        title: t("expenses.voidedExpenseToast", { expenseNumber: voided.expenseNumber }),
        variant: "info",
      });
      void expenseQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("expenses.voidExpenseError"));
    },
  });

  const attachReceiptMutation = useMutation({
    mutationFn: async (file: File) => {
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
      setAttachModalOpen(false);
      setAttachModalFile(null);
      setFeedbackError(null);
      pushToast({
        title: t("expenses.attachedReceiptToast", {
          filename: updated.attachmentFilename ?? "",
          expenseNumber: updated.expenseNumber,
        }),
        variant: "success",
      });
      void expenseQuery.refetch();
      void queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("expenses.attachReceiptError"));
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
    if (!isSafeDownloadUrl(url)) {
      setFeedbackError(t("expenses.downloadReceiptError"));
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const expense = expenseQuery.data;
  const breadcrumbs = [
    { label: t("pages.expenses.title"), href: returnTo },
    { label: expense ? expense.expenseNumber : t("detailNav.expenseDetails") },
  ];

  if (!canViewExpenses) {
    return (
      <div className="space-y-3" data-testid="expense-detail-page">
        <PageHeader
          compact
          eyebrow={t("domains.finance")}
          title={t("detailNav.expenseDetails")}
          backHref={returnTo}
          backLabel={t("detailNav.backToModule", { module: t("pages.expenses.title") })}
          breadcrumbs={breadcrumbs}
        />
        <PermissionDeniedAlert permission="expenses.write or reports.read" />
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="expense-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.finance")}
        title={expense ? expense.expenseNumber : t("detailNav.expenseDetails")}
        subtitle={expense ? `${expense.categoryName} · ${expense.branchCode}` : undefined}
        badge={expense ? <StatusBadge status={expense.status} size="md" /> : undefined}
        backHref={returnTo}
        backLabel={t("detailNav.backToModule", { module: t("pages.expenses.title") })}
        breadcrumbs={breadcrumbs}
        actions={
          expense && canWriteExpenses && expense.status === "POSTED" ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              data-testid="expense-detail-void-button"
              onClick={() => {
                setFeedbackError(null);
                setVoidReason("");
                setVoidModalOpen(true);
              }}
            >
              {t("actions.voidAction")}
            </Button>
          ) : undefined
        }
      />

      {feedbackError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("expenses.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {expenseQuery.isLoading ? (
        <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />
      ) : expenseQuery.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("expenses.loadFailedTitle")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{expenseQuery.error.message}</p>
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !expense ? (
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm" variant="outline">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{t("detailNav.overview")}</CardTitle>
                <span className="erp-type-financial-amount">
                  {formatMoneyDisplay(expense.amount, currencyScale, currency)}
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <DetailSummaryGrid>
                <DetailField
                  label={t("expenses.colExpenseNumber")}
                  value={expense.expenseNumber}
                  mono
                />
                <DetailField
                  label={t("table.branch")}
                  value={`${expense.branchCode} — ${expense.branchName}`}
                />
                <DetailField label={t("table.category")} value={expense.categoryName} />
                <DetailField
                  label={t("table.method")}
                  value={getMethodLabel(expense.paymentMethod ?? "CASH")}
                />
                <DetailField
                  label={t("expenses.colIncurredAt")}
                  value={formatDisplayDateTime(expense.incurredAt, locale)}
                />
                <DetailField
                  label={t("table.status")}
                  value={<StatusBadge status={expense.status} />}
                />
                <DetailField
                  label={t("common.descriptionOptional")}
                  value={expense.description || "—"}
                  fullWidth
                />
                {expense.voidReason ? (
                  <DetailField
                    label={t("expenses.voidReasonLabel")}
                    value={
                      <span className="font-medium text-[var(--status-danger-fg)]">
                        {expense.voidReason}
                      </span>
                    }
                    fullWidth
                  />
                ) : null}
                <DetailField label={t("detailNav.recordId")} value={expense.id} mono fullWidth />
              </DetailSummaryGrid>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4">
            <CardHeader className="pb-2">
              <CardTitle>{t("detailNav.attachments")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {expense.attachmentId ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge status="ACTIVE" label={t("common.attached")} />
                    <span className="erp-type-caption break-all">
                      {expense.attachmentFilename ?? t("expenses.receiptFallbackName")}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (expense.attachmentId) {
                        void handleDownloadReceipt(expense.attachmentId);
                      }
                    }}
                  >
                    {t("expenses.downloadReceiptButton", {
                      filename: expense.attachmentFilename ?? t("expenses.receiptFallbackName"),
                    })}
                  </Button>
                </>
              ) : (
                <>
                  <p className="erp-type-body text-[var(--text-secondary)]">
                    {t("detailNav.noAttachments")}
                  </p>
                  {canWriteExpenses && expense.status === "POSTED" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="expense-detail-attach-button"
                      onClick={() => {
                        setFeedbackError(null);
                        setAttachModalFile(null);
                        setAttachModalOpen(true);
                      }}
                    >
                      {t("expenses.missingAttachReceipt")}
                    </Button>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <ModalDialog
        open={voidModalOpen}
        onClose={() => setVoidModalOpen(false)}
        title={t("expenses.voidModalTitle", {
          expenseNumber: expense?.expenseNumber ?? "",
        })}
        description={t("expenses.voidModalDesc")}
        testId="expense-void-modal"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            voidExpenseMutation.mutate(voidReason);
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
            <Button type="button" variant="ghost" onClick={() => setVoidModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidExpenseMutation.isPending}>
              {voidExpenseMutation.isPending ? t("actions.voiding") : t("actions.confirmVoid")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={attachModalOpen}
        onClose={() => setAttachModalOpen(false)}
        title={t("expenses.attachModalTitle", {
          expenseNumber: expense?.expenseNumber ?? "",
        })}
        description={t("expenses.attachModalDesc")}
        testId="expense-attach-modal"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (attachModalFile) {
              attachReceiptMutation.mutate(attachModalFile);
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
            <Button type="button" variant="ghost" onClick={() => setAttachModalOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!attachModalFile || attachReceiptMutation.isPending}>
              {attachReceiptMutation.isPending
                ? t("expenses.attaching")
                : t("expenses.uploadAttachButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
