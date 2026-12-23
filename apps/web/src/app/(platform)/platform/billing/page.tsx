"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock3,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import {
  PlatformCardHeader,
  PlatformHeroMoney,
  PlatformKpiBand,
  PlatformPageHeader,
  PlatformPaginationBar,
} from "@/features/platform/platform-ui";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useToast } from "@/providers/toast-provider";

type PlatformInvoiceDto = components["schemas"]["PlatformSubscriptionInvoiceDto"];
type PlatformPaymentDto = components["schemas"]["PlatformSubscriptionPaymentDto"];
type LifecycleSweepResponseDto = components["schemas"]["LifecycleSweepResponseDto"];
type InvoiceStatusFilter = "ALL" | "PENDING_VERIFICATION" | "OPEN" | "OVERDUE" | "PAID" | "VOID";
type PaymentMethodChoice = "KBZPAY" | "WAVEPAY" | "MMQR" | "BANK_TRANSFER" | "CASH" | "OTHER";
type BillingCycleChoice = "MONTHLY" | "ANNUAL";

function PlatformBillingContent() {
  const { t, locale } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialTenantId = searchParams.get("tenantId") ?? "";

  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [page, setPage] = useState(1);

  // Issue Invoice Modal State
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueTenantId, setIssueTenantId] = useState(initialTenantId);
  const [issuePlanCode, setIssuePlanCode] = useState("");
  const [issueCycle, setIssueCycle] = useState<BillingCycleChoice>("MONTHLY");
  const [issueAmount, setIssueAmount] = useState("");
  const [issueDueDays, setIssueDueDays] = useState("7");
  const [issueNotes, setIssueNotes] = useState("");
  const [shopSearch, setShopSearch] = useState("");
  const debouncedShopSearch = useDebouncedValue(shopSearch.trim(), 250);

  // Record Direct Payment Modal State
  const [recordInvoice, setRecordInvoice] = useState<PlatformInvoiceDto | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethodChoice>("KBZPAY");
  const [payRef, setPayRef] = useState("");
  const [payPayerName, setPayPayerName] = useState("");
  const [payPayerPhone, setPayPayerPhone] = useState("");
  const [payNote, setPayNote] = useState("");

  // Reject Payment Modal State
  const [rejectTarget, setRejectTarget] = useState<{
    readonly payment: PlatformPaymentDto;
    readonly invoiceNumber: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Void Invoice Modal State
  const [voidTarget, setVoidTarget] = useState<PlatformInvoiceDto | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Latest Lifecycle Sweep Result
  const [sweepResult, setSweepResult] = useState<LifecycleSweepResponseDto | null>(null);

  const invoicesQuery = useQuery({
    queryKey: ["platform-billing-invoices", initialTenantId, statusFilter, debouncedSearch, page],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/billing/invoices", {
        params: {
          query: {
            ...(initialTenantId ? { tenantId: initialTenantId } : {}),
            ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
            ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
            page,
            limit: 20,
            sortOrder: "desc",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingLoadError")));
      }
      return data;
    },
  });

  const pendingQueueQuery = useQuery({
    queryKey: ["platform-billing-pending-queue"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/billing/invoices", {
        params: {
          query: {
            status: "PENDING_VERIFICATION",
            page: 1,
            limit: 25,
            sortOrder: "asc",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingLoadError")));
      }
      return data;
    },
  });

  const tenantsQuery = useQuery({
    queryKey: ["platform-tenants-billing-select", debouncedShopSearch],
    enabled: issueOpen,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/tenants", {
        params: {
          query: {
            page: 1,
            limit: 20,
            sortOrder: "asc",
            ...(debouncedShopSearch ? { search: debouncedShopSearch } : {}),
          },
        },
      });
      if (error || !data) return [];
      return data.data;
    },
  });

  const selectedShopQuery = useQuery({
    queryKey: ["platform-tenant-billing-selected", issueTenantId],
    enabled: issueOpen && Boolean(issueTenantId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/tenants/{id}", {
        params: { path: { id: issueTenantId } },
      });
      if (error || !data) return null;
      return data;
    },
  });

  const shopOptions = (() => {
    const results = tenantsQuery.data ?? [];
    const selected = selectedShopQuery.data;
    if (selected && !results.some((shop) => shop.id === selected.id)) {
      return [selected, ...results];
    }
    return results;
  })();

  const plansQuery = useQuery({
    queryKey: ["platform-plans"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/plans");
      if (error || !data) return [];
      return data;
    },
  });

  function invalidateBillingQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["platform-billing-invoices"] });
    void queryClient.invalidateQueries({ queryKey: ["platform-billing-pending-queue"] });
    void queryClient.invalidateQueries({ queryKey: ["platform-overview"] });
    void queryClient.invalidateQueries({ queryKey: ["platform-tenants"] });
  }

  const issueMutation = useMutation({
    mutationFn: async () => {
      if (!issueTenantId) {
        throw new Error(t("platform.billingSelectShopRequired"));
      }
      const dueDaysNum = Number.parseInt(issueDueDays, 10);
      const { data, error } = await apiClient.POST("/api/v1/platform/billing/invoices", {
        body: {
          tenantId: issueTenantId,
          ...(issuePlanCode ? { planCode: issuePlanCode } : {}),
          billingCycle: issueCycle,
          ...(issueAmount.trim() ? { amount: issueAmount.trim() } : {}),
          dueDays: Number.isFinite(dueDaysNum) ? dueDaysNum : 7,
          ...(issueNotes.trim() ? { notes: issueNotes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingIssueError")));
      }
      return data;
    },
    onSuccess: (created) => {
      pushToast({
        title: t("platform.billingIssueSuccess", {
          invoiceNumber: created.invoiceNumber,
          shopName: created.tenantName,
        }),
        variant: "success",
      });
      setIssueOpen(false);
      setIssueAmount("");
      setIssueNotes("");
      invalidateBillingQueries();
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingIssueError"),
        variant: "error",
      });
    },
  });

  const confirmPaymentMutation = useMutation({
    mutationFn: async (paymentId: string) => {
      const { data, error } = await apiClient.POST(
        "/api/v1/platform/billing/payments/{id}/confirm",
        {
          params: { path: { id: paymentId } },
          body: {},
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingConfirmError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      pushToast({
        title: t("platform.billingConfirmSuccess", {
          invoiceNumber: updated.invoiceNumber,
          shopName: updated.tenantName,
        }),
        variant: "success",
      });
      invalidateBillingQueries();
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingConfirmError"),
        variant: "error",
      });
    },
  });

  const rejectPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!rejectTarget) return null;
      const { data, error } = await apiClient.POST(
        "/api/v1/platform/billing/payments/{id}/reject",
        {
          params: { path: { id: rejectTarget.payment.id } },
          body: { rejectionReason: rejectReason.trim() },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingRejectError")));
      }
      return data;
    },
    onSuccess: () => {
      pushToast({ title: t("platform.billingRejectSuccess"), variant: "success" });
      setRejectTarget(null);
      setRejectReason("");
      invalidateBillingQueries();
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingRejectError"),
        variant: "error",
      });
    },
  });

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!recordInvoice) return null;
      const { data, error } = await apiClient.POST(
        "/api/v1/platform/billing/invoices/{id}/payments",
        {
          params: { path: { id: recordInvoice.id } },
          body: {
            paymentMethod: payMethod,
            referenceNumber: payRef.trim(),
            ...(payPayerName.trim() ? { payerName: payPayerName.trim() } : {}),
            ...(payPayerPhone.trim() ? { payerPhone: payPayerPhone.trim() } : {}),
            ...(payNote.trim() ? { proofNote: payNote.trim() } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingRecordPaymentError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      if (updated) {
        pushToast({
          title: t("platform.billingConfirmSuccess", {
            invoiceNumber: updated.invoiceNumber,
            shopName: updated.tenantName,
          }),
          variant: "success",
        });
      }
      setRecordInvoice(null);
      setPayRef("");
      setPayPayerName("");
      setPayPayerPhone("");
      setPayNote("");
      invalidateBillingQueries();
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingRecordPaymentError"),
        variant: "error",
      });
    },
  });

  const voidInvoiceMutation = useMutation({
    mutationFn: async () => {
      if (!voidTarget) return null;
      const { data, error } = await apiClient.POST("/api/v1/platform/billing/invoices/{id}/void", {
        params: { path: { id: voidTarget.id } },
        body: { reason: voidReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingVoidError")));
      }
      return data;
    },
    onSuccess: () => {
      pushToast({ title: t("platform.billingVoidSuccess"), variant: "success" });
      setVoidTarget(null);
      setVoidReason("");
      invalidateBillingQueries();
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingVoidError"),
        variant: "error",
      });
    },
  });

  const sweepMutation = useMutation({
    mutationFn: async (dryRun: boolean) => {
      const { data, error } = await apiClient.POST("/api/v1/platform/billing/lifecycle/sweep", {
        body: { dryRun },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.billingSweepError")));
      }
      return data;
    },
    onSuccess: (res) => {
      setSweepResult(res);
      if (res.dryRun) {
        pushToast({
          title: t("platform.billingSweepPreviewToast", {
            pastDue: String(res.markedPastDueCount),
            suspended: String(res.suspendedCount),
          }),
          variant: "info",
        });
      } else {
        pushToast({
          title: t("platform.billingSweepAppliedToast", {
            pastDue: String(res.markedPastDueCount),
            suspended: String(res.suspendedCount),
          }),
          variant: "success",
        });
        invalidateBillingQueries();
      }
    },
    onError: (err) => {
      pushToast({
        title: err instanceof Error ? err.message : t("platform.billingSweepError"),
        variant: "error",
      });
    },
  });

  const summary = invoicesQuery.data?.summary;
  const invoices = invoicesQuery.data?.data ?? [];
  const meta = invoicesQuery.data?.meta;
  const pendingInvoices = pendingQueueQuery.data?.data ?? [];

  function handleIssueSubmit(e: FormEvent): void {
    e.preventDefault();
    issueMutation.mutate();
  }

  function handleRecordPaymentSubmit(e: FormEvent): void {
    e.preventDefault();
    recordPaymentMutation.mutate();
  }

  function handleRejectSubmit(e: FormEvent): void {
    e.preventDefault();
    rejectPaymentMutation.mutate();
  }

  function handleVoidSubmit(e: FormEvent): void {
    e.preventDefault();
    voidInvoiceMutation.mutate();
  }

  const pendingCount = summary?.pendingVerificationCount ?? 0;
  const overdueCount = summary?.overdueCount ?? 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      <PlatformPageHeader
        title={t("platform.billingPageTitle")}
        subtitle={t("platform.billingPageSubtitle")}
        actions={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={sweepMutation.isPending}
              onClick={() => sweepMutation.mutate(true)}
              data-testid="billing-sweep-dry-run-btn"
            >
              <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("platform.billingSweepPreviewBtn")}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={sweepMutation.isPending}
              onClick={() => sweepMutation.mutate(false)}
              data-testid="billing-sweep-run-btn"
            >
              <RefreshCw
                className={`size-3.5 shrink-0 ${sweepMutation.isPending ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{t("platform.billingSweepRunBtn")}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIssueOpen(true)}
              data-testid="billing-issue-invoice-btn"
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("platform.billingIssueInvoiceBtn")}</span>
            </Button>
          </>
        }
      />

      <PlatformKpiBand
        ariaLabel={t("platform.billingPageTitle")}
        items={[
          {
            id: "pending-proofs",
            label: t("platform.billingKpiPendingProofs"),
            value: (
              <span
                className={
                  pendingCount > 0 ? "text-[var(--status-warning-fg)] tabular-nums" : "tabular-nums"
                }
              >
                {pendingCount}
              </span>
            ),
            meta: <span>{t("platform.billingKpiPendingProofsDetail")}</span>,
          },
          {
            id: "open-invoices",
            label: t("platform.billingKpiOpenInvoices"),
            value: <span className="tabular-nums">{summary?.openCount ?? 0}</span>,
            meta: <span>{t("platform.billingKpiOpenInvoicesDetail")}</span>,
          },
          {
            id: "overdue-invoices",
            label: t("platform.billingKpiOverdueInvoices"),
            value: (
              <span
                className={
                  overdueCount > 0 ? "text-[var(--status-danger-fg)] tabular-nums" : "tabular-nums"
                }
              >
                {overdueCount}
              </span>
            ),
            meta: <span>{t("platform.billingKpiOverdueDetail")}</span>,
          },
          {
            id: "collected-30d",
            label: t("platform.billingKpiCollected30d"),
            value: (
              <PlatformHeroMoney amount={summary?.paidLast30DaysAmount ?? "0"} currency="MMK" />
            ),
            meta: <span>{t("platform.billingKpiCollected30dDetail")}</span>,
          },
        ]}
      />

      {sweepResult ? (
        <Alert
          variant={sweepResult.suspendedCount > 0 ? "destructive" : "warning"}
          data-testid="billing-sweep-result"
        >
          <ShieldAlert className="size-4" aria-hidden="true" />
          <AlertTitle>
            {sweepResult.dryRun
              ? t("platform.billingSweepResultDryRunTitle")
              : t("platform.billingSweepResultAppliedTitle")}
          </AlertTitle>
          <AlertDescription className="space-y-2">
            <p>
              {t("platform.billingSweepSummaryLine", {
                scanned: String(sweepResult.scannedSubscriptionsCount),
                pastDue: String(sweepResult.markedPastDueCount),
                suspended: String(sweepResult.suspendedCount),
                overdue: String(sweepResult.markedOverdueInvoicesCount),
              })}
            </p>
            {sweepResult.transitions.length > 0 ? (
              <ul className="erp-type-caption space-y-1">
                {sweepResult.transitions.map((item) => (
                  <li key={item.subscriptionId} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[var(--text-primary)]">
                      {item.tenantName}
                    </span>
                    <span className="font-mono text-[var(--text-muted)]">({item.domainCode})</span>
                    <StatusBadge status={item.previousStatus} size="sm" />
                    <span>→</span>
                    <StatusBadge status={item.nextStatus} size="sm" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="erp-type-caption">{t("platform.billingSweepNoChanges")}</p>
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      {pendingInvoices.length > 0 ? (
        <Card variant="worklist">
          <PlatformCardHeader
            titleId="pending-proofs-heading"
            title={t("platform.billingPendingQueueTitle")}
            description={t("platform.billingPendingQueueDesc")}
            action={
              <span className="erp-type-label inline-grid h-5 min-w-5.5 place-items-center rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-1.5 text-[var(--status-warning-fg)] tabular-nums">
                {pendingInvoices.length}
              </span>
            }
          />
          <ResponsiveTableWrapper
            headingId="pending-proofs-heading"
            mode="stack"
            flush
            className="erp-table-edge"
          >
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">{t("platform.billingColInvoice")}</th>
                  <th scope="col">{t("platform.colShopName")}</th>
                  <th scope="col" className="text-end">
                    {t("platform.billingColAmount")}
                  </th>
                  <th scope="col">{t("platform.billingColPaymentProof")}</th>
                  <th scope="col" className="text-end">
                    {t("table.actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pendingInvoices.map((inv) => {
                  const pendingPay = inv.payments.find((p) => p.status === "SUBMITTED");
                  if (!pendingPay) return null;
                  return (
                    <tr key={pendingPay.id} data-testid={`pending-proof-row-${inv.invoiceNumber}`}>
                      <td data-label={t("platform.billingColInvoice")} data-stack-primary>
                        <div className="grid gap-0.5">
                          <span className="erp-type-body-strong font-mono text-[var(--text-primary)]">
                            {inv.invoiceNumber}
                          </span>
                          <span className="erp-type-caption inline-flex flex-wrap items-center gap-1.5">
                            <span>{inv.planName}</span>
                            <StatusBadge status={inv.billingCycle} size="sm" />
                          </span>
                        </div>
                      </td>
                      <td data-label={t("platform.colShopName")}>
                        <div className="grid gap-0.5">
                          <Link
                            href={`/platform/tenants/${inv.tenantId}`}
                            className="erp-type-body-strong text-[var(--accent-interactive)] hover:underline"
                          >
                            {inv.tenantName}
                          </Link>
                          <span className="erp-type-caption font-mono">{inv.tenantDomainCode}</span>
                        </div>
                      </td>
                      <td
                        data-label={t("platform.billingColAmount")}
                        className="text-end font-semibold whitespace-nowrap tabular-nums"
                      >
                        {formatMoneyDisplay(
                          inv.amount,
                          inv.currency === "MMK" ? 0 : 2,
                          inv.currency,
                        )}
                      </td>
                      <td data-label={t("platform.billingColPaymentProof")}>
                        <div className="grid gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={pendingPay.paymentMethod} size="sm" />
                            <span className="erp-type-caption font-mono font-semibold text-[var(--text-primary)]">
                              {pendingPay.referenceNumber}
                            </span>
                          </div>
                          <span className="erp-type-caption">
                            {[pendingPay.payerName, pendingPay.payerPhone]
                              .filter(Boolean)
                              .join(" · ") ||
                              pendingPay.submittedByEmail ||
                              "—"}
                          </span>
                          {pendingPay.proofNote ? (
                            <span className="erp-type-caption text-[var(--text-secondary)]">
                              {pendingPay.proofNote}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td data-label={t("table.actions")} className="text-end">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={confirmPaymentMutation.isPending}
                            onClick={() => confirmPaymentMutation.mutate(pendingPay.id)}
                            data-testid={`confirm-payment-btn-${inv.invoiceNumber}`}
                          >
                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{t("platform.billingConfirmBtn")}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setRejectTarget({
                                payment: pendingPay,
                                invoiceNumber: inv.invoiceNumber,
                              });
                              setRejectReason("");
                            }}
                            data-testid={`reject-payment-btn-${inv.invoiceNumber}`}
                          >
                            <XCircle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{t("platform.billingRejectBtn")}</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </Card>
      ) : null}

      <Card variant="worklist">
        <PlatformCardHeader
          ruled
          titleId="platform-billing-invoices-heading"
          title={t("platform.billingInvoicesCardTitle")}
          description={t("platform.billingInvoicesCardDesc")}
        />
        <FilterToolbar
          embedded
          searchValue={searchInput}
          onSearchChange={(val) => {
            setSearchInput(val);
            setPage(1);
          }}
          searchLabel={t("platform.billingSearchPlaceholder")}
          searchPlaceholder={t("platform.billingSearchPlaceholder")}
          filters={
            <FilterDropdown<Exclude<InvoiceStatusFilter, "ALL"> | "">
              ariaLabel={t("platform.filterStatusLabel")}
              value={statusFilter === "ALL" ? "" : statusFilter}
              options={[
                { value: "", label: t("platform.allStatusesOption") },
                { value: "PENDING_VERIFICATION", label: t("status.PENDING_VERIFICATION") },
                { value: "OPEN", label: t("status.OPEN") },
                { value: "OVERDUE", label: t("status.OVERDUE") },
                { value: "PAID", label: t("status.PAID") },
                { value: "VOID", label: t("status.VOID") },
              ]}
              onChange={(next) => {
                setStatusFilter(next === "" ? "ALL" : next);
                setPage(1);
              }}
            />
          }
        />

        {invoicesQuery.isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={5} columns={7} />
          </div>
        ) : invoicesQuery.isError ? (
          <div className="p-4">
            <QueryErrorState
              error={invoicesQuery.error}
              fallbackMessage={t("platform.billingLoadError")}
              onRetry={() => void invoicesQuery.refetch()}
            />
          </div>
        ) : invoices.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<ReceiptText className="size-4" aria-hidden="true" />}
              title={t("platform.billingEmptyTitle")}
              description={t("platform.billingEmptyDesc")}
              actionLabel={t("platform.billingIssueInvoiceBtn")}
              onAction={() => setIssueOpen(true)}
            />
          </div>
        ) : (
          <>
            <ResponsiveTableWrapper
              headingId="platform-billing-invoices-heading"
              mode="stack"
              flush
              className="erp-table-edge"
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">{t("platform.billingColInvoice")}</th>
                    <th scope="col">{t("platform.colShopName")}</th>
                    <th scope="col" className="max-xl:hidden">
                      {t("platform.billingColPeriod")}
                    </th>
                    <th scope="col">{t("platform.billingColDueDate")}</th>
                    <th scope="col" className="text-end">
                      {t("platform.billingColAmount")}
                    </th>
                    <th scope="col">{t("table.status")}</th>
                    <th scope="col" className="text-end">
                      {t("table.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const latestPay = inv.payments[0];
                    const canRecordOrVoid = inv.status !== "PAID" && inv.status !== "VOID";
                    return (
                      <tr key={inv.id}>
                        <td data-label={t("platform.billingColInvoice")} data-stack-primary>
                          <div className="grid gap-0.5">
                            <span className="erp-type-body-strong font-mono whitespace-nowrap text-[var(--text-primary)]">
                              {inv.invoiceNumber}
                            </span>
                            <span className="erp-type-caption whitespace-nowrap">
                              {inv.planName} ({t(`status.${inv.billingCycle}` as never)})
                            </span>
                          </div>
                        </td>
                        <td data-label={t("platform.colShopName")}>
                          <div className="grid gap-0.5">
                            <Link
                              href={`/platform/tenants/${inv.tenantId}`}
                              className="erp-type-body-strong text-[var(--accent-interactive)] hover:underline"
                            >
                              {inv.tenantName}
                            </Link>
                            <span className="erp-type-caption font-mono">
                              {inv.tenantDomainCode}
                            </span>
                          </div>
                        </td>
                        <td
                          data-label={t("platform.billingColPeriod")}
                          className="erp-type-caption whitespace-nowrap text-[var(--text-secondary)] tabular-nums max-xl:hidden"
                        >
                          {formatDisplayDate(inv.periodStart, locale)} —{" "}
                          {formatDisplayDate(inv.periodEnd, locale)}
                        </td>
                        <td
                          data-label={t("platform.billingColDueDate")}
                          className="erp-type-caption whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                        >
                          {formatDisplayDate(inv.dueDate, locale)}
                        </td>
                        <td
                          data-label={t("platform.billingColAmount")}
                          className="text-end font-semibold whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(
                            inv.amount,
                            inv.currency === "MMK" ? 0 : 2,
                            inv.currency,
                          )}
                        </td>
                        <td data-label={t("table.status")}>
                          <div className="grid gap-1">
                            <div>
                              <StatusBadge status={inv.status} size="sm" />
                            </div>
                            {latestPay ? (
                              <span className="erp-type-caption font-mono">
                                {latestPay.paymentMethod}: {latestPay.referenceNumber}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t("table.actions")} className="text-end">
                          {canRecordOrVoid ? (
                            <div className="flex flex-wrap justify-end gap-1.5 xl:flex-nowrap">
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                className="whitespace-nowrap"
                                onClick={() => {
                                  setRecordInvoice(inv);
                                  setPayRef("");
                                  setPayPayerName("");
                                  setPayPayerPhone("");
                                  setPayNote("");
                                }}
                              >
                                {t("platform.billingRecordPaymentBtn")}
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                className="whitespace-nowrap"
                                onClick={() => {
                                  setVoidTarget(inv);
                                  setVoidReason("");
                                }}
                              >
                                {t("platform.billingVoidBtn")}
                              </Button>
                            </div>
                          ) : inv.paidAt ? (
                            <span className="erp-type-caption whitespace-nowrap tabular-nums">
                              {formatDisplayDateTime(inv.paidAt, locale)}
                            </span>
                          ) : (
                            <span className="erp-type-caption">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>

            {meta ? (
              <PlatformPaginationBar
                page={meta.page}
                totalPages={meta.totalPages}
                totalItems={meta.totalItems}
                onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => p + 1)}
              />
            ) : null}
          </>
        )}
      </Card>

      {/* Issue Invoice Dialog */}
      <ModalDialog
        open={issueOpen}
        onClose={() => setIssueOpen(false)}
        title={t("platform.billingIssueModalTitle")}
        description={t("platform.billingIssueModalDesc")}
        testId="issue-invoice-modal"
      >
        <form onSubmit={handleIssueSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="issue-tenant-search">{t("platform.billingShopLabel")}</Label>
            <Input
              id="issue-tenant-search"
              type="search"
              data-testid="issue-invoice-shop-search"
              placeholder={t("platform.billingShopSearchPlaceholder")}
              value={shopSearch}
              onChange={(e) => setShopSearch(e.target.value)}
              autoComplete="off"
            />
            <Select
              id="issue-tenant"
              aria-label={t("platform.billingShopLabel")}
              data-testid="issue-invoice-shop-select"
              value={issueTenantId}
              onChange={(e) => setIssueTenantId(e.target.value)}
              required
            >
              <option value="">{t("platform.billingSelectShopPlaceholder")}</option>
              {shopOptions.map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name} ({shop.domainCode})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="issue-plan">{t("platform.planLabel")}</Label>
              <Select
                id="issue-plan"
                value={issuePlanCode}
                onChange={(e) => setIssuePlanCode(e.target.value)}
              >
                <option value="">{t("platform.billingUseCurrentPlan")}</option>
                {(plansQuery.data ?? [])
                  .filter((p) => p.isActive)
                  .map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.name} ({formatMoneyDisplay(p.monthlyPrice, 0, "MMK")})
                    </option>
                  ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="issue-cycle">{t("platform.billingCycleLabel")}</Label>
              <Select
                id="issue-cycle"
                value={issueCycle}
                onChange={(e) => setIssueCycle(e.target.value as BillingCycleChoice)}
              >
                <option value="MONTHLY">{t("status.MONTHLY")}</option>
                <option value="ANNUAL">{t("status.ANNUAL")}</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="issue-amount">{t("platform.billingCustomAmountLabel")}</Label>
              <Input
                id="issue-amount"
                type="text"
                inputMode="decimal"
                placeholder={t("platform.billingAutoAmountPlaceholder")}
                value={issueAmount}
                onChange={(e) => setIssueAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="issue-due-days">{t("platform.billingDueDaysLabel")}</Label>
              <Input
                id="issue-due-days"
                type="number"
                min={0}
                max={90}
                value={issueDueDays}
                onChange={(e) => setIssueDueDays(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="issue-notes">{t("platform.billingNotesLabel")}</Label>
            <Input
              id="issue-notes"
              type="text"
              maxLength={500}
              value={issueNotes}
              onChange={(e) => setIssueNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIssueOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={issueMutation.isPending}
              data-testid="submit-issue-invoice-btn"
            >
              {issueMutation.isPending ? t("actions.saving") : t("platform.billingIssueInvoiceBtn")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Direct Offline Payment Dialog */}
      <ModalDialog
        open={Boolean(recordInvoice)}
        onClose={() => setRecordInvoice(null)}
        title={t("platform.billingRecordModalTitle")}
        description={
          recordInvoice
            ? t("platform.billingRecordModalDesc", {
                invoiceNumber: recordInvoice.invoiceNumber,
                amount: formatMoneyDisplay(
                  recordInvoice.amount,
                  recordInvoice.currency === "MMK" ? 0 : 2,
                  recordInvoice.currency,
                ),
              })
            : undefined
        }
      >
        <form onSubmit={handleRecordPaymentSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-method">{t("platform.billingMethodLabel")}</Label>
              <Select
                id="pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethodChoice)}
              >
                <option value="KBZPAY">{t("status.KBZPAY")}</option>
                <option value="WAVEPAY">{t("status.WAVEPAY")}</option>
                <option value="MMQR">{t("status.MMQR")}</option>
                <option value="BANK_TRANSFER">{t("status.BANK_TRANSFER")}</option>
                <option value="CASH">{t("status.CASH")}</option>
                <option value="OTHER">{t("status.OTHER")}</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-ref">{t("platform.billingRefLabel")}</Label>
              <Input
                id="pay-ref"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pay-name">{t("platform.billingPayerNameLabel")}</Label>
              <Input
                id="pay-name"
                type="text"
                maxLength={160}
                value={payPayerName}
                onChange={(e) => setPayPayerName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pay-phone">{t("platform.billingPayerPhoneLabel")}</Label>
              <Input
                id="pay-phone"
                type="text"
                maxLength={32}
                value={payPayerPhone}
                onChange={(e) => setPayPayerPhone(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-note">{t("platform.billingProofNoteLabel")}</Label>
            <Input
              id="pay-note"
              type="text"
              maxLength={500}
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRecordInvoice(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={recordPaymentMutation.isPending}>
              {recordPaymentMutation.isPending
                ? t("actions.saving")
                : t("platform.billingConfirmBtn")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Reject Payment Proof Dialog */}
      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={t("platform.billingRejectModalTitle")}
        description={
          rejectTarget
            ? t("platform.billingRejectModalDesc", { invoiceNumber: rejectTarget.invoiceNumber })
            : undefined
        }
      >
        <form onSubmit={handleRejectSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">{t("table.reason")}</Label>
            <Input
              id="reject-reason"
              type="text"
              required
              minLength={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={rejectPaymentMutation.isPending}>
              {t("platform.billingRejectBtn")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Void Invoice Dialog */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={t("platform.billingVoidModalTitle")}
        description={
          voidTarget
            ? t("platform.billingVoidModalDesc", { invoiceNumber: voidTarget.invoiceNumber })
            : undefined
        }
      >
        <form onSubmit={handleVoidSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="void-reason">{t("table.reason")}</Label>
            <Input
              id="void-reason"
              type="text"
              required
              minLength={3}
              maxLength={300}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidInvoiceMutation.isPending}>
              {t("platform.billingVoidBtn")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default function PlatformBillingPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} columns={6} />}>
      <PlatformBillingContent />
    </Suspense>
  );
}
