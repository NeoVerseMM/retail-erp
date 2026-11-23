"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { Building2, ClipboardList, Plus, Trash2 } from "lucide-react";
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
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type PurchasesTab = "orders" | "suppliers";
type SupplierPayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "OTHER";
type PoStatusFilter = "" | "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

interface DraftLineRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly orderedQuantity: string;
  readonly unitCost: string;
}

export default function PurchasesPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;
  const quantityScale = useTenantQuantityScale();

  const [activeTab, setActiveTab] = useState<PurchasesTab>("orders");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<PoStatusFilter>("");
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);
  const [poDrawerOpen, setPoDrawerOpen] = useState(false);
  const [supplierDrawerOpen, setSupplierDrawerOpen] = useState(false);

  // Supplier form
  const [supCode, setSupCode] = useState("");
  const [supName, setSupName] = useState("");
  const [supNameSecondary, setSupNameSecondary] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supTermsDays, setSupTermsDays] = useState("14");
  const [supAddress, setSupAddress] = useState("");

  // Draft PO form
  const [poBranchId, setPoBranchId] = useState("");
  const [poSupplierId, setPoSupplierId] = useState("");
  const [poDiscount, setPoDiscount] = useState("0");
  const [poNotes, setPoNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLineRow[]>([
    { key: "line-1", productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
  ]);

  // Receive & AP Payment state
  const [receiveInputs, setReceiveInputs] = useState<Record<string, string>>({});
  const [payMethod, setPayMethod] = useState<SupplierPayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-po"],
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

  const productsQuery = useQuery({
    queryKey: ["products-po"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
      }
      return data.data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units-po"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
    },
  });

  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load suppliers."));
      }
      return data;
    },
  });

  const purchasesQuery = useQuery({
    queryKey: ["purchases", searchTerm, statusFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/purchases", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load purchase orders."));
      }
      return data;
    },
  });

  const purchaseDetailQuery = useQuery({
    queryKey: ["purchase-detail", selectedPurchaseId],
    enabled: Boolean(selectedPurchaseId) && canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/purchases/{id}", {
        params: { path: { id: selectedPurchaseId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load purchase order detail."));
      }
      return data;
    },
  });

  const effectiveBranchId = poBranchId || branchesQuery.data?.[0]?.id || "";
  const effectiveSupplierId = poSupplierId || suppliersQuery.data?.data?.[0]?.id || "";
  const defaultProductId = productsQuery.data?.[0]?.id ?? "";

  const createSupplierMutation = useMutation({
    mutationFn: async () => {
      const parsedTerms = supTermsDays.trim() ? Number.parseInt(supTermsDays.trim(), 10) : 0;
      const { data, error } = await apiClient.POST("/api/v1/suppliers", {
        body: {
          code: supCode.trim().toUpperCase(),
          name: supName.trim(),
          nameSecondary: supNameSecondary.trim() || null,
          phone: supPhone.trim() || null,
          email: supEmail.trim() || null,
          address: supAddress.trim() || null,
          paymentTermsDays: Number.isNaN(parsedTerms) ? 0 : parsedTerms,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create supplier."));
      }
      return data;
    },
    onSuccess: (created) => {
      setSupCode("");
      setSupName("");
      setSupNameSecondary("");
      setSupPhone("");
      setSupEmail("");
      setSupAddress("");
      setSupplierDrawerOpen(false);
      setFeedbackError(null);
      const message = `Created supplier ${created.code} — ${created.name}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create supplier.");
    },
  });

  const createPurchaseMutation = useMutation({
    mutationFn: async () => {
      const resolvedLines = draftLines.map((line) => ({
        productId: line.productId || defaultProductId,
        ...(line.unitId ? { unitId: line.unitId } : {}),
        orderedQuantity: line.orderedQuantity.trim(),
        unitCost: line.unitCost.trim(),
        taxAmount: "0.0000",
      }));

      const { data, error } = await apiClient.POST("/api/v1/purchases", {
        body: {
          branchId: effectiveBranchId,
          supplierId: effectiveSupplierId,
          discountAmount: poDiscount.trim() || "0",
          notes: poNotes.trim() || null,
          items: resolvedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to create purchase order."));
      }
      return data;
    },
    onSuccess: (created) => {
      setPoDiscount("0");
      setPoNotes("");
      setDraftLines([
        { key: crypto.randomUUID(), productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
      ]);
      setPoDrawerOpen(false);
      setSelectedPurchaseId(created.id);
      setFeedbackError(null);
      const message = `Created draft purchase order ${created.purchaseNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create purchase order.");
    },
  });

  const receiveMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail) {
        throw new Error("Select a purchase order first.");
      }

      const itemsToReceive = detail.items
        .map((item) => {
          const override = receiveInputs[item.id]?.trim();
          const remaining = compareDecimal(item.orderedQuantity, item.receivedQuantity) > 0;
          if (!override || !remaining) {
            return null;
          }
          return {
            purchaseItemId: item.id,
            quantityToReceive: override,
          };
        })
        .filter(
          (entry): entry is { purchaseItemId: string; quantityToReceive: string } => entry !== null,
        );

      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/receive", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: itemsToReceive.length > 0 ? { items: itemsToReceive } : {},
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to receive goods."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReceiveInputs({});
      setFeedbackError(null);
      const message = `Updated ${updated.purchaseNumber} status to ${updated.status}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to receive goods.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (purchaseId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/cancel", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to cancel purchase order."));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setFeedbackError(null);
      const message = `Cancelled ${cancelled.purchaseNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", cancelled.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to cancel purchase order.");
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !payAmount.trim()) {
        throw new Error("Enter a payment amount.");
      }
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/payments", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": crypto.randomUUID() },
        },
        body: {
          paymentMethod: payMethod,
          amount: payAmount.trim(),
          referenceNo: payRef.trim() || null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to record supplier payment."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setPayAmount("");
      setPayRef("");
      setFeedbackError(null);
      const message = `Recorded payment on ${updated.purchaseNumber}. Outstanding: ${formatMoneyDisplay(
        updated.outstandingAmount,
        currencyScale,
        currency,
      )}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to record payment.");
    },
  });

  function handleCreatePoSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveSupplierId) {
      setFeedbackError("Select both a receiving branch and supplier first.");
      return;
    }
    if (
      draftLines.some(
        (line) => !(line.productId || defaultProductId) || !line.orderedQuantity || !line.unitCost,
      )
    ) {
      setFeedbackError("Every purchase line requires a product, quantity, and unit cost.");
      return;
    }
    createPurchaseMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="purchases.read" />;
  }

  const purchases = purchasesQuery.data?.data ?? [];
  const suppliers = suppliersQuery.data?.data ?? [];
  const detail = purchaseDetailQuery.data;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.supplyChain}
        title={t.pages.purchases.title}
        subtitle={t.pages.purchases.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Purchasing views"
              className="flex items-center rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
            >
              <button
                type="button"
                aria-pressed={activeTab === "orders"}
                onClick={() => setActiveTab("orders")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "orders"
                    ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <ClipboardList className="size-3.5" aria-hidden="true" />
                <span>Purchase Orders</span>
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "suppliers"}
                onClick={() => setActiveTab("suppliers")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "suppliers"
                    ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                <Building2 className="size-3.5" aria-hidden="true" />
                <span>Suppliers & AP</span>
              </button>
            </div>

            {canWrite ? (
              activeTab === "orders" ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="purchases-new-po-button"
                  onClick={() => setPoDrawerOpen(true)}
                  className="gap-1.5"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{t.actions.createPo}</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  data-testid="purchases-new-supplier-button"
                  onClick={() => setSupplierDrawerOpen(true)}
                  className="gap-1.5"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>New Supplier</span>
                </Button>
              )
            ) : null}
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Procurement error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Procurement updated</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {activeTab === "suppliers" ? (
        <Card>
          <CardHeader>
            <CardTitle id="suppliers-heading" className="text-base">
              Suppliers & Payable Balances
            </CardTitle>
            <CardDescription>
              Track supplier payment terms and live outstanding accounts payable.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {suppliersQuery.isLoading ? (
              <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
            ) : suppliers.length === 0 ? (
              <EmptyState
                title={t.emptyStates.noRecords}
                actionLabel={canWrite ? "New Supplier" : undefined}
                onAction={canWrite ? () => setSupplierDrawerOpen(true) : undefined}
              />
            ) : (
              <ResponsiveTableWrapper headingId="suppliers-heading" mode="scroll">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.code}</th>
                      <th>{t.table.name}</th>
                      <th>{t.table.phone}</th>
                      <th>Terms</th>
                      <th>Outstanding AP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.map((sup) => {
                      const supLabel = formatBilingualName(sup.name, sup.nameSecondary);
                      return (
                        <tr key={sup.id}>
                          <td
                            data-label={t.table.code}
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {sup.code}
                          </td>
                          <td data-label={t.table.name}>
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {supLabel.primary}
                            </div>
                            {supLabel.secondary ? (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {supLabel.secondary}
                              </div>
                            ) : null}
                          </td>
                          <td
                            data-label={t.table.phone}
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {sup.phone ?? "—"}
                          </td>
                          <td data-label="Terms" className="whitespace-nowrap tabular-nums">
                            {sup.paymentTermsDays} days
                          </td>
                          <td
                            data-label="Outstanding AP"
                            className="font-mono font-semibold whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(sup.outstandingApBalance, currencyScale, currency)}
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
      ) : (
        <div className="space-y-4">
          <FilterToolbar
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="po-search"
            searchLabel="Search PO or supplier"
            searchPlaceholder="PO number or supplier name..."
            summaryText={`${purchases.length} orders`}
            filters={
              <div className="flex items-center gap-2">
                <Label htmlFor="po-status-filter" className="sr-only">
                  Status
                </Label>
                <select
                  id="po-status-filter"
                  aria-label="Status"
                  className={`${SELECT_FIELD_CLASSNAME} w-44`}
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as PoStatusFilter)}
                >
                  <option value="">All statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="PARTIALLY_RECEIVED">Partially Received</option>
                  <option value="RECEIVED">Received</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
            }
          />

          <Card>
            <CardHeader>
              <CardTitle id="po-list-heading" className="text-base">
                Purchase Orders
              </CardTitle>
              <CardDescription>
                Select any PO to inspect line items, receive stock into inventory, or post AP
                payments.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {purchasesQuery.isLoading ? (
                <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
              ) : purchases.length === 0 ? (
                <EmptyState
                  title={t.emptyStates.noRecords}
                  description={t.emptyStates.tryDifferentFilter}
                  actionLabel={canWrite ? t.actions.createPo : undefined}
                  onAction={canWrite ? () => setPoDrawerOpen(true) : undefined}
                />
              ) : (
                <ResponsiveTableWrapper headingId="po-list-heading" mode="scroll">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>PO #</th>
                        <th>{t.table.branch}</th>
                        <th>{t.table.supplier}</th>
                        <th>{t.table.status}</th>
                        <th>{t.table.total}</th>
                        <th>Paid</th>
                        <th>{t.table.balance}</th>
                        <th>{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {purchases.map((po) => (
                        <tr key={po.id}>
                          <td
                            data-label="PO #"
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {po.purchaseNumber}
                          </td>
                          <td
                            data-label={t.table.branch}
                            className="font-mono text-xs whitespace-nowrap"
                          >
                            {po.branchCode}
                          </td>
                          <td data-label={t.table.supplier}>
                            {po.supplierCode} — {po.supplierName}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge status={po.status} label={localizeStatus(po.status)} />
                          </td>
                          <td
                            data-label={t.table.total}
                            className="font-mono whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(po.totalAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label="Paid"
                            className="font-mono whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(po.paidAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t.table.balance}
                            className="font-mono font-semibold whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(po.outstandingAmount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.actions}>
                            <Button
                              type="button"
                              size="sm"
                              variant={selectedPurchaseId === po.id ? "default" : "outline"}
                              onClick={() => {
                                setSelectedPurchaseId(po.id);
                                setReceiveInputs({});
                              }}
                            >
                              {selectedPurchaseId === po.id ? "Inspecting" : "Inspect"}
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

      {/* Create Supplier Drawer */}
      <SlideOverDrawer
        open={supplierDrawerOpen}
        onClose={() => setSupplierDrawerOpen(false)}
        title="Add Supplier"
        description="Register a hardware or electrical supplier with AP payment terms."
        testId="purchases-create-supplier-drawer"
      >
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            createSupplierMutation.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="sup-code">Supplier code</Label>
            <Input
              id="sup-code"
              value={supCode}
              onChange={(event) => setSupCode(event.target.value)}
              placeholder="SUP-MAIN"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-name">Supplier name</Label>
            <Input
              id="sup-name"
              value={supName}
              onChange={(event) => setSupName(event.target.value)}
              placeholder="Shwe Taung Wholesale"
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sup-name-secondary">{t.common.secondaryNameLabel}</Label>
            <Input
              id="sup-name-secondary"
              value={supNameSecondary}
              onChange={(event) => setSupNameSecondary(event.target.value)}
              placeholder={t.common.secondaryNamePlaceholder}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-phone">Phone (optional)</Label>
            <Input
              id="sup-phone"
              value={supPhone}
              onChange={(event) => setSupPhone(event.target.value)}
              placeholder="09400000100"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-email">Email (optional)</Label>
            <Input
              id="sup-email"
              type="email"
              value={supEmail}
              onChange={(event) => setSupEmail(event.target.value)}
              placeholder="ap@supplier.mm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-terms">Payment terms (days)</Label>
            <Input
              id="sup-terms"
              type="number"
              value={supTermsDays}
              onChange={(event) => setSupTermsDays(event.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sup-address">Address (optional)</Label>
            <Input
              id="sup-address"
              value={supAddress}
              onChange={(event) => setSupAddress(event.target.value)}
              placeholder="Industrial Zone, Yangon"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setSupplierDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createSupplierMutation.isPending}>
              {createSupplierMutation.isPending ? "Saving..." : "Create Supplier"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Create Draft PO Drawer */}
      <SlideOverDrawer
        open={poDrawerOpen}
        onClose={() => setPoDrawerOpen(false)}
        title="Create Draft Purchase Order"
        description="Draft POs reserve line costs without posting inventory until goods are received."
        testId="purchases-create-po-drawer"
        size="lg"
      >
        <form onSubmit={handleCreatePoSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="po-branch">Receiving Branch</Label>
              <select
                id="po-branch"
                className={SELECT_FIELD_CLASSNAME}
                value={effectiveBranchId}
                onChange={(event) => setPoBranchId(event.target.value)}
                required
              >
                {(branchesQuery.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-supplier">Supplier</Label>
              <select
                id="po-supplier"
                className={SELECT_FIELD_CLASSNAME}
                value={effectiveSupplierId}
                onChange={(event) => setPoSupplierId(event.target.value)}
                required
              >
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.code} — {formatBilingualName(sup.name, sup.nameSecondary).combined}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-discount">Header discount ({currency})</Label>
              <Input
                id="po-discount"
                value={poDiscount}
                onChange={(event) => setPoDiscount(event.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-notes">Notes</Label>
              <Input
                id="po-notes"
                value={poNotes}
                onChange={(event) => setPoNotes(event.target.value)}
                placeholder="Batch replenishment"
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Order Line Items
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraftLines((prev) => [
                    ...prev,
                    {
                      key: crypto.randomUUID(),
                      productId: defaultProductId,
                      unitId: "",
                      orderedQuantity: "1",
                      unitCost: "",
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
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="space-y-1 sm:col-span-5">
                  <Label htmlFor={`po-line-prod-${line.key}`}>Product #{idx + 1}</Label>
                  <select
                    id={`po-line-prod-${line.key}`}
                    className={SELECT_FIELD_CLASSNAME}
                    value={line.productId || defaultProductId}
                    onChange={(event) =>
                      setDraftLines((prev) =>
                        prev.map((entry) =>
                          entry.key === line.key
                            ? { ...entry, productId: event.target.value }
                            : entry,
                        ),
                      )
                    }
                  >
                    {(productsQuery.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                        {p.baseUnitCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={`po-line-unit-${line.key}`}>Unit (optional)</Label>
                  <select
                    id={`po-line-unit-${line.key}`}
                    className={SELECT_FIELD_CLASSNAME}
                    value={line.unitId}
                    onChange={(event) =>
                      setDraftLines((prev) =>
                        prev.map((entry) =>
                          entry.key === line.key ? { ...entry, unitId: event.target.value } : entry,
                        ),
                      )
                    }
                  >
                    <option value="">Base unit</option>
                    {(unitsQuery.data ?? []).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={`po-line-qty-${line.key}`}>Ordered qty</Label>
                  <Input
                    id={`po-line-qty-${line.key}`}
                    value={line.orderedQuantity}
                    onChange={(event) =>
                      setDraftLines((prev) =>
                        prev.map((entry) =>
                          entry.key === line.key
                            ? { ...entry, orderedQuantity: event.target.value }
                            : entry,
                        ),
                      )
                    }
                    className="font-mono tabular-nums"
                    required
                  />
                </div>

                <div className="space-y-1 sm:col-span-3">
                  <Label htmlFor={`po-line-cost-${line.key}`}>Unit cost ({currency})</Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      id={`po-line-cost-${line.key}`}
                      value={line.unitCost}
                      onChange={(event) =>
                        setDraftLines((prev) =>
                          prev.map((entry) =>
                            entry.key === line.key
                              ? { ...entry, unitCost: event.target.value }
                              : entry,
                          ),
                        )
                      }
                      className="font-mono tabular-nums"
                      required
                    />
                    {draftLines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove line ${idx + 1}`}
                        onClick={() =>
                          setDraftLines((prev) => prev.filter((entry) => entry.key !== line.key))
                        }
                        className="shrink-0 text-rose-600 dark:text-rose-400"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setPoDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={createPurchaseMutation.isPending}>
              {createPurchaseMutation.isPending ? "Creating..." : "Create Draft PO"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>

      {/* PO Inspector Drawer (auto-opens on new PO or row Inspect) */}
      <SlideOverDrawer
        open={Boolean(selectedPurchaseId)}
        onClose={() => setSelectedPurchaseId(null)}
        title={detail ? `Purchase Order ${detail.purchaseNumber}` : "Purchase Order Inspector"}
        description={
          detail
            ? `${detail.supplierCode} — ${detail.supplierName} · Branch ${detail.branchCode}`
            : undefined
        }
        testId="purchases-inspector-drawer"
        size="lg"
      >
        {detail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <StatusBadge status={detail.status} label={localizeStatus(detail.status)} />
              <div className="flex flex-wrap gap-4 text-xs font-mono tabular-nums">
                <span>
                  Total:{" "}
                  <strong>{formatMoneyDisplay(detail.totalAmount, currencyScale, currency)}</strong>
                </span>
                <span>
                  Paid:{" "}
                  <strong>{formatMoneyDisplay(detail.paidAmount, currencyScale, currency)}</strong>
                </span>
                <span>
                  Outstanding:{" "}
                  <strong>
                    {formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency)}
                  </strong>
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3
                id="po-detail-lines-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Line Items & Goods Receiving
              </h3>
              <ResponsiveTableWrapper headingId="po-detail-lines-heading" mode="scroll">
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.name}</th>
                      <th>{t.table.unit}</th>
                      <th>Ordered</th>
                      <th>Received</th>
                      <th>Unit Cost</th>
                      <th>Receive Now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => {
                      const isDone =
                        compareDecimal(item.orderedQuantity, item.receivedQuantity) <= 0;
                      return (
                        <tr key={item.id}>
                          <td data-label={t.table.name}>
                            <span className="font-mono text-xs whitespace-nowrap">{item.sku}</span>{" "}
                            — {item.productName}
                          </td>
                          <td data-label={t.table.unit} className="text-xs whitespace-nowrap">
                            {item.unitCode} (×{" "}
                            {formatQuantityDisplay(item.conversionFactor, quantityScale)})
                          </td>
                          <td
                            data-label="Ordered"
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatQuantityDisplay(item.orderedQuantity, quantityScale)}
                          </td>
                          <td
                            data-label="Received"
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatQuantityDisplay(item.receivedQuantity, quantityScale)}
                          </td>
                          <td
                            data-label="Unit Cost"
                            className="font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(item.unitCost, currencyScale, currency)}
                          </td>
                          <td data-label="Receive Now">
                            {isDone ? (
                              <StatusBadge status="RECEIVED" label="Completed" />
                            ) : (
                              <Input
                                aria-label={`Receive quantity for ${item.sku}`}
                                placeholder="All remaining"
                                value={receiveInputs[item.id] ?? ""}
                                onChange={(event) =>
                                  setReceiveInputs((prev) => ({
                                    ...prev,
                                    [item.id]: event.target.value,
                                  }))
                                }
                                className="h-8 w-28 font-mono text-xs tabular-nums"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {canWrite && (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") ? (
                <div className="flex flex-wrap justify-between gap-2 pt-1">
                  {detail.status === "DRAFT" ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={cancelMutation.isPending}
                      onClick={() => cancelMutation.mutate(detail.id)}
                    >
                      {cancelMutation.isPending ? "Cancelling..." : "Cancel PO"}
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={receiveMutation.isPending}
                    onClick={() => receiveMutation.mutate()}
                  >
                    {receiveMutation.isPending ? "Receiving..." : "Receive Goods"}
                  </Button>
                </div>
              ) : null}
            </div>

            {canWrite &&
            compareDecimal(detail.outstandingAmount, "0") > 0 &&
            detail.status !== "CANCELLED" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  paymentMutation.mutate();
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Supplier Accounts Payable Settlement
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="pay-method">Payment Method</Label>
                    <select
                      id="pay-method"
                      className={SELECT_FIELD_CLASSNAME}
                      value={payMethod}
                      onChange={(event) => setPayMethod(event.target.value as SupplierPayMethod)}
                    >
                      <option value="CASH">{localizeStatus("CASH")}</option>
                      <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                      <option value="CARD">{localizeStatus("CARD")}</option>
                      <option value="OTHER">{localizeStatus("OTHER")}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pay-amount">Payment amount ({currency})</Label>
                    <Input
                      id="pay-amount"
                      value={payAmount}
                      onChange={(event) => setPayAmount(event.target.value)}
                      placeholder={detail.outstandingAmount}
                      className="font-mono tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pay-ref">Reference no (optional)</Label>
                    <Input
                      id="pay-ref"
                      value={payRef}
                      onChange={(event) => setPayRef(event.target.value)}
                      placeholder="KBZ-88421"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={paymentMutation.isPending}>
                    {paymentMutation.isPending ? "Recording..." : "Record Supplier Payment"}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : (
          <TableSkeleton rows={4} columns={4} label={t.actions.loading} />
        )}
      </SlideOverDrawer>
    </div>
  );
}
