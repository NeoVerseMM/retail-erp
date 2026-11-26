"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  compareDecimal,
  generateSafeUuid,
  QUANTITY_SCALE,
  subtractMoney,
  sumMoney,
} from "@retail-erp/shared-utils";
import {
  CheckCircle2,
  Clock,
  ClipboardList,
  PackageMinus,
  Plus,
  Receipt,
  Star,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { SupplierPaymentDrawer } from "@/features/purchases/supplier-payment-drawer";
import { SupplierStatementDrawer } from "@/features/purchases/supplier-statement-drawer";
import { computeDerivedDueDate } from "@/features/purchases/credit-helpers";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type PurchasesTab = "orders" | "suppliers" | "payments";
type SupplierPayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "OTHER";
type PoStatusFilter = "" | "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";

const PO_STATUS_CHIPS: readonly { readonly value: PoStatusFilter; readonly label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "PARTIALLY_RECEIVED", label: "Partial" },
  { value: "RECEIVED", label: "Received" },
  { value: "CANCELLED", label: "Cancelled" },
];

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
  const canApprove = hasPermission("purchases.approve");
  const canPaySupplier = hasPermission("suppliers.payments.write");
  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [activeTab, setActiveTab] = useState<PurchasesTab>("orders");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<PoStatusFilter>("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [suppliersApOnly, setSuppliersApOnly] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);
  const [poDrawerOpen, setPoDrawerOpen] = useState(false);
  const [supplierDrawerOpen, setSupplierDrawerOpen] = useState(false);
  const [paymentDrawerOpen, setPaymentDrawerOpen] = useState(false);
  const [paymentDefaultSupplierId, setPaymentDefaultSupplierId] = useState<string | null>(null);
  const [statementSupplier, setStatementSupplier] = useState<{
    readonly id: string;
    readonly label: string;
  } | null>(null);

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

  // Receive, Invoice, AP Payment & Return state
  const [receiveInputs, setReceiveInputs] = useState<Record<string, string>>({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [payMethod, setPayMethod] = useState<SupplierPayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");
  const [paySupplierInvoiceId, setPaySupplierInvoiceId] = useState("");

  // Supplier Products (M:N) Drawer state
  const [selectedSupplierForProducts, setSelectedSupplierForProducts] = useState<{
    readonly id: string;
    readonly code: string;
    readonly name: string;
  } | null>(null);
  const [supLinkProductId, setSupLinkProductId] = useState("");
  const [supLinkVendorSku, setSupLinkVendorSku] = useState("");
  const [supLinkLastPrice, setSupLinkLastPrice] = useState("");
  const [supLinkLeadDays, setSupLinkLeadDays] = useState("");
  const [supLinkPreferred, setSupLinkPreferred] = useState(false);

  // Supplier Invoice form state
  const [sinvGrnId, setSinvGrnId] = useState("");
  const [sinvRefNo, setSinvRefNo] = useState("");
  const [sinvCreditTermDays, setSinvCreditTermDays] = useState("");
  const [sinvSubtotal, setSinvSubtotal] = useState("");
  const [sinvDiscount, setSinvDiscount] = useState("0.00");
  const [sinvTax, setSinvTax] = useState("0.00");

  // Purchase Return form state
  const [returnReason, setReturnReason] = useState("");
  const [returnInvoiceId, setReturnInvoiceId] = useState("");
  const [returnInputs, setReturnInputs] = useState<Record<string, string>>({});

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

  const supplierDuesQuery = useQuery({
    queryKey: ["supplier-dues"],
    enabled: canRead && canReadReports,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/supplier-dues", {
        params: { query: { horizonDays: 60 } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load upcoming supplier dues."));
      }
      return data;
    },
  });

  const supplierPaymentsQuery = useQuery({
    queryKey: ["supplier-payments", searchTerm],
    enabled: canRead && activeTab === "payments",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/supplier-payments", {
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
        throw new Error(extractApiErrorMessage(error, "Failed to load supplier payments."));
      }
      return data;
    },
  });

  const supplierProductsQuery = useQuery({
    queryKey: ["supplier-products", selectedSupplierForProducts?.id],
    enabled: Boolean(selectedSupplierForProducts) && canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers/{id}/products", {
        params: { path: { id: selectedSupplierForProducts!.id } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load supplier products."));
      }
      return data;
    },
  });

  const activeBranches = useMemo(
    () => filterActiveBranches(branchesQuery.data),
    [branchesQuery.data],
  );
  const showBranchSelector = activeBranches.length > 1;
  const effectiveBranchId =
    poBranchId || activeBranches.find((b) => b.isDefault)?.id || activeBranches[0]?.id || "";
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
        taxAmount: "0.00",
      }));

      const { data, error } = await apiClient.POST("/api/v1/purchases", {
        body: {
          branchId: effectiveBranchId,
          supplierId: effectiveSupplierId,
          discountAmount: poDiscount.trim() || "0",
          notes: poNotes.trim() || null,
          submitForApproval: false,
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
        { key: generateSafeUuid(), productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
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
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          ...(itemsToReceive.length > 0 ? { items: itemsToReceive } : {}),
          ...(receiveNotes.trim() ? { notes: receiveNotes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to receive goods."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setReceiveInputs({});
      setReceiveNotes("");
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
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          paymentMethod: payMethod,
          amount: payAmount.trim(),
          referenceNo: payRef.trim() || null,
          supplierInvoiceId: paySupplierInvoiceId || null,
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
      setPaySupplierInvoiceId("");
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

  const approvePurchaseMutation = useMutation({
    mutationFn: async (purchaseId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/approve", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to approve purchase order."));
      }
      return data;
    },
    onSuccess: (approved) => {
      setFeedbackError(null);
      const message = `Approved purchase order ${approved.purchaseNumber} for goods receiving.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", approved.id] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to approve purchase order.");
    },
  });

  const createSupplierInvoiceMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !sinvSubtotal.trim()) {
        throw new Error("Enter a supplier invoice subtotal.");
      }
      const parsedCreditDays = sinvCreditTermDays.trim()
        ? Number.parseInt(sinvCreditTermDays.trim(), 10)
        : undefined;
      if (
        parsedCreditDays !== undefined &&
        (!Number.isFinite(parsedCreditDays) || parsedCreditDays < 0 || parsedCreditDays > 3650)
      ) {
        throw new Error("Credit term days must be an integer between 0 and 3650.");
      }
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/invoices", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          goodsReceiptId: sinvGrnId || null,
          supplierReferenceNo: sinvRefNo.trim() || null,
          ...(parsedCreditDays !== undefined ? { creditTermDays: parsedCreditDays } : {}),
          subtotal: sinvSubtotal.trim(),
          discountAmount: sinvDiscount.trim() || "0.00",
          taxTotal: sinvTax.trim() || "0.00",
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to record supplier invoice."));
      }
      return data;
    },
    onSuccess: (created) => {
      setSinvGrnId("");
      setSinvRefNo("");
      setSinvCreditTermDays("");
      setSinvSubtotal("");
      setSinvDiscount("0.00");
      setSinvTax("0.00");
      setFeedbackError(null);
      const message = `Recorded supplier invoice ${created.invoiceNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", selectedPurchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to record supplier invoice.");
    },
  });

  const voidSupplierInvoiceMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/supplier-invoices/{id}/void", {
        params: { path: { id: invoiceId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to void supplier invoice."));
      }
      return data;
    },
    onSuccess: (voided) => {
      setFeedbackError(null);
      const message = `Voided supplier invoice ${voided.invoiceNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", selectedPurchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to void supplier invoice.");
    },
  });

  const createPurchaseReturnMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !returnReason.trim()) {
        throw new Error("Enter a purchase return reason.");
      }
      const items = detail.items
        .map((item) => {
          const raw = returnInputs[item.id]?.trim();
          if (!raw) {
            return null;
          }
          try {
            if (compareDecimal(raw, "0") <= 0) {
              return null;
            }
          } catch {
            throw new Error(`Invalid return quantity for ${item.sku}.`);
          }
          return {
            purchaseItemId: item.id,
            quantityToReturn: raw,
          };
        })
        .filter(
          (entry): entry is { purchaseItemId: string; quantityToReturn: string } => entry !== null,
        );

      if (items.length === 0) {
        throw new Error("Enter at least one quantity to return.");
      }

      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/returns", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          supplierInvoiceId: returnInvoiceId || null,
          reason: returnReason.trim(),
          items,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to record purchase return."));
      }
      return data;
    },
    onSuccess: (created) => {
      setReturnReason("");
      setReturnInvoiceId("");
      setReturnInputs({});
      setFeedbackError(null);
      const message = `Recorded purchase return ${created.returnNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", selectedPurchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to record purchase return.");
    },
  });

  const linkSupplierProductMutation = useMutation({
    mutationFn: async () => {
      if (!selectedSupplierForProducts || !supLinkProductId) {
        throw new Error("Select a product to link.");
      }
      const parsedLead = supLinkLeadDays.trim()
        ? Number.parseInt(supLinkLeadDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error("Lead time days must be a non-negative integer.");
      }
      const { data, error } = await apiClient.POST("/api/v1/suppliers/{id}/products", {
        params: { path: { id: selectedSupplierForProducts.id } },
        body: {
          productId: supLinkProductId,
          supplierProductCode: supLinkVendorSku.trim() || null,
          lastPurchasePrice: supLinkLastPrice.trim() || null,
          leadTimeDays: parsedLead,
          isPreferred: supLinkPreferred,
          isActive: true,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to link product to supplier."));
      }
      return data;
    },
    onSuccess: (linked) => {
      setSupLinkProductId("");
      setSupLinkVendorSku("");
      setSupLinkLastPrice("");
      setSupLinkLeadDays("");
      setSupLinkPreferred(false);
      setFeedbackError(null);
      const message = `Linked ${linked.sku} to supplier ${linked.supplierCode}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to link supplier product.");
    },
  });

  const toggleSupPreferredMutation = useMutation({
    mutationFn: async (input: {
      supplierId: string;
      productId: string;
      nextPreferred: boolean;
    }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
        body: { isPreferred: input.nextPreferred },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update preferred flag."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.isPreferred
        ? `Marked ${updated.supplierCode} as preferred for ${updated.sku}.`
        : `Cleared preferred flag for ${updated.sku}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update supplier product.");
    },
  });

  const unlinkSupplierProductMutation = useMutation({
    mutationFn: async (input: { supplierId: string; productId: string }) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, "Unable to unlink product."));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      const message = "Removed product link from supplier.";
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to unlink product.");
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

  const normalizedSupplierSearch = supplierSearch.trim().toLowerCase();
  const visibleSuppliers = suppliers.filter((sup) => {
    const matchesSearch =
      !normalizedSupplierSearch ||
      sup.code.toLowerCase().includes(normalizedSupplierSearch) ||
      sup.name.toLowerCase().includes(normalizedSupplierSearch) ||
      (sup.nameSecondary ?? "").toLowerCase().includes(normalizedSupplierSearch) ||
      (sup.phone ?? "").toLowerCase().includes(normalizedSupplierSearch);
    const hasAp = (() => {
      try {
        return compareDecimal(sup.outstandingApBalance, "0") > 0;
      } catch {
        return false;
      }
    })();
    return matchesSearch && (!suppliersApOnly || hasAp);
  });

  const awaitingReceivingCount = purchases.filter(
    (po) => po.status === "DRAFT" || po.status === "PARTIALLY_RECEIVED",
  ).length;
  const visiblePoOutstandingAp = sumMoney(
    purchases.map((po) => po.outstandingAmount),
    currencyScale,
  );
  const totalSupplierAp = sumMoney(
    suppliers.map((sup) => sup.outstandingApBalance),
    currencyScale,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        compact
        title={t.pages.purchases.title}
        subtitle={t.pages.purchases.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <SegmentedControl<PurchasesTab>
              ariaLabel="Purchasing views"
              size="md"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "orders", label: "Purchase Orders" },
                { value: "suppliers", label: "Suppliers & AP" },
                { value: "payments", label: "Supplier Payments" },
              ]}
            />

            {activeTab === "payments" ? (
              canPaySupplier ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="purchases-record-supplier-payment-button"
                  onClick={() => {
                    setPaymentDefaultSupplierId(null);
                    setPaymentDrawerOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <Wallet className="size-4" aria-hidden="true" />
                  <span>Pay Supplier</span>
                </Button>
              ) : null
            ) : canWrite ? (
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

      <MetricStrip
        ariaLabel="Procurement and AP summary"
        items={[
          {
            id: "po-total-count",
            label: "Replenishment POs",
            value: purchasesQuery.data?.meta.totalItems ?? purchases.length,
            detail: "Tracked stock restocks",
            tone: "accent",
            icon: <ClipboardList className="size-4" />,
            active: activeTab === "orders" && !statusFilter,
            onClick: () => {
              setActiveTab("orders");
              setStatusFilter("");
            },
          },
          {
            id: "po-awaiting-receiving",
            label: "Awaiting Receiving",
            value: awaitingReceivingCount,
            detail: "Draft or partial receipts",
            tone: awaitingReceivingCount > 0 ? "warning" : "neutral",
            icon: <Clock className="size-4" />,
            active: activeTab === "orders" && statusFilter === "DRAFT",
            onClick: () => {
              setActiveTab("orders");
              setStatusFilter((prev) => (prev === "DRAFT" ? "" : "DRAFT"));
            },
          },
          {
            id: "po-visible-ap",
            label: "Visible PO Open AP",
            value: formatMoneyDisplay(visiblePoOutstandingAp, currencyScale, currency),
            detail: "Unpaid PO balances",
            tone: compareDecimal(visiblePoOutstandingAp, "0") > 0 ? "warning" : "neutral",
            icon: <Truck className="size-4" />,
          },
          {
            id: "suppliers-ap-total",
            label: "Supplier AP Balance",
            value: formatMoneyDisplay(totalSupplierAp, currencyScale, currency),
            detail: `${suppliers.length} suppliers`,
            icon: <Wallet className="size-4" />,
            active: activeTab === "suppliers",
            onClick: () => setActiveTab("suppliers"),
          },
        ]}
      />

      {canReadReports &&
      supplierDuesQuery.data &&
      compareDecimal(supplierDuesQuery.data.summary.totalOutstanding, "0") > 0 ? (
        <Card className="p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div>
              <h2 className="text-xs font-semibold tracking-wider text-[var(--text-secondary)] uppercase">
                Upcoming Supplier Dues (Next 60 Days)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {supplierDuesQuery.data.summary.overdueCount} overdue ·{" "}
                {supplierDuesQuery.data.summary.upcomingWithinHorizonCount} due within 60 days
              </p>
            </div>
            {canPaySupplier ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setPaymentDefaultSupplierId(null);
                  setPaymentDrawerOpen(true);
                }}
                className="gap-1.5"
              >
                <Wallet className="size-3.5" aria-hidden="true" />
                <span>Pay Supplier Bills</span>
              </Button>
            ) : null}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-4">
            <div className="erp-surface-subtle rounded-[var(--radius-sm)] px-3 py-2">
              <p className="text-[11px] font-medium text-[var(--status-danger-fg)]">Overdue</p>
              <p className="font-mono text-sm font-bold text-[var(--status-danger-fg)] tabular-nums">
                {formatMoneyDisplay(
                  supplierDuesQuery.data.summary.overdueTotal,
                  currencyScale,
                  currency,
                )}
              </p>
            </div>
            <div className="erp-surface-subtle rounded-[var(--radius-sm)] px-3 py-2">
              <p className="text-[11px] font-medium text-[var(--status-warning-fg)]">
                Due ≤ 7 days
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums">
                {formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn7DaysTotal,
                  currencyScale,
                  currency,
                )}
              </p>
            </div>
            <div className="erp-surface-subtle rounded-[var(--radius-sm)] px-3 py-2">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Due ≤ 30 days</p>
              <p className="font-mono text-sm font-semibold tabular-nums">
                {formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn30DaysTotal,
                  currencyScale,
                  currency,
                )}
              </p>
            </div>
            <div className="erp-surface-subtle rounded-[var(--radius-sm)] px-3 py-2">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">Due ≤ 60 days</p>
              <p className="font-mono text-sm font-semibold tabular-nums">
                {formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn60DaysTotal,
                  currencyScale,
                  currency,
                )}
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === "payments" ? (
        <Card variant="worklist">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
            <div>
              <h2
                id="supplier-payments-heading"
                className="text-sm font-semibold text-[var(--text-primary)] sm:text-base"
              >
                Supplier Payment Vouchers (SPAY)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Multi-invoice supplier AP settlements (allocated oldest due first or explicitly).
              </p>
            </div>
          </div>

          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="supplier-payments-search"
            searchLabel="Search supplier payments"
            searchPlaceholder="SPAY #, supplier, or reference..."
            summaryText={`${supplierPaymentsQuery.data?.data.length ?? 0} payments`}
          />

          <CardContent className="p-0">
            {supplierPaymentsQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={7} label={t.actions.loading} />
              </div>
            ) : (supplierPaymentsQuery.data?.data.length ?? 0) === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t.emptyStates.noRecords}
                  actionLabel={canPaySupplier ? "Pay Supplier" : undefined}
                  onAction={
                    canPaySupplier
                      ? () => {
                          setPaymentDefaultSupplierId(null);
                          setPaymentDrawerOpen(true);
                        }
                      : undefined
                  }
                />
              </div>
            ) : (
              <ResponsiveTableWrapper
                headingId="supplier-payments-heading"
                mode="scroll"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>Payment #</th>
                      <th>Date</th>
                      <th className="min-w-[180px]">{t.table.supplier}</th>
                      <th>{t.table.method}</th>
                      <th>Allocations</th>
                      <th>Ref #</th>
                      <th className="text-end">{t.table.amount}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(supplierPaymentsQuery.data?.data ?? []).map((spay) => (
                      <tr key={spay.id}>
                        <td
                          data-label="Payment #"
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {spay.paymentNumber}
                        </td>
                        <td data-label="Date" className="font-mono text-xs whitespace-nowrap">
                          {spay.paidAt.slice(0, 10)}
                        </td>
                        <td data-label={t.table.supplier} className="min-w-[180px] text-xs">
                          <span className="font-mono">{spay.supplierCode}</span> —{" "}
                          {spay.supplierName}
                        </td>
                        <td data-label={t.table.method} className="text-xs whitespace-nowrap">
                          {localizeStatus(spay.paymentMethod)}
                        </td>
                        <td data-label="Allocations" className="font-mono text-xs">
                          {spay.allocations
                            .map((alloc) => alloc.supplierInvoiceNumber ?? alloc.purchaseNumber)
                            .join(", ") || "—"}
                        </td>
                        <td data-label="Ref #" className="font-mono text-xs whitespace-nowrap">
                          {spay.referenceNo ?? "—"}
                        </td>
                        <td
                          data-label={t.table.amount}
                          className="text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(spay.totalAmount, currencyScale, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>
      ) : activeTab === "suppliers" ? (
        <Card variant="worklist">
          <div className="border-b border-[var(--border-subtle)] px-4 pt-3 pb-2">
            <h2
              id="suppliers-heading"
              className="text-sm font-semibold text-[var(--text-primary)] sm:text-base"
            >
              Suppliers &amp; Payable Balances
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Track supplier payment terms and live outstanding accounts payable.
            </p>
          </div>

          <FilterToolbar
            embedded
            searchValue={supplierSearch}
            onSearchChange={setSupplierSearch}
            searchInputId="suppliers-search"
            searchLabel="Search suppliers"
            searchPlaceholder="Code, supplier name, Burmese name, or phone..."
            summaryText={`${visibleSuppliers.length} of ${suppliers.length} suppliers`}
            filters={
              <button
                type="button"
                aria-pressed={suppliersApOnly}
                onClick={() => setSuppliersApOnly((prev) => !prev)}
                className="erp-chip"
              >
                Open AP only
              </button>
            }
          />

          <CardContent className="p-0">
            {suppliersQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
              </div>
            ) : visibleSuppliers.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t.emptyStates.noRecords}
                  actionLabel={canWrite ? "New Supplier" : undefined}
                  onAction={canWrite ? () => setSupplierDrawerOpen(true) : undefined}
                />
              </div>
            ) : (
              <ResponsiveTableWrapper
                headingId="suppliers-heading"
                mode="scroll"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.code}</th>
                      <th className="min-w-[180px]">{t.table.name}</th>
                      <th>{t.table.phone}</th>
                      <th className="text-end">Terms</th>
                      <th className="text-end">Outstanding AP</th>
                      <th className="text-end">{t.table.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSuppliers.map((sup) => {
                      const supLabel = formatBilingualName(sup.name, sup.nameSecondary);
                      const hasAp = (() => {
                        try {
                          return compareDecimal(sup.outstandingApBalance, "0") > 0;
                        } catch {
                          return false;
                        }
                      })();
                      return (
                        <tr key={sup.id}>
                          <td
                            data-label={t.table.code}
                            className="font-mono text-xs font-semibold whitespace-nowrap"
                          >
                            {sup.code}
                          </td>
                          <td data-label={t.table.name} className="min-w-[180px]">
                            <div className="font-medium text-[var(--text-primary)]">
                              {supLabel.primary}
                            </div>
                            {supLabel.secondary ? (
                              <div className="font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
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
                          <td
                            data-label="Terms"
                            className="text-end text-xs whitespace-nowrap tabular-nums"
                          >
                            {sup.paymentTermsDays} days
                          </td>
                          <td
                            data-label="Outstanding AP"
                            className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              hasAp ? "text-[var(--status-warning-fg)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(sup.outstandingApBalance, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.actions} className="whitespace-nowrap text-end">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setStatementSupplier({
                                    id: sup.id,
                                    label: `${sup.code} — ${sup.name}`,
                                  })
                                }
                              >
                                Statement
                              </Button>
                              {canPaySupplier && hasAp ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setPaymentDefaultSupplierId(sup.id);
                                    setPaymentDrawerOpen(true);
                                  }}
                                >
                                  Pay
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  selectedSupplierForProducts?.id === sup.id ? "default" : "outline"
                                }
                                onClick={() =>
                                  setSelectedSupplierForProducts({
                                    id: sup.id,
                                    code: sup.code,
                                    name: sup.name,
                                  })
                                }
                              >
                                Products
                              </Button>
                            </div>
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
        <Card variant="worklist">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
            <div>
              <h2
                id="po-list-heading"
                className="text-sm font-semibold text-[var(--text-primary)] sm:text-base"
              >
                Purchase Orders
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Inspect orders, receive stock into inventory, or record supplier AP payments.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {PO_STATUS_CHIPS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={statusFilter === opt.value}
                  onClick={() => setStatusFilter(opt.value)}
                  className="erp-chip"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="po-search"
            searchLabel="Search PO or supplier"
            searchPlaceholder="PO number or supplier name..."
            summaryText={`${purchases.length} orders`}
          />

          <CardContent className="p-0">
            {purchasesQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
              </div>
            ) : purchases.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t.emptyStates.noRecords}
                  description={t.emptyStates.tryDifferentFilter}
                  actionLabel={canWrite ? t.actions.createPo : undefined}
                  onAction={canWrite ? () => setPoDrawerOpen(true) : undefined}
                />
              </div>
            ) : (
              <ResponsiveTableWrapper headingId="po-list-heading" mode="scroll" flush stickyHeader>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>PO #</th>
                      <th>{t.table.branch}</th>
                      <th className="min-w-[180px]">{t.table.supplier}</th>
                      <th>{t.table.status}</th>
                      <th className="text-end">{t.table.total}</th>
                      <th className="text-end">Paid</th>
                      <th className="text-end">{t.table.balance}</th>
                      <th className="text-end">{t.table.actions}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.map((po) => {
                      const hasAp = (() => {
                        try {
                          return compareDecimal(po.outstandingAmount, "0") > 0;
                        } catch {
                          return false;
                        }
                      })();
                      return (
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
                          <td data-label={t.table.supplier} className="min-w-[180px]">
                            <span className="font-mono text-xs">{po.supplierCode}</span> —{" "}
                            {po.supplierName}
                          </td>
                          <td data-label={t.table.status}>
                            <StatusBadge
                              status={
                                po.status === "DRAFT" && !po.approvedAt
                                  ? "AWAITING_APPROVAL"
                                  : po.status
                              }
                              label={localizeStatus(
                                po.status === "DRAFT" && !po.approvedAt
                                  ? "AWAITING_APPROVAL"
                                  : po.status,
                              )}
                            />
                          </td>
                          <td
                            data-label={t.table.total}
                            className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(po.totalAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label="Paid"
                            className="text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                          >
                            {formatMoneyDisplay(po.paidAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t.table.balance}
                            className={`text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              hasAp ? "text-[var(--status-warning-fg)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(po.outstandingAmount, currencyScale, currency)}
                          </td>
                          <td data-label={t.table.actions} className="whitespace-nowrap text-end">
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
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Supplier Drawer */}
      <SlideOverDrawer
        open={supplierDrawerOpen}
        onClose={() => setSupplierDrawerOpen(false)}
        title="Add Supplier"
        description="Register a hardware or electrical supplier with AP payment terms."
        testId="purchases-create-supplier-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSupplierDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="purchases-create-supplier-form"
              disabled={createSupplierMutation.isPending}
            >
              {createSupplierMutation.isPending ? "Saving..." : "Create Supplier"}
            </Button>
          </div>
        }
      >
        <form
          id="purchases-create-supplier-form"
          className="grid gap-3 sm:grid-cols-2"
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
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPoDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="purchases-create-po-form"
              disabled={createPurchaseMutation.isPending}
            >
              {createPurchaseMutation.isPending ? "Creating..." : "Create Draft PO"}
            </Button>
          </div>
        }
      >
        <form id="purchases-create-po-form" onSubmit={handleCreatePoSubmit} className="space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {showBranchSelector ? (
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="po-branch">Receiving Branch</Label>
                <Select
                  id="po-branch"
                  value={effectiveBranchId}
                  onChange={(event) => setPoBranchId(event.target.value)}
                  required
                >
                  {activeBranches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} — {branch.name}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div
              className={
                showBranchSelector ? "min-w-0 space-y-1.5" : "min-w-0 space-y-1.5 sm:col-span-2"
              }
            >
              <Label htmlFor="po-supplier">Supplier</Label>
              <Select
                id="po-supplier"
                value={effectiveSupplierId}
                onChange={(event) => setPoSupplierId(event.target.value)}
                required
              >
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.code} — {formatBilingualName(sup.name, sup.nameSecondary).combined}
                  </option>
                ))}
              </Select>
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
              <span className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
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
                      key: generateSafeUuid(),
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
                className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-12"
              >
                <div className="min-w-0 space-y-1 sm:col-span-5">
                  <Label htmlFor={`po-line-prod-${line.key}`}>Product #{idx + 1}</Label>
                  <Select
                    id={`po-line-prod-${line.key}`}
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
                  </Select>
                </div>

                <div className="min-w-0 space-y-1 sm:col-span-2">
                  <Label htmlFor={`po-line-unit-${line.key}`}>Unit (optional)</Label>
                  <Select
                    id={`po-line-unit-${line.key}`}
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
                  </Select>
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
          <div className="space-y-4">
            <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Order Status</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    status={
                      detail.status === "DRAFT" && !detail.approvedAt
                        ? "AWAITING_APPROVAL"
                        : detail.status
                    }
                    label={localizeStatus(
                      detail.status === "DRAFT" && !detail.approvedAt
                        ? "AWAITING_APPROVAL"
                        : detail.status,
                    )}
                  />
                  {detail.approvedAt ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--status-success-fg)]">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      <span>Approved</span>
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Order Total</p>
                <p className="font-mono text-sm font-semibold tabular-nums">
                  {formatMoneyDisplay(detail.totalAmount, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Paid to Date</p>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  {formatMoneyDisplay(detail.paidAmount, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Returned / Credited
                </p>
                <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                  {formatMoneyDisplay(detail.returnedAmount, currencyScale, currency)} /{" "}
                  {formatMoneyDisplay(detail.creditedAmount, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Outstanding AP</p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency)}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="po-detail-lines-heading"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Stage 1 · Goods Receiving ({detail.items.length})
                </h3>
                <span className="text-xs text-[var(--text-muted)]">
                  Receiving updates inventory balance &amp; WAC
                </span>
              </div>
              <ResponsiveTableWrapper headingId="po-detail-lines-heading" mode="scroll" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.name}</th>
                      <th>{t.table.unit}</th>
                      <th className="text-right">Ordered</th>
                      <th className="text-right">Received</th>
                      <th className="text-right">Unit Cost</th>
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
                            {formatConversionFactorDisplay(item.conversionFactor)})
                          </td>
                          <td
                            data-label="Ordered"
                            className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            <QuantityDisplay value={item.orderedQuantity} scale={quantityScale} />
                          </td>
                          <td
                            data-label="Received"
                            className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                          >
                            <QuantityDisplay value={item.receivedQuantity} scale={quantityScale} />
                          </td>
                          <td
                            data-label="Unit Cost"
                            className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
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

              {detail.status === "DRAFT" && !detail.approvedAt ? (
                <Alert>
                  <AlertTitle>PO approval required before goods receiving</AlertTitle>
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      An authorized Owner or Manager must approve this PO before stock can be
                      received into inventory.
                    </span>
                    {canApprove ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={approvePurchaseMutation.isPending}
                        onClick={() => approvePurchaseMutation.mutate(detail.id)}
                      >
                        {approvePurchaseMutation.isPending ? "Approving..." : "Approve PO"}
                      </Button>
                    ) : null}
                  </AlertDescription>
                </Alert>
              ) : null}

              {canWrite && (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") ? (
                <div className="space-y-2 pt-1">
                  <div className="space-y-1">
                    <Label htmlFor="po-grn-notes">GRN notes (optional)</Label>
                    <Input
                      id="po-grn-notes"
                      value={receiveNotes}
                      onChange={(event) => setReceiveNotes(event.target.value)}
                      placeholder="Delivered in 2 cartons by truck"
                    />
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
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
                      disabled={receiveMutation.isPending || !detail.approvedAt}
                      onClick={() => receiveMutation.mutate()}
                    >
                      {receiveMutation.isPending ? "Receiving..." : "Receive Goods"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {detail.goodsReceipts.length > 0 ? (
                <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Goods Receipts (GRN · {detail.goodsReceipts.length})
                  </h4>
                  <ul className="space-y-1.5 text-xs">
                    {detail.goodsReceipts.map((grn) => (
                      <li
                        key={grn.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {grn.receiptNumber}
                          </span>{" "}
                          <span className="text-[var(--text-muted)]">
                            · {new Date(grn.receivedAt).toLocaleString()}
                          </span>
                          {grn.notes ? (
                            <span className="text-[var(--text-secondary)]"> — {grn.notes}</span>
                          ) : null}
                        </div>
                        <span className="font-mono text-[var(--text-secondary)]">
                          {grn.items
                            .map(
                              (line) =>
                                `${line.sku}: ${formatQuantityDisplay(line.receivedQuantity, quantityScale)} ${line.unitCode}`,
                            )
                            .join(", ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {/* Stage 2 · Supplier Invoices (AP Bills) */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="po-supplier-invoices-heading"
                  className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"
                >
                  <Receipt className="size-4" aria-hidden="true" />
                  <span>Stage 2 · Supplier Invoices ({detail.supplierInvoices.length})</span>
                </h3>
                <span className="text-xs text-[var(--text-muted)]">Normalized vendor AP bills</span>
              </div>

              {detail.supplierInvoices.length > 0 ? (
                <ResponsiveTableWrapper
                  headingId="po-supplier-invoices-heading"
                  mode="scroll"
                  flush
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Vendor Ref</th>
                        <th>Due Date</th>
                        <th>Status</th>
                        <th className="text-right">Total</th>
                        <th className="text-right">Paid</th>
                        <th className="text-right">Credited</th>
                        <th className="text-right">Outstanding</th>
                        {canWrite ? <th className="text-end">Action</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {detail.supplierInvoices.map((inv) => {
                        const canVoid =
                          canWrite &&
                          inv.status === "OPEN" &&
                          compareDecimal(inv.paidAmount, "0") === 0 &&
                          compareDecimal(inv.creditedAmount, "0") === 0;
                        return (
                          <tr key={inv.id}>
                            <td data-label="Invoice #" className="font-mono text-xs font-semibold">
                              {inv.invoiceNumber}
                            </td>
                            <td data-label="Vendor Ref" className="font-mono text-xs">
                              {inv.supplierReferenceNo ?? "—"}
                            </td>
                            <td
                              data-label="Due Date"
                              className="font-mono text-xs whitespace-nowrap"
                            >
                              {inv.dueDate ? inv.dueDate.slice(0, 10) : "—"}
                              {inv.creditTermDays !== null && inv.creditTermDays !== undefined
                                ? ` (${inv.creditTermDays}d)`
                                : ""}
                            </td>
                            <td data-label="Status">
                              <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                            </td>
                            <td
                              data-label="Total"
                              className="text-right font-mono text-xs tabular-nums"
                            >
                              {formatMoneyDisplay(inv.totalAmount, currencyScale, currency)}
                            </td>
                            <td
                              data-label="Paid"
                              className="text-right font-mono text-xs tabular-nums"
                            >
                              {formatMoneyDisplay(inv.paidAmount, currencyScale, currency)}
                            </td>
                            <td
                              data-label="Credited"
                              className="text-right font-mono text-xs tabular-nums"
                            >
                              {formatMoneyDisplay(inv.creditedAmount, currencyScale, currency)}
                            </td>
                            <td
                              data-label="Outstanding"
                              className="text-right font-mono text-xs font-semibold tabular-nums"
                            >
                              {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                            </td>
                            {canWrite ? (
                              <td data-label="Action" className="whitespace-nowrap text-end">
                                {canVoid ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={voidSupplierInvoiceMutation.isPending}
                                    onClick={() => voidSupplierInvoiceMutation.mutate(inv.id)}
                                  >
                                    Void
                                  </Button>
                                ) : (
                                  <span className="text-xs text-[var(--text-muted)]">—</span>
                                )}
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No supplier invoices recorded for this purchase order yet.
                </p>
              )}

              {canWrite && detail.status !== "CANCELLED" ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    createSupplierInvoiceMutation.mutate();
                  }}
                  className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="sinv-grn">Linked GRN (optional)</Label>
                    <Select
                      id="sinv-grn"
                      value={sinvGrnId}
                      onChange={(event) => setSinvGrnId(event.target.value)}
                    >
                      <option value="">PO-level bill</option>
                      {detail.goodsReceipts.map((grn) => (
                        <option key={grn.id} value={grn.id}>
                          {grn.receiptNumber}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sinv-ref">Vendor Bill # (opt)</Label>
                    <Input
                      id="sinv-ref"
                      value={sinvRefNo}
                      onChange={(event) => setSinvRefNo(event.target.value)}
                      placeholder="BILL-YEW-8821"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sinv-subtotal">Subtotal ({currency})</Label>
                    <Input
                      id="sinv-subtotal"
                      value={sinvSubtotal}
                      onChange={(event) => setSinvSubtotal(event.target.value)}
                      placeholder={detail.subtotal}
                      className="font-mono tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sinv-discount">Discount ({currency})</Label>
                    <Input
                      id="sinv-discount"
                      value={sinvDiscount}
                      onChange={(event) => setSinvDiscount(event.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sinv-tax">Tax total ({currency})</Label>
                    <Input
                      id="sinv-tax"
                      value={sinvTax}
                      onChange={(event) => setSinvTax(event.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="sinv-credit-days">Credit term (days, opt)</Label>
                    <Input
                      id="sinv-credit-days"
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={3650}
                      value={sinvCreditTermDays}
                      onChange={(event) => setSinvCreditTermDays(event.target.value)}
                      placeholder={String(
                        suppliers.find((s) => s.id === detail.supplierId)?.paymentTermsDays ?? 0,
                      )}
                      className="font-mono tabular-nums"
                    />
                    {(() => {
                      const supplierDefaultDays =
                        suppliers.find((s) => s.id === detail.supplierId)?.paymentTermsDays ?? 0;
                      const parsedDays = sinvCreditTermDays.trim()
                        ? Number.parseInt(sinvCreditTermDays.trim(), 10)
                        : undefined;
                      const derived = computeDerivedDueDate(
                        new Date().toISOString().slice(0, 10),
                        parsedDays,
                        supplierDefaultDays,
                      );
                      return derived ? (
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          Derived due: {derived}
                        </p>
                      ) : null;
                    })()}
                  </div>
                  <div className="flex items-end justify-end sm:col-span-3">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={createSupplierInvoiceMutation.isPending}
                    >
                      {createSupplierInvoiceMutation.isPending
                        ? "Recording..."
                        : "Record Supplier Invoice"}
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>

            {/* Stage 3 · Supplier AP Settlement */}
            {detail.payments.length > 0 ? (
              <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3 text-xs">
                <h4 className="font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Recorded Payments ({detail.payments.length})
                </h4>
                <ul className="space-y-1">
                  {detail.payments.map((pay) => (
                    <li key={pay.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-semibold">{localizeStatus(pay.paymentMethod)}</span> ·{" "}
                        {new Date(pay.paidAt).toLocaleDateString()}
                        {pay.referenceNo ? ` · Ref ${pay.referenceNo}` : ""}
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoneyDisplay(pay.amount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {canWrite &&
            compareDecimal(detail.outstandingAmount, "0") > 0 &&
            detail.status !== "CANCELLED" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  paymentMutation.mutate();
                }}
                className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Stage 3 · Supplier AP Settlement
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPayAmount(detail.outstandingAmount)}
                    className="text-xs font-semibold text-[var(--accent-interactive)] hover:underline"
                  >
                    Fill Full AP
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pay-method">Payment Method</Label>
                    <Select
                      id="pay-method"
                      value={payMethod}
                      onChange={(event) => setPayMethod(event.target.value as SupplierPayMethod)}
                    >
                      <option value="CASH">{localizeStatus("CASH")}</option>
                      <option value="MMQR">{localizeStatus("MMQR")}</option>
                      <option value="KPAY">{localizeStatus("KPAY")}</option>
                      <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                      <option value="CARD">{localizeStatus("CARD")}</option>
                      <option value="OTHER">{localizeStatus("OTHER")}</option>
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pay-sinv">Supplier Invoice (optional)</Label>
                    <Select
                      id="pay-sinv"
                      value={paySupplierInvoiceId}
                      onChange={(event) => setPaySupplierInvoiceId(event.target.value)}
                    >
                      <option value="">General PO settlement</option>
                      {detail.supplierInvoices
                        .filter((inv) => inv.status === "OPEN" || inv.status === "PARTIALLY_PAID")
                        .map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.invoiceNumber} (Due:{" "}
                            {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)})
                          </option>
                        ))}
                    </Select>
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

            {/* Stage 4 · Purchase Returns */}
            {detail.returns.length > 0 ||
            detail.items.some(
              (item) => compareDecimal(item.receivedQuantity, item.returnedQuantity) > 0,
            ) ? (
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <PackageMinus className="size-4" aria-hidden="true" />
                  <span>Stage 4 · Purchase Returns ({detail.returns.length})</span>
                </h3>

                {detail.returns.length > 0 ? (
                  <ul className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3 text-xs">
                    {detail.returns.map((ret) => (
                      <li
                        key={ret.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {ret.returnNumber}
                          </span>{" "}
                          · <span className="text-[var(--text-secondary)]">{ret.reason}</span>
                        </div>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoneyDisplay(ret.totalReturnAmount, currencyScale, currency)} (AP
                          credit: {formatMoneyDisplay(ret.apCreditApplied, currencyScale, currency)}
                          )
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {canWrite &&
                detail.items.some(
                  (item) => compareDecimal(item.receivedQuantity, item.returnedQuantity) > 0,
                ) ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      createPurchaseReturnMutation.mutate();
                    }}
                    className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3"
                  >
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="pret-reason">Return reason</Label>
                        <Input
                          id="pret-reason"
                          value={returnReason}
                          onChange={(event) => setReturnReason(event.target.value)}
                          placeholder="Damaged goods returned to vendor"
                          required
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <Label htmlFor="pret-sinv">Apply credit to invoice (optional)</Label>
                        <Select
                          id="pret-sinv"
                          value={returnInvoiceId}
                          onChange={(event) => setReturnInvoiceId(event.target.value)}
                        >
                          <option value="">PO-level AP credit</option>
                          {detail.supplierInvoices
                            .filter(
                              (inv) => inv.status === "OPEN" || inv.status === "PARTIALLY_PAID",
                            )
                            .map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {inv.invoiceNumber}
                              </option>
                            ))}
                        </Select>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {detail.items
                        .filter(
                          (item) =>
                            compareDecimal(item.receivedQuantity, item.returnedQuantity) > 0,
                        )
                        .map((item) => {
                          const remaining = subtractMoney(
                            item.receivedQuantity,
                            item.returnedQuantity,
                            QUANTITY_SCALE,
                          );
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium">
                                  <span className="font-mono">{item.sku}</span> — {item.productName}
                                </p>
                                <p className="text-[var(--text-muted)]">
                                  Returnable:{" "}
                                  <QuantityDisplay
                                    value={remaining}
                                    scale={quantityScale}
                                    unitCode={item.unitCode}
                                  />
                                </p>
                              </div>
                              <Input
                                aria-label={`Return quantity for ${item.sku}`}
                                placeholder="0"
                                value={returnInputs[item.id] ?? ""}
                                onChange={(event) =>
                                  setReturnInputs((prev) => ({
                                    ...prev,
                                    [item.id]: event.target.value,
                                  }))
                                }
                                className="h-8 w-24 font-mono text-xs tabular-nums"
                              />
                            </div>
                          );
                        })}
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        variant="outline"
                        disabled={createPurchaseReturnMutation.isPending}
                      >
                        {createPurchaseReturnMutation.isPending
                          ? "Returning..."
                          : "Record Purchase Return"}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <TableSkeleton rows={4} columns={4} label={t.actions.loading} />
        )}
      </SlideOverDrawer>

      {/* Supplier Products (M:N) Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedSupplierForProducts)}
        onClose={() => setSelectedSupplierForProducts(null)}
        title={
          selectedSupplierForProducts
            ? `Supplier Catalog — ${selectedSupplierForProducts.code}`
            : "Supplier Catalog"
        }
        description={selectedSupplierForProducts?.name}
        testId="purchases-supplier-products-drawer"
        size="lg"
      >
        <div className="space-y-4">
          <ResponsiveTableWrapper headingId="supplier-products-drawer-heading" mode="scroll" flush>
            <h3 id="supplier-products-drawer-heading" className="sr-only">
              Supplier Linked Products
            </h3>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Vendor SKU</th>
                  <th className="text-right">Last Cost</th>
                  <th className="text-right">Lead</th>
                  <th>Preferred</th>
                  {canWrite ? <th className="text-end">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {(supplierProductsQuery.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5} className="text-[var(--text-secondary)]">
                      No products linked to this supplier yet.
                    </td>
                  </tr>
                ) : (
                  (supplierProductsQuery.data ?? []).map((link) => (
                    <tr key={link.id}>
                      <td data-label="Product">
                        <span className="font-mono text-xs font-semibold">{link.sku}</span> —{" "}
                        {link.productName}
                      </td>
                      <td data-label="Vendor SKU" className="font-mono text-xs">
                        {link.supplierProductCode ?? "—"}
                      </td>
                      <td
                        data-label="Last Cost"
                        className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {link.lastPurchasePrice
                          ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                          : "—"}
                      </td>
                      <td
                        data-label="Lead"
                        className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                          ? `${link.leadTimeDays}d`
                          : "—"}
                      </td>
                      <td data-label="Preferred">
                        {link.isPreferred ? (
                          <StatusBadge status="ACTIVE" label="Preferred" />
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">No</span>
                        )}
                      </td>
                      {canWrite ? (
                        <td data-label="Actions" className="whitespace-nowrap text-end">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={toggleSupPreferredMutation.isPending}
                              onClick={() =>
                                toggleSupPreferredMutation.mutate({
                                  supplierId: link.supplierId,
                                  productId: link.productId,
                                  nextPreferred: !link.isPreferred,
                                })
                              }
                              title="Toggle preferred"
                            >
                              <Star className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={unlinkSupplierProductMutation.isPending}
                              onClick={() =>
                                unlinkSupplierProductMutation.mutate({
                                  supplierId: link.supplierId,
                                  productId: link.productId,
                                })
                              }
                              title="Unlink product"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {canWrite && canReadProducts ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                linkSupplierProductMutation.mutate();
              }}
              className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-2"
            >
              <div className="min-w-0 space-y-1 sm:col-span-2">
                <Label htmlFor="sup-link-product">Link Product</Label>
                <Select
                  id="sup-link-product"
                  value={supLinkProductId}
                  onChange={(event) => setSupLinkProductId(event.target.value)}
                  required
                >
                  <option value="">Select product...</option>
                  {(productsQuery.data ?? []).map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.sku} — {prod.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-sku">Vendor SKU (optional)</Label>
                <Input
                  id="sup-link-sku"
                  value={supLinkVendorSku}
                  onChange={(event) => setSupLinkVendorSku(event.target.value)}
                  placeholder="YEW-CBL-25"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-price">Last purchase cost (4dp opt)</Label>
                <Input
                  id="sup-link-price"
                  value={supLinkLastPrice}
                  onChange={(event) => setSupLinkLastPrice(event.target.value)}
                  placeholder="500.0000"
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-lead">Lead time (days, opt)</Label>
                <Input
                  id="sup-link-lead"
                  value={supLinkLeadDays}
                  onChange={(event) => setSupLinkLeadDays(event.target.value)}
                  placeholder="3"
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center gap-2 pb-2 pt-5">
                <Checkbox
                  id="sup-link-preferred"
                  checked={supLinkPreferred}
                  onChange={(event) => setSupLinkPreferred(event.target.checked)}
                />
                <Label htmlFor="sup-link-preferred">Set as preferred supplier</Label>
              </div>
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" size="sm" disabled={linkSupplierProductMutation.isPending}>
                  {linkSupplierProductMutation.isPending ? "Linking..." : "Link Product"}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </SlideOverDrawer>

      <SupplierPaymentDrawer
        open={paymentDrawerOpen}
        onClose={() => setPaymentDrawerOpen(false)}
        suppliers={suppliers}
        branches={activeBranches}
        defaultSupplierId={paymentDefaultSupplierId}
        defaultBranchId={effectiveBranchId}
        currency={currency}
        currencyScale={currencyScale}
        onRecorded={(recorded) => {
          setPaymentDrawerOpen(false);
          setFeedbackError(null);
          const message = `Recorded supplier payment ${recorded.paymentNumber} (${formatMoneyDisplay(recorded.totalAmount, currencyScale, currency)}).`;
          setFeedbackSuccess(message);
          pushToast({ title: message, variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["purchases"] });
          void queryClient.invalidateQueries({ queryKey: ["purchase-detail"] });
          void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
          void queryClient.invalidateQueries({ queryKey: ["supplier-payments"] });
          void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
          void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
          void queryClient.invalidateQueries({ queryKey: ["supplier-open-invoices"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
        }}
      />

      <SupplierStatementDrawer
        supplierId={statementSupplier?.id ?? null}
        supplierLabel={statementSupplier?.label}
        onClose={() => setStatementSupplier(null)}
        currency={currency}
        currencyScale={currencyScale}
      />
    </div>
  );
}
