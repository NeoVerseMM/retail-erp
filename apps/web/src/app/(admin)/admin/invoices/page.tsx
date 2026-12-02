"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  compareDecimal,
  formatBaseQuantity,
  generateSafeUuid,
  sumMoney,
} from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { CheckCircle2, Clock, FilePlus2, FileText, Printer, Receipt, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  RowChevronCell,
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
import { resolveDefaultSaleUnit, resolveProductUnitPrice } from "@/features/pos/pos-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay, isValidQuantityInput } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type InvoiceDetail = components["schemas"]["InvoiceDetailDto"];
type InvoiceStatusFilter = "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";
type RefundPayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";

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
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const statusChipOptions: readonly {
    readonly value: InvoiceStatusFilter;
    readonly label: string;
  }[] = [
    { value: "", label: t("filters.allStatuses") },
    { value: "DRAFT", label: localizeStatus("DRAFT") },
    { value: "FINALIZED", label: localizeStatus("FINALIZED") },
    { value: "MIGRATED", label: t("invoices.statusMigrated") },
    { value: "VOIDED", label: localizeStatus("VOIDED") },
  ];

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
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  // Draft creation drawer
  const [showDraftDrawer, setShowDraftDrawer] = useState(false);
  const [draftBranchId, setDraftBranchId] = useState("");
  const [draftCustomerId, setDraftCustomerId] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    { key: "inv-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);

  // Void & discard draft dialogs
  const [discardDraftTarget, setDiscardDraftTarget] = useState<InvoiceDetail | null>(null);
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-invoice-options"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const firstPage = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (firstPage.error || !firstPage.data) {
        throw new Error(extractApiErrorMessage(firstPage.error, t("errors.loadProducts")));
      }
      const totalPages = Math.min(firstPage.data.meta.totalPages, 25);
      if (totalPages <= 1) {
        return firstPage.data.data;
      }
      const remainingPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, idx) =>
          apiClient.GET("/api/v1/products", {
            params: {
              query: { page: idx + 2, limit: 100, sortOrder: "asc", includeArchived: false },
            },
          }),
        ),
      );
      const allItems = [...firstPage.data.data];
      for (const res of remainingPages) {
        if (res.error || !res.data) {
          throw new Error(extractApiErrorMessage(res.error, t("errors.loadProducts")));
        }
        allItems.push(...res.data.data);
      }
      return allItems;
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
        throw new Error(extractApiErrorMessage(error, t("invoices.loadInvoicesError")));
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
        throw new Error(extractApiErrorMessage(error, t("invoices.loadInvoiceDetailError")));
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
    draftBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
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
          if (!isValidQuantityInput(line.quantity.trim())) {
            throw new Error(t("invoices.invalidReturnQtyError"));
          }
          const defaultSale = resolveDefaultSaleUnit(prod, currencyScale);
          const resolvedUnitId = line.unitId || defaultSale.unitId || prod?.baseUnitId;
          const resolvedPrice =
            line.actualUnitPrice.trim() ||
            (resolvedUnitId ? resolveProductUnitPrice(prod, resolvedUnitId, currencyScale) : "");
          return {
            productId: pid,
            unitId: resolvedUnitId,
            quantity: line.quantity.trim(),
            ...(resolvedPrice ? { actualUnitPrice: resolvedPrice } : {}),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (!effectiveBranchId || !effectiveCustomerId || items.length === 0) {
        throw new Error(t("invoices.draftRequiredError"));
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
        throw new Error(extractApiErrorMessage(error, t("invoices.createDraftApiError")));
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
      const message = t("invoices.createdDraftToast");
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("invoices.createDraftError"));
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/finalize", {
        params: {
          path: { id: invoiceId },
          header: { "Idempotency-Key": idempotency.getKey("finalize", { invoiceId }) },
        },
        body: {},
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.finalizeApiError")));
      }
      return data;
    },
    onSuccess: (finalized) => {
      idempotency.clear("finalize");
      setFeedbackError(null);
      const message = t("invoices.finalizedToast", {
        invoiceNumber: finalized.invoiceNumber ?? finalized.id,
      });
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
      setFeedbackError(err instanceof Error ? err.message : t("invoices.finalizeError"));
    },
  });

  const discardDraftMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { error } = await apiClient.DELETE("/api/v1/invoices/{id}", {
        params: { path: { id: invoiceId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("invoices.discardDraftApiError")));
      }
      return invoiceId;
    },
    onSuccess: (deletedId) => {
      setDiscardDraftTarget(null);
      if (selectedInvoiceId === deletedId) {
        setSelectedInvoiceId(null);
      }
      setFeedbackError(null);
      setFeedbackSuccess(t("invoices.discardedDraftToast"));
      pushToast({ title: t("invoices.discardedDraftToast"), variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.removeQueries({ queryKey: ["invoice-detail", deletedId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("invoices.discardDraftApiError"));
    },
  });

  const voidMutation = useMutation({
    mutationFn: async (approvalToken?: string) => {
      if (!voidTarget) {
        throw new Error(t("invoices.noInvoiceVoidError"));
      }
      const body = { reason: voidReason.trim() };
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/void", {
        params: {
          path: { id: voidTarget.id },
          header: {
            "Idempotency-Key": idempotency.getKey("void", {
              id: voidTarget.id,
              approvalToken: approvalToken ?? null,
              ...body,
            }),
            ...(approvalToken ? { "x-approval-token": approvalToken } : {}),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.voidApiError")));
      }
      return data;
    },
    onSuccess: (voided) => {
      idempotency.clear("void");
      setVoidTarget(null);
      setVoidReason("");
      setVoidApprovalOpen(false);
      setFeedbackError(null);
      const message = t("invoices.voidedToast", {
        invoiceNumber: voided.invoiceNumber ?? voided.id,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", voided.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.voidError"));
    },
  });

  const createReturnMutation = useMutation({
    mutationFn: async (input?: {
      readonly approvalToken?: string;
      readonly items?: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>;
    }) => {
      if (!returnTarget) {
        throw new Error(t("invoices.selectInvoiceReturnError"));
      }
      const items =
        input?.items ??
        returnTarget.items
          .map((item) => {
            const qty = returnQtyByItem[item.id]?.trim();
            if (!qty) {
              return null;
            }
            if (!isValidQuantityInput(qty)) {
              throw new Error(t("invoices.invalidReturnQtyError"));
            }
            if (compareDecimal(qty, "0") <= 0) {
              return null;
            }
            return { invoiceItemId: item.id, quantity: qty };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (items.length === 0) {
        throw new Error(t("invoices.requireReturnQtyError"));
      }

      const body = {
        invoiceId: returnTarget.id,
        reason: returnReason.trim(),
        settlementType: returnSettlementType,
        ...(returnSettlementType === "CASH_REFUND" ? { refundPaymentMethod } : {}),
        items: [...items],
      };
      const { data, error } = await apiClient.POST("/api/v1/sales-returns", {
        params: {
          header: {
            "Idempotency-Key": idempotency.getKey("sales-return", {
              approvalToken: input?.approvalToken ?? null,
              ...body,
            }),
            ...(input?.approvalToken ? { "x-approval-token": input.approvalToken } : {}),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.issueReturnApiError")));
      }
      return data;
    },
    onSuccess: (ret) => {
      idempotency.clear("sales-return");
      setReturnTarget(null);
      setReturnReason("");
      setReturnQtyByItem({});
      setRefundPaymentMethod("CASH");
      setReturnApprovalState(null);
      setFeedbackError(null);
      const message = t("invoices.issuedReturnToast", {
        returnNumber: ret.returnNumber,
        amount: formatMoneyDisplay(ret.totalRefundAmount, currencyScale, currency),
      });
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
      setFeedbackError(err instanceof Error ? err.message : t("invoices.returnError"));
    },
  });

  async function handleVoidSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!voidTarget) {
      return;
    }

    if (!canVoid) {
      if (voidReason.trim().length < 3) {
        setFeedbackError(t("invoices.voidReasonMinError"));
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
    const items: Array<{ readonly invoiceItemId: string; readonly quantity: string }> = [];
    for (const item of returnTarget.items) {
      const qty = returnQtyByItem[item.id]?.trim();
      if (!qty) {
        continue;
      }
      if (!isValidQuantityInput(qty)) {
        setFeedbackError(t("invoices.invalidReturnQtyError"));
        return;
      }
      if (compareDecimal(qty, "0") > 0) {
        items.push({ invoiceItemId: item.id, quantity: qty });
      }
    }

    if (items.length === 0) {
      setFeedbackError(t("invoices.requireReturnQtyError"));
      return;
    }

    if (!canVoid) {
      if (returnReason.trim().length < 3) {
        setFeedbackError(t("invoices.returnReasonMinError"));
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

  const postedInvoices = invoices.filter(
    (inv) => inv.status === "FINALIZED" || inv.status === "MIGRATED",
  );
  const openArTotal = sumMoney(
    postedInvoices.map((inv) => inv.outstandingAmount),
    currencyScale,
  );
  const unpaidCount = postedInvoices.filter((inv) => {
    try {
      return compareDecimal(inv.outstandingAmount, "0") > 0;
    } catch {
      return false;
    }
  }).length;
  const draftCount = invoices.filter((inv) => inv.status === "DRAFT").length;
  const activeVolumeTotal = sumMoney(
    postedInvoices.map((inv) => inv.grandTotal),
    currencyScale,
  );

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        title={t("pages.invoices.title")}
        subtitle={t("pages.invoices.subtitle")}
        actions={
          canCreateSale ? (
            <Button
              type="button"
              size="sm"
              data-testid="invoices-new-draft-button"
              onClick={() => setShowDraftDrawer(true)}
              className="gap-1.5"
            >
              <FilePlus2 className="size-3.5" aria-hidden="true" />
              <span>{t("invoices.newDraftButton")}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("common.success")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("invoices.summaryAria")}
        items={[
          {
            id: "inv-total-count",
            label: t("invoices.kpiTotalInvoices"),
            value: invoicesMeta?.totalItems ?? invoices.length,
            detail:
              statusFilter || unpaidOnly
                ? t("invoices.kpiFilteredResetHint")
                : t("invoices.kpiAllVouchersHint"),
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
            label: t("invoices.kpiOpenAr"),
            value: formatMoneyDisplay(openArTotal, currencyScale, currency),
            detail: t("invoices.kpiOpenArDetail", { count: unpaidCount }),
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
            label: t("invoices.kpiDraftInvoices"),
            value: draftCount,
            detail:
              statusFilter === "DRAFT"
                ? t("invoices.kpiDraftsOnlyHint")
                : t("invoices.kpiPendingFinalizationHint"),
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
            label: t("invoices.kpiBilledVolume"),
            value: formatMoneyDisplay(activeVolumeTotal, currencyScale, currency),
            detail: t("invoices.kpiExcludesVoided"),
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          searchInputId="inv-search-input"
          searchLabel={t("invoices.searchLabel")}
          searchPlaceholder={t("invoices.searchPlaceholder")}
          summaryText={t("common.invoicesCount", {
            count: invoicesMeta?.totalItems ?? invoices.length,
          })}
          filters={
            <div className="flex flex-wrap items-center gap-1">
              {statusChipOptions.map((opt) => (
                <button
                  key={opt.value || "ALL"}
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
              <button
                type="button"
                aria-pressed={unpaidOnly}
                onClick={() => {
                  setUnpaidOnly((prev) => !prev);
                  setPage(1);
                }}
                className="erp-chip"
              >
                {t("invoices.filterUnpaidArOnly")}
              </button>
            </div>
          }
        />

        <CardContent className="p-0">
          <h2 id="invoices-list-heading" className="sr-only">
            {t("invoices.ledgerHeading")}
          </h2>
          {invoicesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />
            </div>
          ) : invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
                actionLabel={canCreateSale ? t("invoices.newDraftButton") : undefined}
                onAction={canCreateSale ? () => setShowDraftDrawer(true) : undefined}
              />
            </div>
          ) : (
            <>
              <ResponsiveTableWrapper
                headingId="invoices-list-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.invoiceNumber")}</th>
                      <th className="min-w-[100px]">{t("table.customer")}</th>
                      <th>{t("table.date")}</th>
                      <th>{t("table.status")}</th>
                      <th className="text-end">{t("table.total")}</th>
                      <th className="text-end">{t("table.balance")}</th>
                      <th className="w-8 text-end">
                        <span className="sr-only">{t("actions.viewDetails")}</span>
                      </th>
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
                        <tr
                          key={inv.id}
                          className="erp-row-clickable"
                          data-selected={selectedInvoiceId === inv.id ? "true" : "false"}
                          onClick={(event) => {
                            if (isInteractiveRowTarget(event.target)) return;
                            setSelectedInvoiceId(inv.id);
                          }}
                        >
                          <td
                            data-label={t("table.invoiceNumber")}
                            data-stack-primary
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {inv.invoiceNumber ?? t("invoices.draftMarker")}
                          </td>
                          <td
                            data-label={t("table.customer")}
                            className="min-w-[100px] max-w-[240px]"
                          >
                            <div className="min-w-0">
                              <div
                                className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                                title={custLabel.primary}
                              >
                                {custLabel.primary}
                              </div>
                              {custLabel.secondary ? (
                                <div
                                  className="font-myanmar erp-cell-clamp text-[11px] text-[var(--text-muted)]"
                                  title={custLabel.secondary}
                                >
                                  {custLabel.secondary}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.date")}
                            className="text-xs whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            {inv.issuedAt
                              ? formatDisplayDate(inv.issuedAt, locale)
                              : localizeStatus("DRAFT")}
                          </td>
                          <td data-label={t("table.status")}>
                            <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                          </td>
                          <td
                            data-label={t("table.total")}
                            className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("table.balance")}
                            className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              inv.status === "DRAFT"
                                ? "text-[var(--text-muted)]"
                                : hasBalance
                                  ? "text-[var(--status-danger-fg)]"
                                  : "text-[var(--text-muted)]"
                            }`}
                          >
                            {inv.status === "DRAFT"
                              ? "—"
                              : formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                          </td>
                          <RowChevronCell
                            label={`${t("actions.inspect")}: ${inv.invoiceNumber ?? t("invoices.draftMarker")}`}
                            dataLabel={t("actions.viewDetails")}
                            onOpen={() => setSelectedInvoiceId(inv.id)}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {invoicesMeta && invoicesMeta.totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                  <span className="tabular-nums">
                    {t("invoices.paginationSummary", {
                      page: invoicesMeta.page,
                      totalPages: invoicesMeta.totalPages,
                      totalItems: invoicesMeta.totalItems,
                    })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasPreviousPage}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasNextPage}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {t("pagination.next")}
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
        title={t("invoices.draftDrawerTitle")}
        description={t("invoices.draftDrawerDesc")}
        testId="invoices-create-draft-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setShowDraftDrawer(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="invoices-create-draft-form"
              disabled={createDraftMutation.isPending}
            >
              {createDraftMutation.isPending ? t("actions.saving") : t("invoices.saveDraftButton")}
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
                <Label htmlFor="draft-inv-branch">{t("table.branch")}</Label>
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
              <Label htmlFor="draft-inv-customer">{t("table.customer")}</Label>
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
              {feedbackError ? (
                <Alert variant="destructive" className="mb-2">
                  <AlertTitle>{t("invoices.draftErrorTitle")}</AlertTitle>
                  <AlertDescription>{feedbackError}</AlertDescription>
                </Alert>
              ) : null}
              <Label htmlFor="draft-inv-notes">{t("common.notesOptional")}</Label>
              <Input
                id="draft-inv-notes"
                value={draftNotes}
                onChange={(event) => setDraftNotes(event.target.value)}
                placeholder={t("invoices.notesPlaceholder")}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("invoices.lineItemsLabel")}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const defaultProd = products[0];
                  const defaultSale = resolveDefaultSaleUnit(defaultProd, currencyScale);
                  setDraftLines((prev) => [
                    ...prev,
                    {
                      key: generateSafeUuid(),
                      productId: defaultProd?.id ?? "",
                      unitId: defaultSale.unitId,
                      quantity: "1",
                      actualUnitPrice: defaultSale.unitPrice,
                    },
                  ]);
                }}
              >
                + {t("actions.addLine")}
              </Button>
            </div>

            {draftLines.map((line, idx) => {
              const selectedProdId = line.productId || products[0]?.id || "";
              const selectedProd = productMap.get(selectedProdId);
              const defaultSale = resolveDefaultSaleUnit(selectedProd, currencyScale);
              const activeUnitId =
                line.unitId || defaultSale.unitId || selectedProd?.baseUnitId || "";
              const unitOptions: Array<{
                readonly unitId: string;
                readonly label: string;
              }> = [];
              if (selectedProd) {
                unitOptions.push({
                  unitId: selectedProd.baseUnitId,
                  label: `${selectedProd.baseUnitCode} (1x)`,
                });
                for (const conv of selectedProd.unitConversions ?? []) {
                  if (conv.unitId !== selectedProd.baseUnitId) {
                    unitOptions.push({
                      unitId: conv.unitId,
                      label: `${conv.unitCode} (${formatBaseQuantity(conv.factorToBase)} ${selectedProd.baseUnitCode})`,
                    });
                  }
                }
              }

              return (
                <div
                  key={line.key}
                  className="erp-surface-subtle grid gap-2 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-12"
                >
                  <div className="space-y-1 sm:col-span-5">
                    <Label htmlFor={`draft-prod-${line.key}`}>
                      {t("common.productLineLabel", { index: idx + 1 })}
                    </Label>
                    <Select
                      id={`draft-prod-${line.key}`}
                      value={selectedProdId}
                      onChange={(event) => {
                        const prod = productMap.get(event.target.value);
                        const nextDefaultSale = resolveDefaultSaleUnit(prod, currencyScale);
                        setDraftLines((prev) =>
                          prev.map((row) =>
                            row.key === line.key
                              ? {
                                  ...row,
                                  productId: event.target.value,
                                  unitId: nextDefaultSale.unitId,
                                  actualUnitPrice: nextDefaultSale.unitPrice,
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

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor={`draft-uom-${line.key}`}>{t("invoices.unitLineLabel")}</Label>
                    <Select
                      id={`draft-uom-${line.key}`}
                      data-testid={`draft-uom-select-${idx}`}
                      value={activeUnitId}
                      disabled={unitOptions.length === 0}
                      onChange={(event) => {
                        const nextUnitId = event.target.value;
                        const nextPrice = resolveProductUnitPrice(
                          selectedProd,
                          nextUnitId,
                          currencyScale,
                        );
                        setDraftLines((prev) =>
                          prev.map((row) =>
                            row.key === line.key
                              ? {
                                  ...row,
                                  productId: selectedProdId,
                                  unitId: nextUnitId,
                                  actualUnitPrice: nextPrice,
                                }
                              : row,
                          ),
                        );
                      }}
                    >
                      {unitOptions.map((opt) => (
                        <option key={opt.unitId} value={opt.unitId}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor={`draft-qty-${line.key}`}>
                      {t("invoices.qtyLineLabel", { index: idx + 1 })}
                    </Label>
                    <Input
                      id={`draft-qty-${line.key}`}
                      inputMode="decimal"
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

                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor={`draft-price-${line.key}`}>
                      {t("invoices.unitPriceLineLabel", { currency })}
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        id={`draft-price-${line.key}`}
                        inputMode="decimal"
                        value={
                          line.actualUnitPrice ||
                          (activeUnitId
                            ? resolveProductUnitPrice(selectedProd, activeUnitId, currencyScale)
                            : "")
                        }
                        onChange={(event) =>
                          setDraftLines((prev) =>
                            prev.map((row) =>
                              row.key === line.key
                                ? {
                                    ...row,
                                    productId: selectedProdId,
                                    unitId: activeUnitId,
                                    actualUnitPrice: event.target.value,
                                  }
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
                          aria-label={t("actions.removeLine", { index: idx + 1 })}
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
              );
            })}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Invoice Inspector Slide-Over Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedInvoiceId)}
        onClose={() => setSelectedInvoiceId(null)}
        title={
          selectedDetail
            ? `${selectedDetail.invoiceNumber ?? localizeStatus("DRAFT")} — ${localizeStatus(selectedDetail.status)}`
            : t("invoices.inspectorFallbackTitle")
        }
        description={
          selectedDetail
            ? t("invoices.inspectorDesc", {
                customerCode: selectedDetail.customerCode,
                customerName: selectedDetail.customerName,
                branchCode: selectedDetail.branchCode,
              })
            : undefined
        }
        testId="invoices-inspector-drawer"
        size="lg"
        footer={
          selectedDetail ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong
                className={`font-mono text-xs tabular-nums ${
                  selectedDetail.status === "DRAFT"
                    ? "text-[var(--text-secondary)]"
                    : "text-[var(--accent-interactive)]"
                }`}
              >
                {selectedDetail.status === "DRAFT"
                  ? t("invoices.draftTotalBadge", {
                      amount: formatMoneyDisplay(
                        selectedDetail.grandTotal,
                        currencyScale,
                        currency,
                      ),
                    })
                  : t("invoices.openArBadge", {
                      amount: formatMoneyDisplay(
                        selectedDetail.outstandingAmount,
                        currencyScale,
                        currency,
                      ),
                    })}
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
                    <span>{t("invoices.printReprintButton")}</span>
                  </Button>
                ) : null}
                {selectedDetail.status === "DRAFT" && canCreateSale ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    data-testid="invoice-discard-draft-button"
                    disabled={discardDraftMutation.isPending || finalizeMutation.isPending}
                    onClick={() => setDiscardDraftTarget(selectedDetail)}
                  >
                    {t("invoices.discardDraftButton")}
                  </Button>
                ) : null}
                {selectedDetail.status === "DRAFT" && canFinalize ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={finalizeMutation.isPending}
                    onClick={() => finalizeMutation.mutate(selectedDetail.id)}
                  >
                    {finalizeMutation.isPending
                      ? t("invoices.finalizing")
                      : t("invoices.finalizeInvoiceButton")}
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
                    {t("invoices.voidInvoiceButton")}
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
                    {t("invoices.issueSalesReturnButton")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedInvoiceId(null)}
                  aria-label={`${t("common.close")} ${selectedDetail.invoiceNumber ?? t("invoices.inspectorFallbackTitle")}`}
                >
                  {t("common.close")}
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {invoiceDetailQuery.isLoading ? (
          <TableSkeleton rows={5} columns={4} label={t("actions.loading")} />
        ) : !selectedDetail ? (
          <EmptyState title={t("invoices.noInvoiceSelected")} />
        ) : (
          <div className="space-y-3.5 text-xs sm:text-[13px]">
            {feedbackError ? (
              <Alert variant="destructive">
                <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}
            <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-4">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("table.status")}
                </p>
                <StatusBadge
                  status={selectedDetail.status}
                  label={localizeStatus(selectedDetail.status)}
                />
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("table.grandTotal")}
                </p>
                <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.grandTotal, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("invoices.paidReturnedLabel")}
                </p>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.paidTotal, currencyScale, currency)} /{" "}
                  {formatMoneyDisplay(selectedDetail.returnedTotal, currencyScale, currency)}
                </p>
                {compareDecimal(selectedDetail.creditedTotal, "0") > 0 ? (
                  <p className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    {t("table.credited")}:{" "}
                    {formatMoneyDisplay(selectedDetail.creditedTotal, currencyScale, currency)}
                  </p>
                ) : null}
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("invoices.outstandingBalanceLabel")}
                </p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(selectedDetail.outstandingAmount, currencyScale, currency)}
                </p>
              </div>
            </div>

            <div
              data-testid="invoice-inspector-metadata"
              className="erp-surface-subtle grid gap-x-4 gap-y-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("invoices.cashierLabel")}
                </p>
                <p className="font-medium text-[var(--text-primary)]">
                  {selectedDetail.cashierName ?? "—"}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("table.customer")}
                </p>
                <p className="font-medium text-[var(--text-primary)]">
                  <span className="font-mono text-[var(--text-secondary)]">
                    {selectedDetail.customerCode}
                  </span>{" "}
                  — {selectedDetail.customerName}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("table.branch")}
                </p>
                <p className="font-medium text-[var(--text-primary)]">
                  <span className="font-mono text-[var(--text-secondary)]">
                    {selectedDetail.branchCode}
                  </span>{" "}
                  — {selectedDetail.branchName}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("invoices.sourceLabel")}
                </p>
                <p className="font-medium text-[var(--text-primary)]">
                  {localizeStatus(selectedDetail.sourceType)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t("table.issuedAt")}
                </p>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  {formatDisplayDateTime(selectedDetail.issuedAt, locale)}
                </p>
              </div>
              {selectedDetail.finalizedAt ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("invoices.finalizedAtLabel")}
                  </p>
                  <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    {formatDisplayDateTime(selectedDetail.finalizedAt, locale)}
                  </p>
                </div>
              ) : null}
              {selectedDetail.dueAt ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("table.dueDate")}
                  </p>
                  <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    {formatDisplayDate(selectedDetail.dueAt, locale)}
                  </p>
                </div>
              ) : null}
              {selectedDetail.originalInvoiceNumber ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("invoices.originalInvoiceLabel")}
                  </p>
                  <p className="font-mono text-xs font-medium text-[var(--text-primary)]">
                    {selectedDetail.originalInvoiceNumber}
                  </p>
                </div>
              ) : null}
              {selectedDetail.voidedAt ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-[var(--status-danger-fg)]">
                    {t("invoices.voidedAtLabel")}
                  </p>
                  <p className="font-mono text-xs text-[var(--status-danger-fg)] tabular-nums">
                    {formatDisplayDateTime(selectedDetail.voidedAt, locale)}
                  </p>
                </div>
              ) : null}
              {selectedDetail.voidedByName ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-[var(--status-danger-fg)]">
                    {t("invoices.voidedByLabel")}
                  </p>
                  <p className="font-medium text-[var(--status-danger-fg)]">
                    {selectedDetail.voidedByName}
                  </p>
                </div>
              ) : null}
            </div>

            {selectedDetail.voidReason ? (
              <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]">
                <span className="font-semibold">{t("invoices.voidReasonLabel")}: </span>
                <span>{selectedDetail.voidReason}</span>
              </div>
            ) : null}

            {selectedDetail.notes ? (
              <div className="erp-surface-subtle rounded-[var(--radius-md)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">
                  {t("table.notes")}:{" "}
                </span>
                <span>{selectedDetail.notes}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              <span>
                {t("invoices.subtotalSummary", {
                  amount: formatMoneyDisplay(selectedDetail.subtotal, currencyScale, currency),
                })}
              </span>
              <span>
                {t("invoices.discountSummary", {
                  amount: formatMoneyDisplay(selectedDetail.discountTotal, currencyScale, currency),
                })}
              </span>
              <span>
                {t("invoices.taxSummary", {
                  amount: formatMoneyDisplay(selectedDetail.taxTotal, currencyScale, currency),
                })}
              </span>
            </div>

            <div>
              <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                {t("invoices.lineItemsCountHeading", {
                  count: selectedDetail.items.length,
                })}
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
                        {t("invoices.catalogPriceInline", {
                          price: formatMoneyDisplay(item.catalogUnitPrice, currencyScale, currency),
                        })}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {selectedDetail.discounts.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  {t("invoices.discountsHeading", {
                    count: selectedDetail.discounts.length,
                  })}
                </h3>
                <ul className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] text-xs">
                  {selectedDetail.discounts.map((disc) => (
                    <li key={disc.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)]">
                          {disc.discountType === "PERCENTAGE"
                            ? `${disc.discountValue}%`
                            : formatMoneyDisplay(disc.discountValue, currencyScale, currency)}
                        </p>
                        {disc.reason ? (
                          <p className="text-[11px] text-[var(--text-muted)]">{disc.reason}</p>
                        ) : null}
                      </div>
                      <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        -{formatMoneyDisplay(disc.computedAmount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selectedDetail.paymentAllocations.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  {t("invoices.paymentsHeading", {
                    count: selectedDetail.paymentAllocations.length,
                  })}
                </h3>
                <ul className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] text-xs">
                  {selectedDetail.paymentAllocations.map((alloc) => (
                    <li
                      key={alloc.id}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 font-mono font-medium text-[var(--text-primary)]">
                          <span>{alloc.paymentNumber}</span>
                          <span className="font-sans text-[11px] font-normal text-[var(--text-secondary)]">
                            · {localizeStatus(alloc.paymentMethod)}
                          </span>
                          {alloc.reversedAt ? (
                            <StatusBadge status="VOIDED" label={t("status.REVERSED")} />
                          ) : null}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {formatDisplayDateTime(alloc.createdAt, locale)}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatMoneyDisplay(alloc.allocatedAmount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selectedDetail.returns.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">
                  {t("invoices.salesReturnsHeading")}
                </h3>
                <ul className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-2.5 text-xs">
                  {selectedDetail.returns.map((ret) => (
                    <li key={ret.id} className="flex items-center justify-between gap-3">
                      <span className="font-mono font-medium">
                        {ret.returnNumber} ({localizeStatus(ret.settlementType)})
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

      {/* Discard Draft Invoice Modal */}
      <ModalDialog
        open={Boolean(discardDraftTarget)}
        onClose={() => {
          if (!discardDraftMutation.isPending) {
            setDiscardDraftTarget(null);
          }
        }}
        title={t("invoices.discardDraftModalTitle")}
        description={t("invoices.discardDraftModalDesc")}
        testId="discard-draft-invoice-modal"
      >
        <div className="space-y-4">
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={discardDraftMutation.isPending}
              onClick={() => setDiscardDraftTarget(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="confirm-discard-draft-button"
              disabled={discardDraftMutation.isPending || !discardDraftTarget}
              onClick={() => {
                if (discardDraftTarget) {
                  discardDraftMutation.mutate(discardDraftTarget.id);
                }
              }}
            >
              {discardDraftMutation.isPending
                ? t("invoices.discardingDraft")
                : t("invoices.discardDraftButton")}
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Void Invoice Modal */}
      <ModalDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={t("invoices.voidModalTitle", {
          invoiceNumber: voidTarget?.invoiceNumber ?? "",
        })}
        description={
          canVoid ? t("invoices.voidModalDescAdmin") : t("invoices.voidModalDescApproval")
        }
      >
        <form className="space-y-4" onSubmit={(event) => void handleVoidSubmit(event)}>
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("errors.voidFailed")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="void-inv-reason">{t("invoices.voidReasonLabel")}</Label>
            <Input
              id="void-inv-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder={t("invoices.voidReasonPlaceholder")}
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setVoidTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={voidMutation.isPending}>
              {voidMutation.isPending
                ? t("actions.voiding")
                : canVoid
                  ? t("actions.confirmVoid")
                  : t("invoices.authorizeVoidButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sales Return Modal */}
      <ModalDialog
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={t("invoices.returnModalTitle", {
          invoiceNumber: returnTarget?.invoiceNumber ?? "",
        })}
        description={t("invoices.returnModalDesc")}
      >
        {returnTarget ? (
          <form className="space-y-4" onSubmit={(event) => void handleReturnSubmit(event)}>
            {feedbackError ? (
              <Alert variant="destructive">
                <AlertTitle>{t("invoices.returnFailedTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}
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
                      {t("invoices.soldLabel")}{" "}
                      <QuantityDisplay
                        value={item.quantity}
                        scale={quantityScale}
                        unitCode={item.unitCode}
                      />
                    </p>
                  </div>
                  <div className="w-36 space-y-1">
                    <Label htmlFor={`ret-qty-${item.id}`} className="text-xs">
                      {t("invoices.returnQtyLabel", { unitCode: item.unitCode })}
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
              <Label htmlFor="ret-settlement">{t("invoices.settlementTypeLabel")}</Label>
              <Select
                id="ret-settlement"
                value={returnSettlementType}
                onChange={(event) =>
                  setReturnSettlementType(event.target.value as "CREDIT_NOTE" | "CASH_REFUND")
                }
              >
                <option value="CREDIT_NOTE">{t("invoices.settlementCreditNote")}</option>
                <option value="CASH_REFUND">{t("invoices.settlementCashRefund")}</option>
              </Select>
            </div>

            {returnSettlementType === "CASH_REFUND" ? (
              <div className="space-y-1.5">
                <Label htmlFor="ret-refund-method">{t("invoices.refundMethodLabel")}</Label>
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
                    {t("invoices.cashRefundHint")}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="ret-reason">{t("common.returnReason")}</Label>
              <Input
                id="ret-reason"
                value={returnReason}
                onChange={(event) => setReturnReason(event.target.value)}
                placeholder={t("invoices.returnReasonPlaceholder")}
                required
                minLength={3}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setReturnTarget(null)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={createReturnMutation.isPending}>
                {createReturnMutation.isPending
                  ? t("invoices.recordingReturn")
                  : canVoid
                    ? t("invoices.submitReturnButton")
                    : t("invoices.authorizeReturnButton")}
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
          description={t("invoices.voidApprovalDesc", {
            invoiceNumber: voidTarget.invoiceNumber ?? voidTarget.id,
          })}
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
          description={t("invoices.returnApprovalDesc", {
            invoiceNumber: returnTarget?.invoiceNumber ?? returnApprovalState.invoiceId,
          })}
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
