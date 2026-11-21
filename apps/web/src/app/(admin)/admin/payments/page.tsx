"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { ReceiptPrintDialog } from "@/components/receipt-print-dialog";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type PaymentItem = components["schemas"]["PaymentItemDto"];
type PayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";
type TabMode = "payments" | "receipts";

export default function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, locale, localizeStatus } = useI18n();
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
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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

  const paymentLoyaltyQuery = useQuery({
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

  const targetCustomerOpenInvoicesQuery = useQuery({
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
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Failed to load payments."));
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
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Failed to load receipts."));
      return data;
    },
  });

  const createPaymentMutation = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(allocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => entry.amount.length > 0 && Number(entry.amount) > 0);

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
      setFeedbackSuccess(
        `Recorded ${created.paymentNumber} (Receipt ${created.receiptNumber ?? "issued"}).`,
      );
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
      if (!allocateTarget) throw new Error("No payment selected.");
      const allocations = Object.entries(extraAllocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => entry.amount.length > 0 && Number(entry.amount) > 0);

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
      setFeedbackSuccess(
        `Allocated ${updated.paymentNumber}. Remaining unallocated: ${formatMoneyDisplay(
          updated.unallocatedAmount,
          currencyScale,
          currency,
        )}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to allocate payment.");
    },
  });

  const reverseMutation = useMutation({
    mutationFn: async () => {
      if (!reverseTarget) throw new Error("No payment selected.");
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
      setFeedbackSuccess(`Reversed payment ${reversed.paymentNumber}.`);
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to reverse payment.");
    },
  });

  function handleRecordPaymentSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    createPaymentMutation.mutate();
  }

  if (!canReadReceipts) {
    return <PermissionDeniedAlert permission="receipts.read" />;
  }

  const openInvoices = openInvoicesQuery.data ?? [];
  const payments = paymentsQuery.data?.data ?? [];
  const receipts = receiptsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.payments.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.pages.payments.subtitle}
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "payments" ? "default" : "outline"}
            onClick={() => setActiveTab("payments")}
          >
            Payments &amp; Allocations
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "receipts" ? "default" : "outline"}
            onClick={() => setActiveTab("receipts")}
          >
            Receipts Archive
          </Button>
        </div>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Payment Error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Saved</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {activeTab === "payments" ? (
        <div className="space-y-6">
          {canWritePayment ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Record Customer Payment</CardTitle>
                <CardDescription>
                  Allocate across one or more open invoices, or leave remainder as customer credit.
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
                        onChange={(e) => setPayBranchId(e.target.value)}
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
                        onChange={(e) => {
                          setPayCustomerId(e.target.value);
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
                        onChange={(e) => setPayMethod(e.target.value as PayMethod)}
                      >
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CARD">Card</option>
                        <option value="CREDIT_NOTE">Apply Credit Note</option>
                        <option value="LOYALTY" disabled={selectedCustomer?.isWalkIn ?? false}>
                          Redeem Loyalty Points
                        </option>
                        <option value="OTHER">Other</option>
                      </select>
                      {paymentLoyaltyQuery.data?.programActive ? (
                        <p className="text-xs text-slate-500">
                          Loyalty balance: {paymentLoyaltyQuery.data.currentBalance} pts (1 pt ={" "}
                          {paymentLoyaltyQuery.data.pointsCurrencyRatio} {currency}, max{" "}
                          {paymentLoyaltyQuery.data.maxRedeemPercent}%)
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
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-ref">Reference no (optional)</Label>
                      <Input
                        id="pay-ref"
                        placeholder="KBZ-88421"
                        value={payReference}
                        onChange={(e) => setPayReference(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pay-notes">Payment notes (optional)</Label>
                      <Input
                        id="pay-notes"
                        placeholder="Monthly AR settlement"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                      />
                    </div>
                  </div>

                  {openInvoices.length > 0 ? (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-2 text-xs font-semibold uppercase text-slate-600">
                        Open Invoices for Allocation
                      </p>
                      <div className="space-y-2">
                        {openInvoices.map((inv) => (
                          <div
                            key={inv.id}
                            className="grid items-center gap-2 sm:grid-cols-3 text-xs"
                          >
                            <div className="sm:col-span-2">
                              <span className="font-mono font-semibold text-slate-900">
                                {inv.invoiceNumber ?? inv.id}
                              </span>{" "}
                              — Outstanding:{" "}
                              <span className="font-mono font-medium">
                                {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                              </span>
                            </div>
                            <Input
                              aria-label={`Allocate to ${inv.invoiceNumber ?? inv.id}`}
                              inputMode="decimal"
                              placeholder="0"
                              value={allocByInvoice[inv.id] ?? ""}
                              onChange={(e) =>
                                setAllocByInvoice((prev) => ({
                                  ...prev,
                                  [inv.id]: e.target.value,
                                }))
                              }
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

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3 sm:flex-row">
              <div>
                <CardTitle id="payments-table-heading" className="text-base">
                  Customer Payments
                </CardTitle>
              </div>
              <Input
                aria-label="Search payment number or customer"
                placeholder="Search PAY- or customer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-56"
              />
            </CardHeader>
            <CardContent>
              {paymentsQuery.isLoading ? (
                <p className="text-sm text-slate-600">Loading payments...</p>
              ) : payments.length === 0 ? (
                <p className="text-sm text-slate-600">No payments recorded yet.</p>
              ) : (
                <ResponsiveTableWrapper headingId="payments-table-heading">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Payment #</th>
                        <th scope="col">Customer</th>
                        <th scope="col">Method</th>
                        <th scope="col">Amount</th>
                        <th scope="col">Unallocated</th>
                        <th scope="col">Status</th>
                        <th scope="col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td data-label="Payment #" className="font-mono text-xs font-semibold">
                            {p.paymentNumber}
                          </td>
                          <td data-label="Customer" className="text-xs">
                            {p.customerName}
                          </td>
                          <td data-label="Method" className="text-xs">
                            {p.paymentMethod}
                          </td>
                          <td data-label="Amount" className="font-mono text-xs">
                            {formatMoneyDisplay(p.amount, currencyScale, currency)}
                          </td>
                          <td data-label="Unallocated" className="font-mono text-xs">
                            {formatMoneyDisplay(p.unallocatedAmount, currencyScale, currency)}
                          </td>
                          <td data-label="Status" className="text-xs">
                            {locale === "MY" ? localizeStatus(p.status) : p.status}
                          </td>
                          <td data-label="Actions" className="space-x-1.5 whitespace-nowrap">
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
                                variant="ghost"
                                onClick={() => setReverseTarget(p)}
                              >
                                Reverse
                              </Button>
                            ) : null}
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
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 sm:flex-row">
            <div>
              <CardTitle id="receipts-table-heading" className="text-base">
                Payment Receipts Archive
              </CardTitle>
              <CardDescription>Immutable payment confirmation receipts</CardDescription>
            </div>
            <Input
              aria-label="Search receipt number"
              placeholder="Search RCP-..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-56"
            />
          </CardHeader>
          <CardContent>
            {receiptsQuery.isLoading ? (
              <p className="text-sm text-slate-600">Loading receipts...</p>
            ) : receipts.length === 0 ? (
              <p className="text-sm text-slate-600">No receipts found.</p>
            ) : (
              <ResponsiveTableWrapper headingId="receipts-table-heading">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">Receipt #</th>
                      <th scope="col">Payment #</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Method</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Issued At</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipts.map((rcp) => (
                      <tr key={rcp.id}>
                        <td data-label="Receipt #" className="font-mono text-xs font-semibold">
                          {rcp.receiptNumber}
                        </td>
                        <td data-label="Payment #" className="font-mono text-xs">
                          {rcp.paymentNumber}
                        </td>
                        <td data-label="Customer" className="text-xs">
                          {rcp.customerName}
                        </td>
                        <td data-label="Method" className="text-xs">
                          {rcp.paymentMethod}
                        </td>
                        <td data-label="Amount" className="font-mono text-xs font-medium">
                          {formatMoneyDisplay(rcp.amount, currencyScale, currency)}
                        </td>
                        <td data-label="Issued At" className="text-xs text-slate-600">
                          {new Date(rcp.issuedAt).toLocaleString()}
                        </td>
                        <td data-label="Action">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setPrintReceiptId(rcp.id)}
                          >
                            View / Print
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
      )}

      <ModalDialog
        open={Boolean(allocateTarget)}
        onClose={() => setAllocateTarget(null)}
        title={
          allocateTarget
            ? `Allocate Unallocated Credit — ${allocateTarget.paymentNumber}`
            : "Allocate Payment"
        }
        description={
          allocateTarget
            ? `Unallocated available: ${formatMoneyDisplay(allocateTarget.unallocatedAmount, currencyScale, currency)}`
            : undefined
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            allocateMutation.mutate();
          }}
          className="space-y-4"
        >
          {(targetCustomerOpenInvoicesQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-600">No open invoices for this customer.</p>
          ) : (
            <div className="space-y-2">
              {targetCustomerOpenInvoicesQuery.data!.map((inv) => (
                <div key={inv.id} className="grid items-center gap-2 sm:grid-cols-3 text-xs">
                  <div className="sm:col-span-2">
                    <span className="font-mono font-semibold">{inv.invoiceNumber ?? inv.id}</span>{" "}
                    (Open: {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)})
                  </div>
                  <Input
                    aria-label={`Apply amount to ${inv.invoiceNumber ?? inv.id}`}
                    inputMode="decimal"
                    placeholder="0"
                    value={extraAllocByInvoice[inv.id] ?? ""}
                    onChange={(e) =>
                      setExtraAllocByInvoice((prev) => ({
                        ...prev,
                        [inv.id]: e.target.value,
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAllocateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={allocateMutation.isPending}>
              {allocateMutation.isPending ? "Allocating..." : "Apply Allocation"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={
          reverseTarget ? `Reverse Payment ${reverseTarget.paymentNumber}?` : "Reverse Payment"
        }
        description="Reversing restores open AR balances on allocated invoices and cancels unspent overpayment credits."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reverseMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="reverse-payment-reason">Reversal reason</Label>
            <Input
              id="reverse-payment-reason"
              placeholder="Duplicate transfer entry"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => setReverseTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={reverseMutation.isPending}>
              {reverseMutation.isPending ? "Reversing..." : "Confirm Reversal"}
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
