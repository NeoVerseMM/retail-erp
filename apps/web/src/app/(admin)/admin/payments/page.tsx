"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { CreditCard, Receipt } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ReceiptPrintDialog } from "@/components/receipt-print-dialog";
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
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type PaymentItem = components["schemas"]["PaymentItemDto"];
type PayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";
type TabMode = "payments" | "receipts";

function isPositiveAmount(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  try {
    return compareDecimal(trimmed, "0") > 0;
  } catch {
    return false;
  }
}

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReadReceipts = hasPermission("receipts.read");
  const canWritePayment = hasPermission("payments.write");
  const canVoid = hasPermission("invoices.void");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadInvoices = hasPermission("invoices.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [activeTab, setActiveTab] = useState<TabMode>("payments");
  const [searchTerm, setSearchTerm] = useState("");

  // Record Payment form
  const [payBranchId, setPayBranchId] = useState("");
  const [payCustomerId, setPayCustomerId] = useState("");
  const [payMethod, setPayMethod] = useState<PayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [allocByInvoice, setAllocByInvoice] = useState<Record<string, string>>({});

  // Allocate unallocated payment dialog
  const [allocateTarget, setAllocateTarget] = useState<PaymentItem | null>(null);
  const [extraAllocByInvoice, setExtraAllocByInvoice] = useState<Record<string, string>>({});

  // Reverse confirmation dialog
  const [reverseTarget, setReverseTarget] = useState<PaymentItem | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  // Printable Receipt dialog
  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canReadReceipts && canReadBranches,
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

  const customersQuery = useQuery({
    queryKey: ["customers-payment-options"],
    enabled: canReadReceipts && canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data.data;
    },
  });

  const branches = branchesQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const effectiveBranchId =
    payBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
  const effectiveCustomerId =
    payCustomerId || customers.find((c) => !c.isWalkIn)?.id || customers[0]?.id || "";
  const selectedCustomer = customers.find((c) => c.id === effectiveCustomerId);

  const loyaltyAccountQuery = useQuery({
    queryKey: ["loyalty-account", effectiveCustomerId],
    enabled:
      canReadReceipts &&
      canReadCustomers &&
      Boolean(effectiveCustomerId) &&
      !selectedCustomer?.isWalkIn,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/loyalty/accounts/{customerId}", {
        params: { path: { customerId: effectiveCustomerId }, query: { page: 1, limit: 5 } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const openInvoicesQuery = useQuery({
    queryKey: ["customer-open-invoices", effectiveCustomerId],
    enabled: canReadReceipts && canReadInvoices && canWritePayment && Boolean(effectiveCustomerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            customerId: effectiveCustomerId,
            unpaidOnly: true,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customer open invoices."));
      }
      return data.data;
    },
  });

  const allocateInvoicesQuery = useQuery({
    queryKey: ["allocate-target-invoices", allocateTarget?.customerId],
    enabled: canReadReceipts && canReadInvoices && Boolean(allocateTarget),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            customerId: allocateTarget!.customerId,
            unpaidOnly: true,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load open invoices."));
      }
      return data.data;
    },
  });

  const paymentsQuery = useQuery({
    queryKey: ["payments", searchTerm],
    enabled: canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/payments", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load payments."));
      }
      return data;
    },
  });

  const receiptsQuery = useQuery({
    queryKey: ["receipts", searchTerm],
    enabled: canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/receipts", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load receipts."));
      }
      return data;
    },
  });

  const createPaymentMutation = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(allocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => isPositiveAmount(entry.amount));

      const { data, error } = await apiClient.POST("/api/v1/payments", {
        params: { header: { "Idempotency-Key": crypto.randomUUID() } },
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          paymentMethod: payMethod,
          amount: payAmount.trim(),
          referenceNo: payReference.trim() || null,
          notes: payNotes.trim() || null,
          ...(allocations.length > 0 ? { allocations } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to record customer payment."));
      }
      return data;
    },
    onSuccess: (created) => {
      setPayAmount("");
      setPayReference("");
      setPayNotes("");
      setAllocByInvoice({});
      setFeedbackError(null);
      const message = `Recorded ${created.paymentNumber} (Receipt ${created.receiptNumber ?? "issued"}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      if (created.receiptId) {
        setPrintReceiptId(created.receiptId);
      }
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-open-invoices"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to record payment.");
    },
  });

  const allocateMutation = useMutation({
    mutationFn: async () => {
      if (!allocateTarget) {
        throw new Error("No payment selected.");
      }
      const allocations = Object.entries(extraAllocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => isPositiveAmount(entry.amount));

      if (allocations.length === 0) {
        throw new Error("Enter an allocation amount for at least one invoice.");
      }

      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/allocate", {
        params: {
          path: { id: allocateTarget.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: { allocations },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to allocate payment."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setAllocateTarget(null);
      setExtraAllocByInvoice({});
      setFeedbackError(null);
      const message = `Allocated ${updated.paymentNumber}. Remaining unallocated: ${formatMoneyDisplay(
        updated.unallocatedAmount,
        currencyScale,
        currency,
      )}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-open-invoices"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Allocation failed.");
    },
  });

  const reverseMutation = useMutation({
    mutationFn: async () => {
      if (!reverseTarget) {
        throw new Error("No payment selected.");
      }
      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/reverse", {
        params: {
          path: { id: reverseTarget.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: { reason: reverseReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to reverse payment."));
      }
      return data;
    },
    onSuccess: (reversed) => {
      setReverseTarget(null);
      setReverseReason("");
      setFeedbackError(null);
      const message = `Reversed ${reversed.paymentNumber} and reopened allocated invoices.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-open-invoices"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Reversal failed.");
    },
  });

  function handleRecordPaymentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveCustomerId || !payAmount.trim()) {
      setFeedbackError("Branch, customer, and payment amount are required.");
      return;
    }
    createPaymentMutation.mutate();
  }

  if (!canReadReceipts) {
    return <PermissionDeniedAlert permission="receipts.read" />;
  }

  const openInvoices = openInvoicesQuery.data ?? [];
  const allocateInvoices = allocateInvoicesQuery.data ?? [];
  const payments = paymentsQuery.data?.data ?? [];
  const receipts = receiptsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.sales}
        title={t.pages.payments.title}
        subtitle={t.pages.payments.subtitle}
        actions={
          <div
            role="tablist"
            aria-label="Payment and receipt tabs"
            className="flex items-center rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "payments"}
              onClick={() => setActiveTab("payments")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === "payments"
                  ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <CreditCard className="size-3.5" aria-hidden="true" />
              <span>Payments</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "receipts"}
              onClick={() => setActiveTab("receipts")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === "receipts"
                  ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Receipt className="size-3.5" aria-hidden="true" />
              <span>Receipts</span>
            </button>
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Payment error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {activeTab === "payments" ? (
        <div className="space-y-5">
          {canWritePayment ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Record Customer Payment</CardTitle>
                <CardDescription>
                  Collect cash, bank transfer, card, store credit notes, or loyalty points and
                  allocate against open invoices.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRecordPaymentSubmit} className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-branch">Branch</Label>
                      <select
                        id="pay-branch"
                        className={SELECT_FIELD_CLASSNAME}
                        value={effectiveBranchId}
                        onChange={(event) => setPayBranchId(event.target.value)}
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code} — {b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-customer">Payment Customer</Label>
                      <select
                        id="pay-customer"
                        className={SELECT_FIELD_CLASSNAME}
                        value={effectiveCustomerId}
                        onChange={(event) => {
                          setPayCustomerId(event.target.value);
                          setAllocByInvoice({});
                        }}
                      >
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-method">Payment method</Label>
                      <select
                        id="pay-method"
                        className={SELECT_FIELD_CLASSNAME}
                        value={payMethod}
                        onChange={(event) => setPayMethod(event.target.value as PayMethod)}
                      >
                        <option value="CASH">{localizeStatus("CASH")}</option>
                        <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                        <option value="CARD">{localizeStatus("CARD")}</option>
                        <option value="CREDIT_NOTE">{localizeStatus("CREDIT_NOTE")}</option>
                        <option value="LOYALTY">{localizeStatus("LOYALTY")}</option>
                        <option value="OTHER">{localizeStatus("OTHER")}</option>
                      </select>
                      {selectedCustomer && !selectedCustomer.isWalkIn ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {loyaltyAccountQuery.data?.programActive
                            ? `Loyalty balance: ${loyaltyAccountQuery.data.currentBalance} pts`
                            : "Standard credit/AR settlement"}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-amount">Payment amount ({currency})</Label>
                      <Input
                        id="pay-amount"
                        inputMode="decimal"
                        placeholder="50000"
                        value={payAmount}
                        onChange={(event) => setPayAmount(event.target.value)}
                        className="font-mono tabular-nums"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-ref">Reference no (optional)</Label>
                      <Input
                        id="pay-ref"
                        placeholder="KBZ-88421"
                        value={payReference}
                        onChange={(event) => setPayReference(event.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-notes">Payment notes (optional)</Label>
                      <Input
                        id="pay-notes"
                        placeholder="Monthly AR settlement"
                        value={payNotes}
                        onChange={(event) => setPayNotes(event.target.value)}
                      />
                    </div>
                  </div>

                  {openInvoices.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
                      <p className="mb-2.5 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                        Open Invoices for Allocation
                      </p>
                      <div className="space-y-2">
                        {openInvoices.map((inv) => (
                          <div
                            key={inv.id}
                            className="grid items-center gap-2 text-xs sm:grid-cols-3"
                          >
                            <div className="sm:col-span-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {inv.invoiceNumber ?? inv.id}
                              </span>{" "}
                              — Outstanding:{" "}
                              <span className="font-mono font-medium tabular-nums">
                                {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                              </span>
                            </div>
                            <Input
                              aria-label={`Allocate to ${inv.invoiceNumber ?? inv.id}`}
                              inputMode="decimal"
                              placeholder="0"
                              value={allocByInvoice[inv.id] ?? ""}
                              onChange={(event) =>
                                setAllocByInvoice((prev) => ({
                                  ...prev,
                                  [inv.id]: event.target.value,
                                }))
                              }
                              className="font-mono tabular-nums"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <Button type="submit" disabled={createPaymentMutation.isPending}>
                    {createPaymentMutation.isPending ? "Recording..." : "Record Payment"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <FilterToolbar
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="payments-search"
            searchLabel="Search payments or receipts"
            searchPlaceholder="Payment #, receipt #, or customer..."
            summaryText={`${payments.length} payments`}
          />

          <Card>
            <CardHeader>
              <CardTitle id="payments-table-heading" className="text-base">
                Customer Payment Ledger
              </CardTitle>
              <CardDescription>
                Posted payments generate printable receipts and update invoice balances in real
                time.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {paymentsQuery.isLoading ? (
                <TableSkeleton rows={5} columns={7} label={t.actions.loading} />
              ) : payments.length === 0 ? (
                <EmptyState title={t.emptyStates.noRecords} />
              ) : (
                <ResponsiveTableWrapper headingId="payments-table-heading" mode="scroll">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Payment #</th>
                        <th>{t.table.customer}</th>
                        <th>{t.table.method}</th>
                        <th>{t.table.amount}</th>
                        <th>Unallocated</th>
                        <th>{t.table.status}</th>
                        <th>{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td
                            data-label="Payment #"
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {p.paymentNumber}
                          </td>
                          <td data-label={t.table.customer} className="text-xs">
                            {p.customerName}
                          </td>
                          <td data-label={t.table.method} className="text-xs whitespace-nowrap">
                            {localizeStatus(p.paymentMethod)}
                          </td>
                          <td
                            data-label={t.table.amount}
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(p.amount, currencyScale, currency)}
                          </td>
                          <td
                            data-label="Unallocated"
                            className="font-mono text-xs font-semibold whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(p.unallocatedAmount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge status={p.status} label={localizeStatus(p.status)} />
                          </td>
                          <td data-label={t.table.actions}>
                            <div className="flex flex-wrap gap-1.5">
                              {p.receiptId ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setPrintReceiptId(p.receiptId ?? null)}
                                >
                                  Receipt
                                </Button>
                              ) : null}
                              {p.status === "POSTED" &&
                              compareDecimal(p.unallocatedAmount, "0") > 0 &&
                              canWritePayment ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setAllocateTarget(p);
                                    setExtraAllocByInvoice({});
                                  }}
                                >
                                  Allocate
                                </Button>
                              ) : null}
                              {p.status === "POSTED" && canVoid ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => {
                                    setReverseTarget(p);
                                    setReverseReason("");
                                  }}
                                >
                                  Reverse
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <FilterToolbar
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="receipts-search"
            searchLabel="Search receipts"
            searchPlaceholder="Receipt #, payment #, or customer..."
            summaryText={`${receipts.length} receipts`}
          />

          <Card>
            <CardHeader>
              <CardTitle id="receipts-table-heading" className="text-base">
                Issued Receipts
              </CardTitle>
              <CardDescription>
                Open any receipt to preview or print the thermal/A4 receipt layout.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {receiptsQuery.isLoading ? (
                <TableSkeleton rows={5} columns={7} label={t.actions.loading} />
              ) : receipts.length === 0 ? (
                <EmptyState title={t.emptyStates.noRecords} />
              ) : (
                <ResponsiveTableWrapper headingId="receipts-table-heading" mode="scroll">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Receipt #</th>
                        <th>Payment #</th>
                        <th>{t.table.customer}</th>
                        <th>{t.table.method}</th>
                        <th>{t.table.amount}</th>
                        <th>Issued At</th>
                        <th>{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipts.map((rcp) => (
                        <tr key={rcp.id}>
                          <td
                            data-label="Receipt #"
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {rcp.receiptNumber}
                          </td>
                          <td
                            data-label="Payment #"
                            className="font-mono text-xs whitespace-nowrap"
                          >
                            {rcp.paymentNumber}
                          </td>
                          <td data-label={t.table.customer} className="text-xs">
                            {rcp.customerName}
                          </td>
                          <td data-label={t.table.method} className="text-xs whitespace-nowrap">
                            {localizeStatus(rcp.paymentMethod)}
                          </td>
                          <td
                            data-label={t.table.amount}
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(rcp.amount, currencyScale, currency)}
                          </td>
                          <td
                            data-label="Issued At"
                            className="text-xs whitespace-nowrap text-slate-600 dark:text-slate-300"
                          >
                            {new Date(rcp.issuedAt).toLocaleString()}
                          </td>
                          <td data-label={t.table.actions}>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setPrintReceiptId(rcp.id)}
                            >
                              Print / View
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Allocate Unallocated Payment Modal */}
      <ModalDialog
        open={Boolean(allocateTarget)}
        onClose={() => setAllocateTarget(null)}
        title={`Allocate ${allocateTarget?.paymentNumber ?? ""}`}
        description={
          allocateTarget
            ? `Unallocated balance: ${formatMoneyDisplay(
                allocateTarget.unallocatedAmount,
                currencyScale,
                currency,
              )}`
            : undefined
        }
      >
        {allocateInvoicesQuery.isLoading ? (
          <TableSkeleton rows={3} columns={2} label={t.actions.loading} />
        ) : allocateInvoices.length === 0 ? (
          <EmptyState title="No open invoices for this customer." />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              allocateMutation.mutate();
            }}
          >
            <div className="space-y-2">
              {allocateInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="grid items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs sm:grid-cols-3 dark:border-slate-700 dark:bg-slate-950"
                >
                  <div className="sm:col-span-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {inv.invoiceNumber ?? inv.id}
                    </span>{" "}
                    (Open: {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)})
                  </div>
                  <Input
                    aria-label={`Apply amount to ${inv.invoiceNumber ?? inv.id}`}
                    inputMode="decimal"
                    placeholder="0"
                    value={extraAllocByInvoice[inv.id] ?? ""}
                    onChange={(event) =>
                      setExtraAllocByInvoice((prev) => ({
                        ...prev,
                        [inv.id]: event.target.value,
                      }))
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAllocateTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={allocateMutation.isPending}>
                {allocateMutation.isPending ? "Allocating..." : "Apply Allocation"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Reverse Payment Modal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={`Reverse Payment ${reverseTarget?.paymentNumber ?? ""}`}
        description="Reversing creates a compensating ledger reversal and reopens allocated invoices."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            reverseMutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="reverse-payment-reason">Reversal reason</Label>
            <Input
              id="reverse-payment-reason"
              placeholder="Duplicate transfer entry"
              value={reverseReason}
              onChange={(event) => setReverseReason(event.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReverseTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={reverseMutation.isPending}>
              {reverseMutation.isPending ? "Reversing..." : "Confirm Reverse"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ReceiptPrintDialog
        receiptId={printReceiptId}
        open={Boolean(printReceiptId)}
        onClose={() => setPrintReceiptId(null)}
      />
    </div>
  );
}
