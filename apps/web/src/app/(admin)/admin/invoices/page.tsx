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
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type InvoiceDetail = components["schemas"]["InvoiceDetailDto"];

interface DraftLine {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
}

export default function AdminInvoicesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, locale, localizeStatus } = useI18n();
  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canFinalize = hasPermission("invoices.finalize");
  const canVoid = hasPermission("invoices.void");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED"
  >("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);

  // Draft creation form
  const [showDraftForm, setShowDraftForm] = useState(false);
  const [draftBranchId, setDraftBranchId] = useState("");
  const [draftCustomerId, setDraftCustomerId] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    { key: "inv-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);

  // Void dialog state
  const [voidTarget, setVoidTarget] = useState<InvoiceDetail | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Sales return dialog state
  const [returnTarget, setReturnTarget] = useState<InvoiceDetail | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnSettlementType, setReturnSettlementType] = useState<"CREDIT_NOTE" | "CASH_REFUND">(
    "CREDIT_NOTE",
  );
  const [returnQtyByItem, setReturnQtyByItem] = useState<Record<string, string>>({});

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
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
    queryKey: ["customers-invoice-options"],
    enabled: canRead && canReadCustomers,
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

  const productsQuery = useQuery({
    queryKey: ["products-invoice-options"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
      return data.data;
    },
  });

  const invoicesQuery = useQuery({
    queryKey: ["invoices", searchTerm, statusFilter, unpaidOnly],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            unpaidOnly,
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Failed to load invoices."));
      return data;
    },
  });

  const invoiceDetailQuery = useQuery({
    queryKey: ["invoice-detail", selectedInvoiceId],
    enabled: canRead && Boolean(selectedInvoiceId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices/{id}", {
        params: { path: { id: selectedInvoiceId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load invoice detail."));
      }
      return data;
    },
  });

  const branches = branchesQuery.data ?? [];
  const customers = customersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const effectiveBranchId =
    draftBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
  const effectiveCustomerId =
    draftCustomerId || customers.find((c) => !c.isWalkIn)?.id || customers[0]?.id || "";

  const createDraftMutation = useMutation({
    mutationFn: async () => {
      const items = draftLines
        .map((line) => {
          const pid = line.productId || products[0]?.id || "";
          const prod = productMap.get(pid);
          if (!pid || !line.quantity.trim()) return null;
          return {
            productId: pid,
            unitId: line.unitId || prod?.baseUnitId,
            quantity: line.quantity.trim(),
            ...(line.actualUnitPrice.trim()
              ? { actualUnitPrice: line.actualUnitPrice.trim() }
              : {}),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (!effectiveBranchId || !effectiveCustomerId || items.length === 0) {
        throw new Error("Branch, customer, and at least one item are required.");
      }

      const { data, error } = await apiClient.POST("/api/v1/invoices", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          notes: draftNotes.trim() || null,
          items,
        },
      });
      if (error || !data) throw new Error(extractApiErrorMessage(error, "Unable to create draft."));
      return data;
    },
    onSuccess: (created) => {
      setShowDraftForm(false);
      setDraftNotes("");
      setSelectedInvoiceId(created.id);
      setFeedbackError(null);
      setFeedbackSuccess("Created DRAFT invoice.");
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create draft invoice.");
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/finalize", {
        params: {
          path: { id: invoiceId },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: {},
      });
      if (error || !data)
        throw new Error(extractApiErrorMessage(error, "Unable to finalize invoice."));
      return data;
    },
    onSuccess: (finalized) => {
      setFeedbackError(null);
      setFeedbackSuccess(`Finalized invoice ${finalized.invoiceNumber ?? finalized.id}.`);
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", finalized.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to finalize invoice.");
    },
  });

  const voidMutation = useMutation({
    mutationFn: async () => {
      if (!voidTarget) throw new Error("No invoice selected to void.");
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/void", {
        params: {
          path: { id: voidTarget.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: { reason: voidReason.trim() },
      });
      if (error || !data) throw new Error(extractApiErrorMessage(error, "Unable to void invoice."));
      return data;
    },
    onSuccess: (voided) => {
      setVoidTarget(null);
      setVoidReason("");
      setFeedbackError(null);
      setFeedbackSuccess(
        `Voided invoice ${voided.invoiceNumber ?? voided.id} and restocked items.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", voided.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to void invoice.");
    },
  });

  const createReturnMutation = useMutation({
    mutationFn: async () => {
      if (!returnTarget) throw new Error("No invoice selected.");
      const items = returnTarget.items
        .map((item) => {
          const qty = returnQtyByItem[item.id]?.trim();
          if (!qty || Number(qty) <= 0) return null;
          return { invoiceItemId: item.id, quantity: qty };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (items.length === 0) {
        throw new Error("Specify return quantity for at least one invoice line.");
      }

      const { data, error } = await apiClient.POST("/api/v1/sales-returns", {
        params: { header: { "Idempotency-Key": crypto.randomUUID() } },
        body: {
          invoiceId: returnTarget.id,
          reason: returnReason.trim(),
          settlementType: returnSettlementType,
          items,
        },
      });
      if (error || !data) throw new Error(extractApiErrorMessage(error, "Unable to issue return."));
      return data;
    },
    onSuccess: (ret) => {
      setReturnTarget(null);
      setReturnReason("");
      setReturnQtyByItem({});
      setFeedbackError(null);
      setFeedbackSuccess(
        `Issued sales return ${ret.returnNumber} (${formatMoneyDisplay(
          ret.totalRefundAmount,
          currencyScale,
          currency,
        )}).`,
      );
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", ret.invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to issue sales return.");
    },
  });

  function handleDraftSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();
    createDraftMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="invoices.read" />;
  }

  const invoices = invoicesQuery.data?.data ?? [];
  const selectedDetail = invoiceDetailQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.invoices.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.pages.invoices.subtitle}
          </p>
        </div>
        {canCreateSale ? (
          <Button
            type="button"
            size="sm"
            variant={showDraftForm ? "outline" : "default"}
            onClick={() => setShowDraftForm((v) => !v)}
          >
            {showDraftForm ? "Close Draft Form" : "New Draft Invoice"}
          </Button>
        ) : null}
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Invoice Error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Updated</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {showDraftForm && canCreateSale ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Create Draft Invoice</CardTitle>
            <CardDescription>
              Drafts do not consume sequential INV numbers or deduct inventory until finalized.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleDraftSubmit} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="draft-inv-branch">Draft Branch</Label>
                  <select
                    id="draft-inv-branch"
                    className={SELECT_FIELD_CLASSNAME}
                    value={effectiveBranchId}
                    onChange={(e) => setDraftBranchId(e.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="draft-inv-customer">Draft Customer</Label>
                  <select
                    id="draft-inv-customer"
                    className={SELECT_FIELD_CLASSNAME}
                    value={effectiveCustomerId}
                    onChange={(e) => setDraftCustomerId(e.target.value)}
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {draftLines.map((line, idx) => {
                const pid = line.productId || products[0]?.id || "";
                const prod = productMap.get(pid);
                return (
                  <div key={line.key} className="grid gap-3 md:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor={`draft-prod-${line.key}`}>Item #{idx + 1}</Label>
                      <select
                        id={`draft-prod-${line.key}`}
                        className={SELECT_FIELD_CLASSNAME}
                        value={pid}
                        onChange={(e) => {
                          const p = productMap.get(e.target.value);
                          setDraftLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? {
                                    ...row,
                                    productId: e.target.value,
                                    unitId: p?.baseUnitId ?? "",
                                    actualUnitPrice: p?.defaultSellingPrice ?? "",
                                  }
                                : row,
                            ),
                          );
                        }}
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`draft-qty-${line.key}`}>Quantity #{idx + 1}</Label>
                      <Input
                        id={`draft-qty-${line.key}`}
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key ? { ...row, quantity: e.target.value } : row,
                            ),
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`draft-price-${line.key}`}>Unit price #{idx + 1}</Label>
                      <Input
                        id={`draft-price-${line.key}`}
                        inputMode="decimal"
                        placeholder={prod?.defaultSellingPrice ?? "Auto"}
                        value={line.actualUnitPrice}
                        onChange={(e) =>
                          setDraftLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? { ...row, actualUnitPrice: e.target.value }
                                : row,
                            ),
                          )
                        }
                      />
                    </div>
                  </div>
                );
              })}
              <div className="space-y-1.5">
                <Label htmlFor="draft-inv-notes">Notes (optional)</Label>
                <Input
                  id="draft-inv-notes"
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={createDraftMutation.isPending}>
                {createDraftMutation.isPending ? "Creating..." : "Create Draft Invoice"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-wrap items-center justify-between gap-3 sm:flex-row">
            <div>
              <CardTitle id="invoices-table-heading" className="text-base">
                Invoice Ledger
              </CardTitle>
              <CardDescription>Click an invoice to inspect lines, void, or return</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label="Search invoice number or customer"
                placeholder="Search INV- or customer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-44"
              />
              <select
                aria-label="Filter invoice status"
                className={`${SELECT_FIELD_CLASSNAME} w-36`}
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED",
                  )
                }
              >
                <option value="">All Statuses</option>
                <option value="DRAFT">DRAFT</option>
                <option value="FINALIZED">FINALIZED</option>
                <option value="MIGRATED">MIGRATED</option>
                <option value="VOIDED">VOIDED</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={unpaidOnly}
                  onChange={(e) => setUnpaidOnly(e.target.checked)}
                />
                Open AR only
              </label>
            </div>
          </CardHeader>
          <CardContent>
            {invoicesQuery.isLoading ? (
              <p className="text-sm text-slate-600">Loading invoices...</p>
            ) : invoices.length === 0 ? (
              <p className="text-sm text-slate-600">No invoices found.</p>
            ) : (
              <ResponsiveTableWrapper headingId="invoices-table-heading">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">Invoice #</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Status</th>
                      <th scope="col">Grand Total</th>
                      <th scope="col">Outstanding</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => {
                      const matchedCust = customerMap.get(inv.customerId);
                      const custLabel = formatBilingualName(
                        inv.customerName,
                        matchedCust?.nameSecondary ?? null,
                      );
                      return (
                        <tr key={inv.id}>
                          <td data-label="Invoice #" className="font-mono text-xs font-semibold">
                            {inv.invoiceNumber ?? "(DRAFT)"}
                          </td>
                          <td data-label="Customer" className="text-xs">
                            <div className="font-medium">{custLabel.primary}</div>
                            {custLabel.secondary ? (
                              <div className="font-myanmar text-[11px] text-slate-500 dark:text-slate-400">
                                {custLabel.secondary}
                              </div>
                            ) : null}
                          </td>
                          <td data-label="Status" className="text-xs">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium dark:bg-slate-800 dark:text-slate-200">
                              {locale === "MY" ? localizeStatus(inv.status) : inv.status}
                            </span>
                          </td>
                          <td data-label="Grand Total" className="tabular-nums font-mono text-xs">
                            {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                          </td>
                          <td
                            data-label="Outstanding"
                            className="tabular-nums font-mono text-xs font-semibold"
                          >
                            {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                          </td>
                          <td data-label="Action">
                            <Button
                              type="button"
                              size="sm"
                              variant={selectedInvoiceId === inv.id ? "default" : "outline"}
                              onClick={() => setSelectedInvoiceId(inv.id)}
                            >
                              Inspect
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Invoice Detail</CardTitle>
            <CardDescription>
              {selectedDetail
                ? `${selectedDetail.invoiceNumber ?? "DRAFT"} — ${selectedDetail.status}`
                : "Select an invoice to view lines and actions"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {invoiceDetailQuery.isLoading ? (
              <p className="text-slate-600">Loading detail...</p>
            ) : !selectedDetail ? (
              <p className="text-slate-500">No invoice selected.</p>
            ) : (
              <>
                <div className="space-y-1 rounded border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                  <p>
                    <span className="font-semibold">Customer:</span> {selectedDetail.customerCode} —{" "}
                    {selectedDetail.customerName}
                  </p>
                  <p>
                    <span className="font-semibold">Branch:</span> {selectedDetail.branchCode}
                  </p>
                  <p className="tabular-nums">
                    <span className="font-semibold">Subtotal:</span>{" "}
                    {formatMoneyDisplay(selectedDetail.subtotal, currencyScale, currency)}
                  </p>
                  <p className="tabular-nums">
                    <span className="font-semibold">Discount:</span>{" "}
                    {formatMoneyDisplay(selectedDetail.discountTotal, currencyScale, currency)}
                  </p>
                  <p className="tabular-nums">
                    <span className="font-semibold">Tax:</span>{" "}
                    {formatMoneyDisplay(selectedDetail.taxTotal, currencyScale, currency)}
                  </p>
                  <p className="tabular-nums text-sm font-bold text-slate-900 dark:text-slate-50">
                    Total: {formatMoneyDisplay(selectedDetail.grandTotal, currencyScale, currency)}
                  </p>
                  <p className="tabular-nums">
                    Paid: {formatMoneyDisplay(selectedDetail.paidTotal, currencyScale, currency)} |
                    Returned:{" "}
                    {formatMoneyDisplay(selectedDetail.returnedTotal, currencyScale, currency)} |
                    Open AR:{" "}
                    {formatMoneyDisplay(selectedDetail.outstandingAmount, currencyScale, currency)}
                  </p>
                </div>

                <div>
                  <p className="mb-1 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Line Items
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {selectedDetail.items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-start justify-between rounded border border-slate-200 p-2 dark:border-slate-700"
                      >
                        <div>
                          <p className="font-myanmar font-medium text-slate-900 dark:text-slate-100">
                            {item.descriptionSnapshot}
                          </p>
                          <p className="tabular-nums text-slate-500 dark:text-slate-400">
                            {item.quantity} {item.unitCode} @ {item.actualUnitPrice} (Catalog:{" "}
                            {item.catalogUnitPrice})
                          </p>
                        </div>
                        <span className="tabular-nums font-mono font-semibold">
                          {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {selectedDetail.returns.length > 0 ? (
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Returns</p>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {selectedDetail.returns.map((ret) => (
                        <li key={ret.id} className="flex justify-between">
                          <span>
                            {ret.returnNumber} ({ret.settlementType})
                          </span>
                          <span className="font-mono">
                            {formatMoneyDisplay(ret.totalRefundAmount, currencyScale, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2 pt-2">
                  {selectedDetail.status === "DRAFT" && canFinalize ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={finalizeMutation.isPending}
                      onClick={() => finalizeMutation.mutate(selectedDetail.id)}
                    >
                      {finalizeMutation.isPending ? "Finalizing..." : "Finalize Invoice"}
                    </Button>
                  ) : null}

                  {selectedDetail.status === "FINALIZED" &&
                  compareDecimal(selectedDetail.paidTotal, "0") === 0 &&
                  compareDecimal(selectedDetail.returnedTotal, "0") === 0 &&
                  canVoid ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => setVoidTarget(selectedDetail)}
                    >
                      Void Unpaid Invoice
                    </Button>
                  ) : null}

                  {selectedDetail.status === "FINALIZED" && canVoid ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReturnTarget(selectedDetail);
                        setReturnQtyByItem({});
                        setReturnReason("");
                      }}
                    >
                      Issue Sales Return
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={voidTarget ? `Void Invoice ${voidTarget.invoiceNumber ?? ""}?` : "Void Invoice"}
        description="Voiding permanently cancels this unpaid finalized invoice and restocks all inventory."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            voidMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="void-invoice-reason">Void reason</Label>
            <Input
              id="void-invoice-reason"
              placeholder="Customer cancelled order before pickup"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => setVoidTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={voidMutation.isPending}>
              {voidMutation.isPending ? "Voiding..." : "Confirm Void"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={
          returnTarget ? `Sales Return — ${returnTarget.invoiceNumber ?? ""}` : "Issue Sales Return"
        }
        description="Return items to stock, reduce open AR first, and settle remaining refund via Credit Note or Cash."
      >
        {returnTarget ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createReturnMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              {returnTarget.items.map((item) => (
                <div
                  key={item.id}
                  className="grid items-center gap-2 rounded border border-slate-200 p-2.5 sm:grid-cols-3"
                >
                  <div className="sm:col-span-2 text-xs">
                    <p className="font-medium text-slate-900">{item.descriptionSnapshot}</p>
                    <p className="text-slate-500">
                      Sold: {item.quantity} {item.unitCode}
                    </p>
                  </div>
                  <div>
                    <Label htmlFor={`ret-qty-${item.id}`} className="text-xs">
                      Return qty ({item.unitCode})
                    </Label>
                    <Input
                      id={`ret-qty-${item.id}`}
                      inputMode="decimal"
                      placeholder="0"
                      value={returnQtyByItem[item.id] ?? ""}
                      onChange={(e) =>
                        setReturnQtyByItem((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ret-settlement">Settlement type</Label>
              <select
                id="ret-settlement"
                className={SELECT_FIELD_CLASSNAME}
                value={returnSettlementType}
                onChange={(e) =>
                  setReturnSettlementType(e.target.value as "CREDIT_NOTE" | "CASH_REFUND")
                }
              >
                <option value="CREDIT_NOTE">Store Credit Note (CREDIT_NOTE)</option>
                <option value="CASH_REFUND">Cash Refund (CASH_REFUND)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ret-reason">Return reason</Label>
              <Input
                id="ret-reason"
                placeholder="Unused cable returned"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReturnTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createReturnMutation.isPending}>
                {createReturnMutation.isPending ? "Recording Return..." : "Submit Sales Return"}
              </Button>
            </div>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
