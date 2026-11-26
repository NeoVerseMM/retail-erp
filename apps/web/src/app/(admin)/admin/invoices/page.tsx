"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal, generateSafeUuid, sumMoney } from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { CheckCircle2, Clock, FilePlus2, FileText, Printer, Receipt, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { InvoicePrintDialog } from "@/components/invoice-print-dialog";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { computeSalesReturnItemsHashBrowser } from "@/features/cash/cash-helpers";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay, isValidQuantityInput } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type InvoiceDetail = components["schemas"]["InvoiceDetailDto"];
type InvoiceStatusFilter = "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";
type RefundPayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";

const STATUS_CHIP_OPTIONS: readonly {
  readonly value: InvoiceStatusFilter;
  readonly label: string;
}[] = [
  { value: "", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "FINALIZED", label: "Finalized" },
  { value: "MIGRATED", label: "Migrated" },
  { value: "VOIDED", label: "Voided" },
];

interface DraftLine {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
}

export default function InvoicesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canFinalize = hasPermission("invoices.finalize");
  const canVoid = hasPermission("invoices.void");
  const canRequestVoidOrReturn = canVoid || canCreateSale || hasPermission("cash.session.operate");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(null);

  // Draft creation drawer
  const [showDraftDrawer, setShowDraftDrawer] = useState(false);
  const [draftBranchId, setDraftBranchId] = useState("");
  const [draftCustomerId, setDraftCustomerId] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    { key: "inv-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);

  // Void dialog
  const [voidTarget, setVoidTarget] = useState<InvoiceDetail | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidApprovalOpen, setVoidApprovalOpen] = useState(false);

  // Sales return dialog
  const [returnTarget, setReturnTarget] = useState<InvoiceDetail | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnSettlementType, setReturnSettlementType] = useState<"CREDIT_NOTE" | "CASH_REFUND">(
    "CREDIT_NOTE",
  );
  const [refundPaymentMethod, setRefundPaymentMethod] = useState<RefundPayMethod>("CASH");
  const [returnQtyByItem, setReturnQtyByItem] = useState<Record<string, string>>({});
  const [returnApprovalState, setReturnApprovalState] = useState<{
    readonly invoiceId: string;
    readonly branchId: string;
    readonly itemsHash: string;
    readonly items: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>;
  } | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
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
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
      }
      return data.data;
    },
  });

  const invoicesQuery = useQuery({
    queryKey: ["invoices", searchTerm, statusFilter, unpaidOnly, page],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
            unpaidOnly,
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load invoices."));
      }
      return data;
    },
  });

  const invoiceDetailQuery = useQuery({
    queryKey: ["invoice-detail", selectedInvoiceId],
    enabled: Boolean(selectedInvoiceId) && canRead,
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

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const customers = customersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const effectiveBranchId =
    draftBranchId || branches.find((b) => b.isDefault)?.id || branches[0]?.id || "";
  const effectiveCustomerId =
    draftCustomerId || customers.find((c) => c.isWalkIn)?.id || customers[0]?.id || "";

  const createDraftMutation = useMutation({
    mutationFn: async () => {
      const items = draftLines
        .map((line) => {
          const pid = line.productId || products[0]?.id || "";
          const prod = productMap.get(pid);
          if (!pid || !line.quantity.trim()) {
            return null;
          }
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
        throw new Error("Branch, customer, and at least one item line are required.");
      }

      const { data, error } = await apiClient.POST("/api/v1/invoices", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          notes: draftNotes.trim() || null,
          items,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create draft."));
      }
      return data;
    },
    onSuccess: (created) => {
      setShowDraftDrawer(false);
      setDraftNotes("");
      setDraftLines([
        { key: generateSafeUuid(), productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
      ]);
      setSelectedInvoiceId(created.id);
      setFeedbackError(null);
      const message = "Created DRAFT invoice.";
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Failed to create draft.");
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/finalize", {
        params: {
          path: { id: invoiceId },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {},
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to finalize invoice."));
      }
      return data;
    },
    onSuccess: (finalized) => {
      setFeedbackError(null);
      const message = `Finalized invoice ${finalized.invoiceNumber ?? finalized.id}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", finalized.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Finalize failed.");
    },
  });

  const voidMutation = useMutation({
    mutationFn: async (approvalToken?: string) => {
      if (!voidTarget) {
        throw new Error("No invoice selected to void.");
      }
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/void", {
        params: {
          path: { id: voidTarget.id },
          header: {
            "Idempotency-Key": generateSafeUuid(),
            ...(approvalToken ? { "x-approval-token": approvalToken } : {}),
          },
        },
        body: { reason: voidReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to void invoice."));
      }
      return data;
    },
    onSuccess: (voided) => {
      setVoidTarget(null);
      setVoidReason("");
      setVoidApprovalOpen(false);
      setFeedbackError(null);
      const message = `Voided invoice ${voided.invoiceNumber ?? voided.id} and restocked items.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", voided.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Void failed.");
    },
  });

  const createReturnMutation = useMutation({
    mutationFn: async (input?: {
      readonly approvalToken?: string;
      readonly items?: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>;
    }) => {
      if (!returnTarget) {
        throw new Error("Select an invoice for sales return.");
      }
      const items =
        input?.items ??
        returnTarget.items
          .map((item) => {
            const qty = returnQtyByItem[item.id]?.trim();
            if (!qty || compareDecimal(qty, "0") <= 0) {
              return null;
            }
            return { invoiceItemId: item.id, quantity: qty };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (items.length === 0) {
        throw new Error("Specify return quantity for at least one line item.");
      }

      const { data, error } = await apiClient.POST("/api/v1/sales-returns", {
        params: {
          header: {
            "Idempotency-Key": generateSafeUuid(),
            ...(input?.approvalToken ? { "x-approval-token": input.approvalToken } : {}),
          },
        },
        body: {
          invoiceId: returnTarget.id,
          reason: returnReason.trim(),
          settlementType: returnSettlementType,
          ...(returnSettlementType === "CASH_REFUND" ? { refundPaymentMethod } : {}),
          items: [...items],
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to issue return."));
      }
      return data;
    },
    onSuccess: (ret) => {
      setReturnTarget(null);
      setReturnReason("");
      setReturnQtyByItem({});
      setRefundPaymentMethod("CASH");
      setReturnApprovalState(null);
      setFeedbackError(null);
      const message = `Issued sales return ${ret.returnNumber} (${formatMoneyDisplay(
        ret.totalRefundAmount,
        currencyScale,
        currency,
      )}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", ret.invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Return failed.");
    },
  });

  async function handleVoidSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!voidTarget) {
      return;
    }

    if (!canVoid) {
      if (voidReason.trim().length < 3) {
        setFeedbackError("Void reason must be at least 3 characters.");
        return;
      }
      setVoidApprovalOpen(true);
      return;
    }
    voidMutation.mutate(undefined);
  }

  async function handleReturnSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!returnTarget) {
      return;
    }
    const items = returnTarget.items
      .map((item) => {
        const qty = returnQtyByItem[item.id]?.trim();
        if (!qty || compareDecimal(qty, "0") <= 0) {
          return null;
        }
        return { invoiceItemId: item.id, quantity: qty };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

    if (items.length === 0) {
      setFeedbackError("Specify return quantity for at least one line item.");
      return;
    }

    for (const item of items) {
      if (!isValidQuantityInput(item.quantity)) {
        setFeedbackError("Return quantities may contain at most 4 decimal places.");
        return;
      }
    }

    if (!canVoid) {
      if (returnReason.trim().length < 3) {
        setFeedbackError("Return reason must be at least 3 characters.");
        return;
      }
      const itemsHash = await computeSalesReturnItemsHashBrowser(items);
      setReturnApprovalState({
        invoiceId: returnTarget.id,
        branchId: returnTarget.branchId,
        itemsHash,
        items,
      });
      return;
    }

    createReturnMutation.mutate({ items });
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="invoices.read" />;
  }

  const invoices = invoicesQuery.data?.data ?? [];
  const invoicesMeta = invoicesQuery.data?.meta;
  const selectedDetail = invoiceDetailQuery.data;

  const openArTotal = sumMoney(
    invoices.map((inv) => inv.outstandingAmount),
    currencyScale,
  );
  const unpaidCount = invoices.filter((inv) => {
    try {
      return compareDecimal(inv.outstandingAmount, "0") > 0;
    } catch {
      return false;
    }
  }).length;
  const draftCount = invoices.filter((inv) => inv.status === "DRAFT").length;
  const activeVolumeTotal = sumMoney(
    invoices.filter((inv) => inv.status !== "VOIDED").map((inv) => inv.grandTotal),
    currencyScale,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        compact
        title={t.pages.invoices.title}
        subtitle={t.pages.invoices.subtitle}
        actions={
          canCreateSale ? (
            <Button
              type="button"
              size="sm"
              data-testid="invoices-new-draft-button"
              onClick={() => setShowDraftDrawer(true)}
              className="gap-1.5"
            >
              <FilePlus2 className="size-4" aria-hidden="true" />
              <span>New Draft Invoice</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Invoice action failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel="Sales invoices receivables summary"
        items={[
          {
            id: "inv-total-count",
            label: "Total Invoices",
            value: invoicesMeta?.totalItems ?? invoices.length,
            detail: statusFilter || unpaidOnly ? "Filtered view (click to reset)" : "All vouchers",
            icon: <FileText className="size-4" />,
            active: !statusFilter && !unpaidOnly,
            onClick: () => {
              setStatusFilter("");
              setUnpaidOnly(false);
              setPage(1);
            },
          },
          {
            id: "inv-open-ar",
            label: "Visible Open AR",
            value: formatMoneyDisplay(openArTotal, currencyScale, currency),
            detail: `${unpaidCount} unpaid on page`,
            tone: unpaidCount > 0 ? "warning" : "neutral",
            icon: <Receipt className="size-4" />,
            active: unpaidOnly,
            onClick: () => {
              setUnpaidOnly((prev) => !prev);
              setPage(1);
            },
          },
          {
            id: "inv-drafts",
            label: "Draft Invoices",
            value: draftCount,
            detail: statusFilter === "DRAFT" ? "Showing drafts only" : "Pending finalization",
            tone: draftCount > 0 ? "accent" : "neutral",
            icon: <Clock className="size-4" />,
            active: statusFilter === "DRAFT",
            onClick: () => {
              setStatusFilter((prev) => (prev === "DRAFT" ? "" : "DRAFT"));
              setPage(1);
            },
          },
          {
            id: "inv-billed-volume",
            label: "Visible Billed Volume",
            value: formatMoneyDisplay(activeVolumeTotal, currencyScale, currency),
            detail: "Excludes voided",
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_CHIP_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                aria-pressed={statusFilter === opt.value}
                onClick={() => {
                  setStatusFilter(opt.value);
                  setPage(1);
                }}
                className="erp-chip"
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-pressed={unpaidOnly}
            onClick={() => {
              setUnpaidOnly((prev) => !prev);
              setPage(1);
            }}
            className="erp-chip"
          >
            Unpaid AR only
          </button>
        </div>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          searchInputId="inv-search-input"
          searchLabel="Search invoice"
          searchPlaceholder="Invoice # or customer..."
          summaryText={`${invoicesMeta?.totalItems ?? invoices.length} invoices`}
        />

        <CardContent className="p-0">
          <h2 id="invoices-list-heading" className="sr-only">
            Sales Invoices Ledger
          </h2>
          {invoicesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={7} label={t.actions.loading} />
            </div>
          ) : invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t.emptyStates.noRecords}
                description={t.emptyStates.tryDifferentFilter}
                actionLabel={canCreateSale ? "New Draft Invoice" : undefined}
                onAction={canCreateSale ? () => setShowDraftDrawer(true) : undefined}
              />
            </div>
          ) : (
            <>
              <ResponsiveTableWrapper
                headingId="invoices-list-heading"
                mode="scroll"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th className="min-w-[180px]">{t.table.customer}</th>
                      <th>{t.table.date}</th>
                      <th>{t.table.status}</th>
                      <th className="text-end">{t.table.total}</th>
                      <th className="text-end">{t.table.balance}</th>
                      <th className="text-end">{t.table.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => {
                      const matchedCust = customerMap.get(inv.customerId);
                      const custLabel = formatBilingualName(
                        inv.customerName,
                        matchedCust?.nameSecondary ?? null,
                      );
                      const hasBalance = (() => {
                        try {
                          return compareDecimal(inv.outstandingAmount, "0") > 0;
                        } catch {
                          return false;
                        }
                      })();

                      return (
                        <tr key={inv.id}>
                          <td
                            data-label="Invoice #"
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {inv.invoiceNumber ?? "(DRAFT)"}
                          </td>
                          <td data-label={t.table.customer} className="min-w-[180px]">
                            <div className="font-medium text-[var(--text-primary)]">
                              {custLabel.primary}
                            </div>
                            {custLabel.secondary ? (
                              <div className="font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                                {custLabel.secondary}
                              </div>
                            ) : null}
                          </td>
                          <td
                            data-label={t.table.date}
                            className="text-xs whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            {inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString() : "Draft"}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                          </td>
                          <td
                            data-label={t.table.total}
                            className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t.table.balance}
                            className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              hasBalance
                                ? "text-[var(--status-danger-fg)]"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.actions} className="whitespace-nowrap text-end">
                            <Button
                              type="button"
                              size="sm"
                              variant={selectedInvoiceId === inv.id ? "default" : "outline"}
                              onClick={() => setSelectedInvoiceId(inv.id)}
                            >
                              {selectedInvoiceId === inv.id ? "Inspecting" : "Inspect"}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {invoicesMeta && invoicesMeta.totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                  <span className="tabular-nums">
                    Page {invoicesMeta.page} of {invoicesMeta.totalPages} ({invoicesMeta.totalItems}{" "}
                    invoices)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasPreviousPage}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasNextPage}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* Draft Invoice Drawer */}
      <SlideOverDrawer
        open={showDraftDrawer}
        onClose={() => setShowDraftDrawer(false)}
        title="Create Draft Invoice"
        description="Reserve a draft invoice with flexible unit pricing before inventory finalization."
        testId="invoices-create-draft-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setShowDraftDrawer(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="invoices-create-draft-form"
              disabled={createDraftMutation.isPending}
            >
              {createDraftMutation.isPending ? "Saving..." : "Save Draft Invoice"}
            </Button>
          </div>
        }
      >
        <form
          id="invoices-create-draft-form"
          className="space-y-3"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            createDraftMutation.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {showBranchSelector ? (
              <div className="space-y-1.5">
                <Label htmlFor="draft-inv-branch">Branch</Label>
                <Select
                  id="draft-inv-branch"
                  value={effectiveBranchId}
                  onChange={(event) => setDraftBranchId(event.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div className={showBranchSelector ? "space-y-1.5" : "space-y-1.5 sm:col-span-2"}>
              <Label htmlFor="draft-inv-customer">Customer</Label>
              <Select
                id="draft-inv-customer"
                value={effectiveCustomerId}
                onChange={(event) => setDraftCustomerId(event.target.value)}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="draft-inv-notes">Notes (optional)</Label>
              <Input
                id="draft-inv-notes"
                value={draftNotes}
                onChange={(event) => setDraftNotes(event.target.value)}
                placeholder="B2B credit quotation / project ref..."
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase dark:text-[var(--text-muted)]">
                Line Items
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraftLines((prev) => [
                    ...prev,
                    {
                      key: generateSafeUuid(),
                      productId: products[0]?.id ?? "",
                      unitId: products[0]?.baseUnitId ?? "",
                      quantity: "1",
                      actualUnitPrice: products[0]?.defaultSellingPrice ?? "",
                    },
                  ])
                }
              >
                + {t.actions.addLine}
              </Button>
            </div>

            {draftLines.map((line, idx) => (
              <div
                key={line.key}
                className="erp-surface-subtle grid gap-2 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-12"
              >
                <div className="space-y-1 sm:col-span-5">
                  <Label htmlFor={`draft-prod-${line.key}`}>Product #{idx + 1}</Label>
                  <Select
                    id={`draft-prod-${line.key}`}
                    value={line.productId || products[0]?.id || ""}
                    onChange={(event) => {
                      const prod = productMap.get(event.target.value);
                      setDraftLines((prev) =>
                        prev.map((row) =>
                          row.key === line.key
                            ? {
                                ...row,
                                productId: event.target.value,
                                unitId: prod?.baseUnitId ?? "",
                                actualUnitPrice: prod?.defaultSellingPrice ?? "",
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
                  </Select>
                </div>

                <div className="space-y-1 sm:col-span-3">
                  <Label htmlFor={`draft-qty-${line.key}`}>Qty #{idx + 1}</Label>
                  <Input
                    id={`draft-qty-${line.key}`}
                    value={line.quantity}
                    onChange={(event) =>
                      setDraftLines((prev) =>
                        prev.map((row) =>
                          row.key === line.key ? { ...row, quantity: event.target.value } : row,
                        ),
                      )
                    }
                    className="font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1 sm:col-span-4">
                  <Label htmlFor={`draft-price-${line.key}`}>Unit price ({currency})</Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      id={`draft-price-${line.key}`}
                      value={line.actualUnitPrice}
                      onChange={(event) =>
                        setDraftLines((prev) =>
                          prev.map((row) =>
                            row.key === line.key
                              ? { ...row, actualUnitPrice: event.target.value }
                              : row,
                          ),
                        )
                      }
                      className="font-mono tabular-nums"
                    />
                    {draftLines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove line ${idx + 1}`}
                        onClick={() =>
                          setDraftLines((prev) => prev.filter((row) => row.key !== line.key))
                        }
                        className="shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Invoice Inspector Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedInvoiceId)}
        onClose={() => setSelectedInvoiceId(null)}
        title={
          selectedDetail
            ? `${selectedDetail.invoiceNumber ?? "DRAFT"} — ${selectedDetail.status}`
            : "Invoice Inspector"
        }
        description={
          selectedDetail
            ? `${selectedDetail.customerCode} — ${selectedDetail.customerName} · Branch ${selectedDetail.branchCode}`
            : undefined
        }
        testId="invoices-inspector-drawer"
        size="lg"
        footer={
          selectedDetail ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="font-mono text-xs text-[var(--accent-interactive)] tabular-nums">
                Open AR:{" "}
                {formatMoneyDisplay(selectedDetail.outstandingAmount, currencyScale, currency)}
              </strong>
              <div className="flex flex-wrap items-center gap-2">
                {selectedDetail.status !== "DRAFT" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="invoice-inspector-print-button"
                    onClick={() => setPrintInvoiceId(selectedDetail.id)}
                    className="gap-1.5"
                  >
                    <Printer className="size-3.5" aria-hidden="true" />
                    <span>Print / Reprint</span>
                  </Button>
                ) : null}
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
                canRequestVoidOrReturn ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => setVoidTarget(selectedDetail)}
                  >
                    Void Invoice
                  </Button>
                ) : null}

                {selectedDetail.status === "FINALIZED" && canRequestVoidOrReturn ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReturnTarget(selectedDetail);
                      setReturnQtyByItem({});
                      setRefundPaymentMethod("CASH");
                    }}
                  >
                    Issue Sales Return
                  </Button>
                ) : null}
              </div>
            </div>
          ) : undefined
        }
      >
        {invoiceDetailQuery.isLoading ? (
          <TableSkeleton rows={5} columns={4} label={t.actions.loading} />
        ) : !selectedDetail ? (
          <EmptyState title="No invoice selected." />
        ) : (
          <div className="space-y-3.5 text-xs sm:text-[13px]">
            <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-4">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Status</p>
                <StatusBadge
                  status={selectedDetail.status}
                  label={localizeStatus(selectedDetail.status)}
                />
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Grand Total</p>
                <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.grandTotal, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Paid / Returned</p>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.paidTotal, currencyScale, currency)} /{" "}
                  {formatMoneyDisplay(selectedDetail.returnedTotal, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Outstanding Balance
                </p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.outstandingAmount, currencyScale, currency)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              <span>
                Subtotal: {formatMoneyDisplay(selectedDetail.subtotal, currencyScale, currency)}
              </span>
              <span>
                Discount:{" "}
                {formatMoneyDisplay(selectedDetail.discountTotal, currencyScale, currency)}
              </span>
              <span>
                Tax: {formatMoneyDisplay(selectedDetail.taxTotal, currencyScale, currency)}
              </span>
            </div>

            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase dark:text-[var(--text-muted)]">
                Line Items ({selectedDetail.items.length})
              </h3>
              <ul className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                {selectedDetail.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--text-primary)]">
                        {item.descriptionSnapshot}
                      </p>
                      <p className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        <QuantityDisplay
                          value={item.quantity}
                          scale={quantityScale}
                          unitCode={item.unitCode}
                        />{" "}
                        @ {formatMoneyDisplay(item.actualUnitPrice, currencyScale, currency)}{" "}
                        (Catalog:{" "}
                        {formatMoneyDisplay(item.catalogUnitPrice, currencyScale, currency)})
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {selectedDetail.returns.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase dark:text-[var(--text-muted)]">
                  Sales Returns
                </h3>
                <ul className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-2.5 text-xs">
                  {selectedDetail.returns.map((ret) => (
                    <li key={ret.id} className="flex items-center justify-between">
                      <span className="font-mono font-medium">
                        {ret.returnNumber} ({ret.settlementType})
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoneyDisplay(ret.totalRefundAmount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </SlideOverDrawer>

      {/* Void Invoice Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Invoice ${voidTarget?.invoiceNumber ?? ""}`}
        description={
          canVoid
            ? "Voiding reverses immutable inventory movements and requires a reason."
            : "Voiding requires a reason and Manager POS PIN authorization."
        }
      >
        <form className="space-y-4" onSubmit={(event) => void handleVoidSubmit(event)}>
          <div className="space-y-1.5">
            <Label htmlFor="void-inv-reason">Void reason</Label>
            <Input
              id="void-inv-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder="Customer cancelled order before dispatch"
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidMutation.isPending}>
              {voidMutation.isPending
                ? "Voiding..."
                : canVoid
                  ? "Confirm Void"
                  : "Authorize & Void"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sales Return Modal */}
      <ModalDialog
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={`Issue Sales Return — ${returnTarget?.invoiceNumber ?? ""}`}
        description="Restock returned quantities and apply CREDIT_NOTE or CASH_REFUND settlement."
      >
        {returnTarget ? (
          <form className="space-y-4" onSubmit={(event) => void handleReturnSubmit(event)}>
            <div className="space-y-2">
              {returnTarget.items.map((item) => (
                <div
                  key={item.id}
                  className="erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] p-2.5"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {item.descriptionSnapshot}
                    </p>
                    <p className="font-mono text-xs text-[var(--text-muted)]">
                      Sold:{" "}
                      <QuantityDisplay
                        value={item.quantity}
                        scale={quantityScale}
                        unitCode={item.unitCode}
                      />
                    </p>
                  </div>
                  <div className="w-36 space-y-1">
                    <Label htmlFor={`ret-qty-${item.id}`} className="text-xs">
                      Return qty ({item.unitCode})
                    </Label>
                    <Input
                      id={`ret-qty-${item.id}`}
                      value={returnQtyByItem[item.id] ?? ""}
                      onChange={(event) =>
                        setReturnQtyByItem((prev) => ({
                          ...prev,
                          [item.id]: event.target.value,
                        }))
                      }
                      placeholder="0"
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ret-settlement">Settlement type</Label>
              <Select
                id="ret-settlement"
                value={returnSettlementType}
                onChange={(event) =>
                  setReturnSettlementType(event.target.value as "CREDIT_NOTE" | "CASH_REFUND")
                }
              >
                <option value="CREDIT_NOTE">Issue Store Credit Note (CREDIT_NOTE)</option>
                <option value="CASH_REFUND">Cash / Wallet Refund (CASH_REFUND)</option>
              </Select>
            </div>

            {returnSettlementType === "CASH_REFUND" ? (
              <div className="space-y-1.5">
                <Label htmlFor="ret-refund-method">Refund payment method</Label>
                <Select
                  id="ret-refund-method"
                  value={refundPaymentMethod}
                  onChange={(event) =>
                    setRefundPaymentMethod(event.target.value as RefundPayMethod)
                  }
                >
                  <option value="CASH">{localizeStatus("CASH")}</option>
                  <option value="MMQR">{localizeStatus("MMQR")}</option>
                  <option value="KPAY">{localizeStatus("KPAY")}</option>
                  <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                  <option value="OTHER">{localizeStatus("OTHER")}</option>
                </Select>
                {refundPaymentMethod === "CASH" ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Cash refund requires an open cashier session and is deducted from your drawer.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="ret-reason">Return reason</Label>
              <Input
                id="ret-reason"
                value={returnReason}
                onChange={(event) => setReturnReason(event.target.value)}
                placeholder="Damaged in transit"
                required
                minLength={3}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReturnTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" disabled={createReturnMutation.isPending}>
                {createReturnMutation.isPending
                  ? "Recording Return..."
                  : canVoid
                    ? "Submit Sales Return"
                    : "Authorize & Submit Return"}
              </Button>
            </div>
          </form>
        ) : null}
      </ModalDialog>

      {/* Sibling Manager Approval Modals */}
      {voidTarget ? (
        <ManagerApprovalModal
          open={voidApprovalOpen}
          onClose={() => setVoidApprovalOpen(false)}
          action="SALE_VOID"
          branchId={voidTarget.branchId}
          binding={{ invoiceId: voidTarget.id }}
          description={`Authorize voiding invoice ${voidTarget.invoiceNumber ?? voidTarget.id}.`}
          defaultReason={voidReason}
          onApproved={(approval) => {
            voidMutation.mutate(approval.approvalToken);
          }}
        />
      ) : null}

      {returnApprovalState ? (
        <ManagerApprovalModal
          open={Boolean(returnApprovalState)}
          onClose={() => setReturnApprovalState(null)}
          action="SALES_RETURN"
          branchId={returnApprovalState.branchId}
          binding={{
            invoiceId: returnApprovalState.invoiceId,
            itemsHash: returnApprovalState.itemsHash,
          }}
          description={`Authorize sales return for invoice ${returnTarget?.invoiceNumber ?? returnApprovalState.invoiceId}.`}
          defaultReason={returnReason}
          onApproved={(approval) => {
            const approvedItems = returnApprovalState.items;
            setReturnApprovalState(null);
            createReturnMutation.mutate({
              approvalToken: approval.approvalToken,
              items: approvedItems,
            });
          }}
        />
      ) : null}

      <InvoicePrintDialog
        invoiceId={printInvoiceId}
        open={Boolean(printInvoiceId)}
        onClose={() => setPrintInvoiceId(null)}
      />
    </div>
  );
}
