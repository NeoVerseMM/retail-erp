"use client";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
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
  HelpCircle,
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
  classifyReceiveInputs,
  computeGrnItemsTotal,
  computeRemainingLineQuantity,
  derivePurchaseWorkflowState,
  type WorkflowStepStatus,
} from "@/features/purchases/purchase-workflow-helpers";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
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
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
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
  const { t, locale, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const poStatusChips: readonly { readonly value: PoStatusFilter; readonly label: string }[] = [
    { value: "", label: t("filters.allStatuses") },
    { value: "DRAFT", label: t("status.DRAFT") },
    { value: "PARTIALLY_RECEIVED", label: t("purchases.statusPartial") },
    { value: "RECEIVED", label: t("status.RECEIVED") },
    { value: "CANCELLED", label: t("status.CANCELLED") },
  ];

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
  const [showFlowGuide, setShowFlowGuide] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<PoStatusFilter>("");
  const [supplierSearch, setSupplierSearch] = useState("");
  const [suppliersApOnly, setSuppliersApOnly] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [selectedSupplierPaymentId, setSelectedSupplierPaymentId] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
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

  // Edit Supplier detail drawer state
  const [editSupName, setEditSupName] = useState("");
  const [editSupNameSecondary, setEditSupNameSecondary] = useState("");
  const [editSupPhone, setEditSupPhone] = useState("");
  const [editSupEmail, setEditSupEmail] = useState("");
  const [editSupTermsDays, setEditSupTermsDays] = useState("0");
  const [editSupAddress, setEditSupAddress] = useState("");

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
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadProducts")));
      }
      return data.data;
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadSuppliers")));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadPurchases")));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadPurchaseDetail")));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadSupplierDues")));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadSupplierPayments")));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadSupplierProducts")));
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
    poBranchId ||
    session?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";
  const effectiveSupplierId = poSupplierId || suppliersQuery.data?.data?.[0]?.id || "";
  const defaultProductId = productsQuery.data?.[0]?.id ?? "";

  const uniqueDraftProductIds = useMemo(
    () => [...new Set(draftLines.map((l) => l.productId || defaultProductId).filter(Boolean))],
    [defaultProductId, draftLines],
  );

  const draftProductDetailQueries = useQueries({
    queries: uniqueDraftProductIds.map((pid) => ({
      queryKey: ["product-detail", pid],
      enabled: poDrawerOpen && canReadProducts && Boolean(pid),
      queryFn: async () => {
        const { data, error } = await apiClient.GET("/api/v1/products/{id}", {
          params: { path: { id: pid } },
        });
        if (error || !data) {
          return null;
        }
        return data;
      },
    })),
  });

  const draftProductDetailsById = useMemo(() => {
    const map = new Map<string, NonNullable<(typeof draftProductDetailQueries)[number]["data"]>>();
    for (const q of draftProductDetailQueries) {
      if (q.data) {
        map.set(q.data.id, q.data);
      }
    }
    return map;
  }, [draftProductDetailQueries]);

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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createSupplier")));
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
      const message = t("purchases.toasts.supplierCreated", {
        code: created.code,
        name: created.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.createSupplier"));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createPurchase")));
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
      const message = t("purchases.toasts.poDraftCreated", {
        purchaseNumber: created.purchaseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.createPurchase"));
    },
  });

  const receiveMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail) {
        throw new Error(t("purchases.errors.selectPurchaseFirst"));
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

      const body = {
        ...(itemsToReceive.length > 0 ? { items: itemsToReceive } : {}),
        ...(receiveNotes.trim() ? { notes: receiveNotes.trim() } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/receive", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("receive", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.receiveGoods")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("receive");
      setReceiveInputs({});
      setReceiveNotes("");
      setFeedbackError(null);
      const message = t("purchases.toasts.poStatusUpdated", {
        purchaseNumber: updated.purchaseNumber,
        status: locale === "MY" ? localizeStatus(updated.status) : updated.status,
      });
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
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.receiveGoods"));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (purchaseId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/cancel", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.cancelPurchase")));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setFeedbackError(null);
      const message = t("purchases.toasts.poCancelled", {
        purchaseNumber: cancelled.purchaseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", cancelled.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.cancelPurchase"));
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !payAmount.trim()) {
        throw new Error(t("purchases.errors.enterPaymentAmount"));
      }
      const body = {
        paymentMethod: payMethod,
        amount: payAmount.trim(),
        referenceNo: payRef.trim() || null,
        supplierInvoiceId: paySupplierInvoiceId || null,
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/payments", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("payment", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.recordSupplierPayment")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("payment");
      setPayAmount("");
      setPayRef("");
      setPaySupplierInvoiceId("");
      setFeedbackError(null);
      const message = t("purchases.toasts.poPaymentRecorded", {
        purchaseNumber: updated.purchaseNumber,
        outstanding: formatMoneyDisplay(updated.outstandingAmount, currencyScale, currency),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("errors.recordPayment"));
    },
  });

  const approvePurchaseMutation = useMutation({
    mutationFn: async (purchaseId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/approve", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.approvePurchase")));
      }
      return data;
    },
    onSuccess: (approved) => {
      setFeedbackError(null);
      const message = t("purchases.toasts.poApproved", {
        purchaseNumber: approved.purchaseNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", approved.id] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.approvePurchase"));
    },
  });

  const createSupplierInvoiceMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !sinvSubtotal.trim()) {
        throw new Error(t("purchases.errors.enterInvoiceSubtotal"));
      }
      const parsedCreditDays = sinvCreditTermDays.trim()
        ? Number.parseInt(sinvCreditTermDays.trim(), 10)
        : undefined;
      if (
        parsedCreditDays !== undefined &&
        (!Number.isFinite(parsedCreditDays) || parsedCreditDays < 0 || parsedCreditDays > 3650)
      ) {
        throw new Error(t("purchases.errors.invalidCreditTermDays"));
      }
      const body = {
        goodsReceiptId: sinvGrnId || null,
        supplierReferenceNo: sinvRefNo.trim() || null,
        ...(parsedCreditDays !== undefined ? { creditTermDays: parsedCreditDays } : {}),
        subtotal: sinvSubtotal.trim(),
        discountAmount: sinvDiscount.trim() || "0.00",
        taxTotal: sinvTax.trim() || "0.00",
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/invoices", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("invoice", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createSupplierInvoice")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("invoice");
      setSinvGrnId("");
      setSinvRefNo("");
      setSinvCreditTermDays("");
      setSinvSubtotal("");
      setSinvDiscount("0.00");
      setSinvTax("0.00");
      setFeedbackError(null);
      const message = t("purchases.toasts.supplierInvoiceRecorded", {
        invoiceNumber: created.invoiceNumber,
      });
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
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.createSupplierInvoice"),
      );
    },
  });

  const voidSupplierInvoiceMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/supplier-invoices/{id}/void", {
        params: { path: { id: invoiceId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.voidSupplierInvoice")));
      }
      return data;
    },
    onSuccess: (voided) => {
      setFeedbackError(null);
      const message = t("purchases.toasts.supplierInvoiceVoided", {
        invoiceNumber: voided.invoiceNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", selectedPurchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.voidSupplierInvoice"),
      );
    },
  });

  const createPurchaseReturnMutation = useMutation({
    mutationFn: async () => {
      const detail = purchaseDetailQuery.data;
      if (!detail || !returnReason.trim()) {
        throw new Error(t("purchases.errors.enterReturnReason"));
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
            throw new Error(t("purchases.errors.invalidReturnQty", { sku: item.sku }));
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
        throw new Error(t("purchases.errors.enterReturnQty"));
      }

      const body = {
        supplierInvoiceId: returnInvoiceId || null,
        reason: returnReason.trim(),
        items,
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/returns", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("return", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createPurchaseReturn")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("return");
      setReturnReason("");
      setReturnInvoiceId("");
      setReturnInputs({});
      setFeedbackError(null);
      const message = t("purchases.toasts.purchaseReturnRecorded", {
        returnNumber: created.returnNumber,
      });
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
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.createPurchaseReturn"),
      );
    },
  });

  const linkSupplierProductMutation = useMutation({
    mutationFn: async () => {
      if (!selectedSupplierForProducts || !supLinkProductId) {
        throw new Error(t("purchases.errors.selectProductToLink"));
      }
      const parsedLead = supLinkLeadDays.trim()
        ? Number.parseInt(supLinkLeadDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error(t("errors.invalidLeadTimeDays"));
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.linkSupplierProduct")));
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
      const message = t("purchases.toasts.supplierProductLinked", {
        sku: linked.sku,
        supplierCode: linked.supplierCode,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.linkSupplierProduct"),
      );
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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.updateSupplierProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.isPreferred
        ? t("purchases.toasts.supplierProductPreferred", {
            supplierCode: updated.supplierCode,
            sku: updated.sku,
          })
        : t("purchases.toasts.supplierProductUnpreferred", { sku: updated.sku });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.updateSupplierProduct"),
      );
    },
  });

  const unlinkSupplierProductMutation = useMutation({
    mutationFn: async (input: { supplierId: string; productId: string }) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.unlinkSupplierProduct")));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      const message = t("purchases.toasts.supplierProductUnlinked");
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({
        queryKey: ["supplier-products", selectedSupplierForProducts?.id],
      });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.unlinkSupplierProduct"),
      );
    },
  });

  const updateSupplierMutation = useMutation({
    mutationFn: async (supplierId: string) => {
      const parsedTerms = editSupTermsDays.trim()
        ? Number.parseInt(editSupTermsDays.trim(), 10)
        : 0;
      const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}", {
        params: { path: { id: supplierId } },
        body: {
          name: editSupName.trim(),
          nameSecondary: editSupNameSecondary.trim() || null,
          phone: editSupPhone.trim() || null,
          email: editSupEmail.trim() || null,
          address: editSupAddress.trim() || null,
          paymentTermsDays: Number.isFinite(parsedTerms) && parsedTerms >= 0 ? parsedTerms : 0,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.updateSupplierProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = `${updated.code} — ${updated.name}`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.updateSupplierProduct"),
      );
    },
  });

  function openSupplierDetail(sup: NonNullable<typeof suppliersQuery.data>["data"][number]): void {
    setSelectedSupplierId(sup.id);
    setEditSupName(sup.name);
    setEditSupNameSecondary(sup.nameSecondary ?? "");
    setEditSupPhone(sup.phone ?? "");
    setEditSupEmail(sup.email ?? "");
    setEditSupTermsDays(String(sup.paymentTermsDays));
    setEditSupAddress(sup.address ?? "");
    setFeedbackError(null);
  }

  function handleCreatePoSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveSupplierId) {
      setFeedbackError(t("purchases.errors.selectBranchAndSupplier"));
      return;
    }
    if (
      draftLines.some(
        (line) => !(line.productId || defaultProductId) || !line.orderedQuantity || !line.unitCost,
      )
    ) {
      setFeedbackError(t("purchases.errors.poLinesRequired"));
      return;
    }
    createPurchaseMutation.mutate();
  }

  if (!canRead) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          eyebrow={t("domains.supplyChain")}
          title={t("pages.purchases.title")}
          subtitle={t("pages.purchases.subtitle")}
        />
        <PermissionDeniedAlert permission="purchases.read" />
      </div>
    );
  }

  const purchases = purchasesQuery.data?.data ?? [];
  const suppliers = suppliersQuery.data?.data ?? [];
  const supplierPayments = supplierPaymentsQuery.data?.data ?? [];
  const detail = purchaseDetailQuery.data;
  const inspectedSupplier = selectedSupplierId
    ? (suppliers.find((sup) => sup.id === selectedSupplierId) ?? null)
    : null;
  const inspectedSupplierPayment = selectedSupplierPaymentId
    ? (supplierPayments.find((spay) => spay.id === selectedSupplierPaymentId) ?? null)
    : null;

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
  const visibleSuppliersTotalAp = sumMoney(
    visibleSuppliers.map((sup) => sup.outstandingApBalance),
    currencyScale,
  );

  function renderWorkflowStepChip(label: string, status: WorkflowStepStatus) {
    const toneClass =
      status === "done"
        ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
        : status === "current"
          ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)] font-semibold"
          : status === "cancelled"
            ? "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)] line-through"
            : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]";
    return (
      <div
        className={`erp-type-label flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1.5 text-center ${toneClass}`}
      >
        {status === "done" ? (
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
        ) : status === "current" ? (
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
        ) : null}
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        headerBreakpoint="none"
        eyebrow={t("domains.supplyChain")}
        title={t("pages.purchases.title")}
        subtitle={t("pages.purchases.subtitle")}
        actions={
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-expanded={showFlowGuide}
              onClick={() => setShowFlowGuide((prev) => !prev)}
              data-testid="purchases-flow-guide-toggle"
              className="gap-1.5 text-[var(--text-secondary)]"
            >
              <HelpCircle className="size-3.5" aria-hidden="true" />
              <span>
                {showFlowGuide
                  ? t("purchases.workflowHideGuide")
                  : t("purchases.workflowGuideToggle")}
              </span>
            </Button>
            <SegmentedControl<PurchasesTab>
              ariaLabel={t("purchases.viewsAriaLabel")}
              size="sm"
              value={activeTab}
              onChange={setActiveTab}
              options={[
                { value: "orders", label: t("purchases.ordersTitle") },
                { value: "suppliers", label: t("purchases.tabSuppliers") },
                { value: "payments", label: t("purchases.supplierPaymentsTitle") },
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
                  <span>{t("purchases.paySupplierButton")}</span>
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
                  <span>{t("actions.createPo")}</span>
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
                  <span>{t("purchases.newSupplierButton")}</span>
                </Button>
              )
            ) : null}
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("purchases.feedbackErrorTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("purchases.feedbackSuccessTitle")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {showFlowGuide ? (
        <Card variant="worklist" data-testid="purchases-flow-guide-card">
          <div className="grid gap-2.5 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="erp-surface-subtle space-y-1 rounded-[var(--radius-sm)] p-2.5">
              <p className="erp-type-body-strong text-[var(--text-primary)]">
                {t("purchases.step1Title")}
              </p>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.step1Desc")}
              </p>
            </div>
            <div className="erp-surface-subtle space-y-1 rounded-[var(--radius-sm)] p-2.5">
              <p className="erp-type-body-strong text-[var(--text-primary)]">
                {t("purchases.step2Title")}
              </p>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.step2Desc")}
              </p>
            </div>
            <div className="erp-surface-subtle space-y-1 rounded-[var(--radius-sm)] p-2.5">
              <p className="erp-type-body-strong text-[var(--text-primary)]">
                {t("purchases.step3Title")}
              </p>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.step3Desc")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab("suppliers")}
              className="erp-surface-subtle space-y-1 rounded-[var(--radius-sm)] p-2.5 text-start transition-colors duration-[var(--motion-fast)] hover:border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-bg)] motion-reduce:transition-none"
            >
              <p className="erp-type-body-strong text-[var(--accent-interactive)]">
                {t("purchases.step4Title")}
              </p>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.step4Desc")}
              </p>
            </button>
          </div>
        </Card>
      ) : null}

      <MetricStrip
        ariaLabel={t("purchases.kpiAriaLabel")}
        items={[
          {
            id: "po-total-count",
            label: t("purchases.kpiTotalPosLabel"),
            value: purchasesQuery.data?.meta.totalItems ?? purchases.length,
            detail: t("purchases.kpiTotalPosDetail"),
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
            label: t("purchases.kpiAwaitingLabel"),
            value: awaitingReceivingCount,
            detail: t("purchases.kpiAwaitingDetail"),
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
            label: t("purchases.kpiVisibleApLabel"),
            value: formatMoneyDisplay(visiblePoOutstandingAp, currencyScale, currency),
            detail: t("purchases.kpiVisibleApDetail"),
            tone: compareDecimal(visiblePoOutstandingAp, "0") > 0 ? "warning" : "neutral",
            icon: <Truck className="size-4" />,
          },
          {
            id: "suppliers-ap-total",
            label: t("purchases.kpiSupplierApLabel"),
            value: formatMoneyDisplay(totalSupplierAp, currencyScale, currency),
            detail: t("purchases.kpiSupplierApDetail", { count: suppliers.length }),
            icon: <Wallet className="size-4" />,
            active: activeTab === "suppliers",
            onClick: () => setActiveTab("suppliers"),
          },
        ]}
      />

      {canReadReports &&
      supplierDuesQuery.data &&
      compareDecimal(supplierDuesQuery.data.summary.totalOutstanding, "0") > 0 ? (
        <Card variant="worklist">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <CardTitle>{t("purchases.upcomingDuesTitle")}</CardTitle>
              <CardDescription>
                {t("purchases.upcomingDuesSummary", {
                  overdueCount: supplierDuesQuery.data.summary.overdueCount,
                  upcomingCount: supplierDuesQuery.data.summary.upcomingWithinHorizonCount,
                })}
              </CardDescription>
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
                <span>{t("purchases.paySupplierBillsButton")}</span>
              </Button>
            ) : null}
          </div>
          <MetricStrip
            bare
            ariaLabel={t("purchases.upcomingDuesTitle")}
            columnsClassName="grid-cols-2 lg:grid-cols-4"
            items={[
              {
                id: "dues-overdue",
                label: t("status.OVERDUE"),
                value: formatMoneyDisplay(
                  supplierDuesQuery.data.summary.overdueTotal,
                  currencyScale,
                  currency,
                ),
                tone:
                  compareDecimal(supplierDuesQuery.data.summary.overdueTotal, "0") > 0
                    ? "danger"
                    : "neutral",
              },
              {
                id: "dues-7d",
                label: t("purchases.dues7DaysLabel"),
                value: formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn7DaysTotal,
                  currencyScale,
                  currency,
                ),
                tone:
                  compareDecimal(supplierDuesQuery.data.summary.dueIn7DaysTotal, "0") > 0
                    ? "warning"
                    : "neutral",
              },
              {
                id: "dues-30d",
                label: t("purchases.dues30DaysLabel"),
                value: formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn30DaysTotal,
                  currencyScale,
                  currency,
                ),
              },
              {
                id: "dues-60d",
                label: t("purchases.dues60DaysLabel"),
                value: formatMoneyDisplay(
                  supplierDuesQuery.data.summary.dueIn60DaysTotal,
                  currencyScale,
                  currency,
                ),
              },
            ]}
          />
        </Card>
      ) : null}

      {activeTab === "payments" ? (
        <Card variant="worklist">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
            <div>
              <h2
                id="supplier-payments-heading"
                className="erp-type-section-title text-[var(--text-primary)]"
              >
                {t("purchases.paymentsHeading")}
              </h2>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.paymentsSubtitle")}
              </p>
            </div>
          </div>

          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="supplier-payments-search"
            searchLabel={t("purchases.paymentsSearchLabel")}
            searchPlaceholder={t("purchases.paymentsSearchPlaceholder")}
            summaryText={t("common.paymentsCount", {
              count: supplierPaymentsQuery.data?.data.length ?? 0,
            })}
          />

          <CardContent className="p-0">
            {supplierPaymentsQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
              </div>
            ) : (supplierPaymentsQuery.data?.data.length ?? 0) === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  actionLabel={canPaySupplier ? t("purchases.paySupplierButton") : undefined}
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
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.paymentNumber")}</th>
                      <th>{t("table.date")}</th>
                      <th className="min-w-[130px]">{t("table.supplier")}</th>
                      <th>{t("table.method")}</th>
                      <th>{t("purchases.colAllocations")}</th>
                      <th>{t("purchases.colRefNumber")}</th>
                      <th className="text-end">{t("table.amount")}</th>
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
                    </tr>
                  </thead>
                  <tbody>
                    {supplierPayments.map((spay) => (
                      <tr
                        key={spay.id}
                        className="erp-row-clickable"
                        data-selected={selectedSupplierPaymentId === spay.id ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            setSelectedSupplierPaymentId(spay.id);
                          }
                        }}
                      >
                        <td
                          data-label={t("table.paymentNumber")}
                          data-stack-primary
                          className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                        >
                          {spay.paymentNumber}
                        </td>
                        <td
                          data-label={t("table.date")}
                          className="erp-type-table-cell whitespace-nowrap"
                        >
                          {formatDisplayDate(spay.paidAt, locale)}
                        </td>
                        <td
                          data-label={t("table.supplier")}
                          className="erp-type-table-cell min-w-[130px] max-w-[220px]"
                        >
                          <span
                            className="erp-cell-clamp"
                            title={`${spay.supplierCode} — ${spay.supplierName}`}
                          >
                            <span className="font-mono">{spay.supplierCode}</span> —{" "}
                            {spay.supplierName}
                          </span>
                        </td>
                        <td
                          data-label={t("table.method")}
                          className="erp-type-table-cell whitespace-nowrap"
                        >
                          {localizeStatus(spay.paymentMethod)}
                        </td>
                        <td
                          data-label={t("purchases.colAllocations")}
                          className="erp-type-table-cell font-mono"
                        >
                          <span className="erp-cell-clamp">
                            {spay.allocations
                              .map((alloc) => alloc.supplierInvoiceNumber ?? alloc.purchaseNumber)
                              .join(", ") || "—"}
                          </span>
                        </td>
                        <td
                          data-label={t("purchases.colRefNumber")}
                          className="erp-type-table-cell font-mono whitespace-nowrap"
                        >
                          {spay.referenceNo ?? "—"}
                        </td>
                        <td
                          data-label={t("table.amount")}
                          className="erp-type-table-cell text-end font-semibold whitespace-nowrap"
                        >
                          {formatMoneyDisplay(spay.totalAmount, currencyScale, currency)}
                        </td>
                        <RowChevronCell
                          label={`${t("actions.viewDetails")}: ${spay.paymentNumber}`}
                          onOpen={() => setSelectedSupplierPaymentId(spay.id)}
                          dataLabel={t("actions.viewDetails")}
                        />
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
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2">
            <div>
              <h2
                id="suppliers-heading"
                className="erp-type-section-title text-[var(--text-primary)]"
              >
                {t("purchases.suppliersHeading")}
              </h2>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("purchases.suppliersSubtitle")}
              </p>
            </div>
            <span className="erp-type-body-strong text-[var(--status-warning-fg)]">
              {t("purchases.suppliersTotalPayableSummary", {
                amount: formatMoneyDisplay(visibleSuppliersTotalAp, currencyScale, currency),
              })}
            </span>
          </div>

          <FilterToolbar
            embedded
            searchValue={supplierSearch}
            onSearchChange={setSupplierSearch}
            searchInputId="suppliers-search"
            searchLabel={t("purchases.suppliersSearchLabel")}
            searchPlaceholder={t("purchases.suppliersSearchPlaceholder")}
            summaryText={t("purchases.suppliersSummaryCount", {
              visible: visibleSuppliers.length,
              total: suppliers.length,
            })}
            filters={
              <button
                type="button"
                aria-pressed={suppliersApOnly}
                onClick={() => setSuppliersApOnly((prev) => !prev)}
                className="erp-chip"
              >
                {t("purchases.openApOnlyChip")}
              </button>
            }
          />

          <CardContent className="p-0">
            {suppliersQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={5} label={t("actions.loading")} />
              </div>
            ) : visibleSuppliers.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  actionLabel={canWrite ? t("purchases.newSupplierButton") : undefined}
                  onAction={canWrite ? () => setSupplierDrawerOpen(true) : undefined}
                />
              </div>
            ) : (
              <ResponsiveTableWrapper headingId="suppliers-heading" mode="stack" flush stickyHeader>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.code")}</th>
                      <th className="min-w-[140px]">{t("table.name")}</th>
                      <th>{t("table.phone")}</th>
                      <th className="text-end">{t("table.terms")}</th>
                      <th className="text-end">{t("table.outstandingAp")}</th>
                      <th className="text-end">{t("table.actions")}</th>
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
                        <tr
                          key={sup.id}
                          className="erp-row-clickable"
                          data-selected={selectedSupplierId === sup.id ? "true" : undefined}
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              openSupplierDetail(sup);
                            }
                          }}
                        >
                          <td
                            data-label={t("table.code")}
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            {sup.code}
                          </td>
                          <td
                            data-label={t("table.name")}
                            data-stack-primary
                            className="min-w-[130px] max-w-[260px]"
                          >
                            <div className="min-w-0">
                              <div
                                className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                                title={supLabel.primary}
                              >
                                {supLabel.primary}
                              </div>
                              {supLabel.secondary ? (
                                <div
                                  className="erp-type-caption font-myanmar erp-cell-clamp text-[var(--text-muted)]"
                                  title={supLabel.secondary}
                                >
                                  {supLabel.secondary}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.phone")}
                            className="erp-type-table-cell font-mono whitespace-nowrap"
                          >
                            {sup.phone ?? "—"}
                          </td>
                          <td
                            data-label={t("table.terms")}
                            className="erp-type-table-cell text-end whitespace-nowrap"
                          >
                            {t("purchases.termsDaysValue", { days: sup.paymentTermsDays })}
                          </td>
                          <td
                            data-label={t("table.outstandingAp")}
                            className={`erp-type-table-cell text-end font-semibold whitespace-nowrap ${
                              hasAp ? "text-[var(--status-warning-fg)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(sup.outstandingApBalance, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("table.actions")}
                            className="whitespace-nowrap text-end"
                          >
                            <div className="inline-flex items-center justify-end gap-1">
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
                                {t("common.statement")}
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
                                  {t("actions.pay")}
                                </Button>
                              ) : null}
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
          <h2 id="po-list-heading" className="sr-only">
            {t("purchases.ordersTitle")}
          </h2>
          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            searchInputId="po-search"
            searchLabel={t("purchases.poSearchLabel")}
            searchPlaceholder={t("purchases.poSearchPlaceholder")}
            summaryText={t("purchases.poSummaryCount", { count: purchases.length })}
            filters={
              <div className="flex flex-wrap items-center gap-1">
                {poStatusChips.map((opt) => (
                  <button
                    key={opt.value || "all"}
                    type="button"
                    aria-pressed={statusFilter === opt.value}
                    onClick={() => setStatusFilter(opt.value)}
                    className="erp-chip"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            }
          />

          <CardContent className="p-0">
            {purchasesQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
              </div>
            ) : purchases.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  description={t("emptyStates.tryDifferentFilter")}
                  actionLabel={canWrite ? t("actions.createPo") : undefined}
                  onAction={canWrite ? () => setPoDrawerOpen(true) : undefined}
                />
              </div>
            ) : (
              <ResponsiveTableWrapper headingId="po-list-heading" mode="stack" flush stickyHeader>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.poNumber")}</th>
                      <th>{t("table.branch")}</th>
                      <th className="min-w-[105px]">{t("table.supplier")}</th>
                      <th>{t("table.status")}</th>
                      <th className="text-end">{t("table.total")}</th>
                      <th className="text-end">{t("status.PAID")}</th>
                      <th className="text-end">{t("table.balance")}</th>
                      <th className="text-end">{t("purchases.colNextStep")}</th>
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
                      const needsApproval =
                        (po.status === "DRAFT" || po.status === "PARTIALLY_RECEIVED") &&
                        !po.approvedAt;
                      const needsReceiving =
                        (po.status === "DRAFT" || po.status === "PARTIALLY_RECEIVED") &&
                        Boolean(po.approvedAt);
                      const rowActionLabel = needsApproval
                        ? t("actions.approve")
                        : needsReceiving
                          ? t("purchases.rowActionReceiveGrn")
                          : po.status === "RECEIVED" && hasAp
                            ? t("actions.pay")
                            : t("purchases.rowActionView");
                      return (
                        <tr
                          key={po.id}
                          className="erp-row-clickable"
                          data-selected={selectedPurchaseId === po.id ? "true" : undefined}
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              setSelectedPurchaseId(po.id);
                              setReceiveInputs({});
                            }
                          }}
                        >
                          <td
                            data-label={t("table.poNumber")}
                            data-stack-primary
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            {po.purchaseNumber}
                          </td>
                          <td
                            data-label={t("table.branch")}
                            className="erp-type-table-cell font-mono whitespace-nowrap"
                          >
                            {po.branchCode}
                          </td>
                          <td
                            data-label={t("table.supplier")}
                            className="min-w-[105px] max-w-[220px]"
                          >
                            <span
                              className="erp-cell-clamp"
                              title={`${po.supplierCode} — ${po.supplierName}`}
                            >
                              <span className="erp-type-table-cell font-mono">
                                {po.supplierCode}
                              </span>{" "}
                              — {po.supplierName}
                            </span>
                          </td>
                          <td data-label={t("table.status")}>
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
                            data-label={t("table.total")}
                            className="erp-type-table-cell text-end whitespace-nowrap"
                          >
                            {formatMoneyDisplay(po.totalAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("status.PAID")}
                            className="erp-type-table-cell text-end whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            {formatMoneyDisplay(po.paidAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("table.balance")}
                            className={`erp-type-table-cell text-end font-semibold whitespace-nowrap ${
                              hasAp ? "text-[var(--status-warning-fg)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(po.outstandingAmount, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("purchases.colNextStep")}
                            className="whitespace-nowrap text-end"
                          >
                            <Button
                              type="button"
                              size="sm"
                              variant={
                                needsApproval || needsReceiving
                                  ? "default"
                                  : po.status === "RECEIVED" && hasAp
                                    ? "outline"
                                    : "ghost"
                              }
                              onClick={() => {
                                setSelectedPurchaseId(po.id);
                                setReceiveInputs({});
                              }}
                            >
                              {rowActionLabel}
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
        title={t("purchases.createSupplierTitle")}
        description={t("purchases.createSupplierDesc")}
        testId="purchases-create-supplier-drawer"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSupplierDrawerOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="purchases-create-supplier-form"
              disabled={createSupplierMutation.isPending}
            >
              {createSupplierMutation.isPending
                ? t("actions.saving")
                : t("purchases.createSupplierButton")}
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
          {feedbackError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>{t("purchases.supplierErrorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="sup-code">{t("purchases.supplierCodeLabel")}</Label>
            <Input
              id="sup-code"
              value={supCode}
              onChange={(event) => setSupCode(event.target.value)}
              placeholder="SUP-MAIN"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-name">{t("purchases.supplierNameLabel")}</Label>
            <Input
              id="sup-name"
              value={supName}
              onChange={(event) => setSupName(event.target.value)}
              placeholder={t("purchases.supplierNamePlaceholder")}
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sup-name-secondary">{t("common.secondaryNameLabel")}</Label>
            <Input
              id="sup-name-secondary"
              value={supNameSecondary}
              onChange={(event) => setSupNameSecondary(event.target.value)}
              placeholder={t("common.secondaryNamePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-phone">{t("common.phoneOptional")}</Label>
            <Input
              id="sup-phone"
              value={supPhone}
              onChange={(event) => setSupPhone(event.target.value)}
              placeholder="09400000100"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-email">{t("common.emailOptional")}</Label>
            <Input
              id="sup-email"
              type="email"
              value={supEmail}
              onChange={(event) => setSupEmail(event.target.value)}
              placeholder="ap@supplier.mm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-terms">{t("purchases.supplierTermsLabel")}</Label>
            <Input
              id="sup-terms"
              type="number"
              value={supTermsDays}
              onChange={(event) => setSupTermsDays(event.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sup-address">{t("common.addressOptional")}</Label>
            <Input
              id="sup-address"
              value={supAddress}
              onChange={(event) => setSupAddress(event.target.value)}
              placeholder={t("purchases.supplierAddressPlaceholder")}
            />
          </div>
        </form>
      </SlideOverDrawer>

      {/* Create Draft PO Drawer */}
      <SlideOverDrawer
        open={poDrawerOpen}
        onClose={() => setPoDrawerOpen(false)}
        title={t("purchases.createPoTitle")}
        description={t("purchases.createPoDesc")}
        testId="purchases-create-po-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPoDrawerOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="purchases-create-po-form"
              disabled={createPurchaseMutation.isPending}
            >
              {createPurchaseMutation.isPending
                ? t("actions.creating")
                : t("purchases.createDraftPoButton")}
            </Button>
          </div>
        }
      >
        <form id="purchases-create-po-form" onSubmit={handleCreatePoSubmit} className="space-y-3">
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("purchases.poErrorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-2.5 sm:grid-cols-2">
            {showBranchSelector ? (
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="po-branch">{t("purchases.receivingBranchLabel")}</Label>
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
              <Label htmlFor="po-supplier">{t("table.supplier")}</Label>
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
              <Label htmlFor="po-discount">
                {t("purchases.poHeaderDiscountLabel", { currency })}
              </Label>
              <Input
                id="po-discount"
                value={poDiscount}
                onChange={(event) => setPoDiscount(event.target.value)}
                className="font-sans tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-notes">{t("table.notes")}</Label>
              <Input
                id="po-notes"
                value={poNotes}
                onChange={(event) => setPoNotes(event.target.value)}
                placeholder={t("purchases.poNotesPlaceholder")}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="erp-type-subsection-title text-[var(--text-secondary)]">
                {t("purchases.orderLineItemsHeading")}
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
                + {t("actions.addLine")}
              </Button>
            </div>

            {draftLines.map((line, idx) => {
              const lineProdId = line.productId || defaultProductId;
              const baseProd = (productsQuery.data ?? []).find((p) => p.id === lineProdId);
              const detailProd = lineProdId ? draftProductDetailsById.get(lineProdId) : undefined;
              const configuredConversions = detailProd?.unitConversions ?? [];
              return (
                <div
                  key={line.key}
                  className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-12"
                >
                  <div className="min-w-0 space-y-1 sm:col-span-5">
                    <Label htmlFor={`po-line-prod-${line.key}`}>
                      {t("common.productLineLabel", { index: idx + 1 })}
                    </Label>
                    <Select
                      id={`po-line-prod-${line.key}`}
                      value={lineProdId}
                      onChange={(event) =>
                        setDraftLines((prev) =>
                          prev.map((entry) =>
                            entry.key === line.key
                              ? { ...entry, productId: event.target.value, unitId: "" }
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
                    <Label htmlFor={`po-line-unit-${line.key}`}>
                      {t("purchases.unitOptionalLabel")}
                    </Label>
                    <Select
                      id={`po-line-unit-${line.key}`}
                      value={line.unitId}
                      onChange={(event) =>
                        setDraftLines((prev) =>
                          prev.map((entry) =>
                            entry.key === line.key
                              ? { ...entry, unitId: event.target.value }
                              : entry,
                          ),
                        )
                      }
                    >
                      <option value="">
                        {baseProd
                          ? t("purchases.baseUnitOptionWithCode", { code: baseProd.baseUnitCode })
                          : t("common.baseUnit")}
                      </option>
                      {configuredConversions.map((conv) => (
                        <option key={conv.unitId} value={conv.unitId}>
                          {conv.unitCode} (×{formatConversionFactorDisplay(conv.factorToBase)})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor={`po-line-qty-${line.key}`}>
                      {t("purchases.orderedQtyLabel")}
                    </Label>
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
                      className="font-sans tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor={`po-line-cost-${line.key}`}>
                      {t("purchases.unitCostLabel", { currency })}
                    </Label>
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
                        className="font-sans tabular-nums"
                        required
                      />
                      {draftLines.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("actions.removeLine", { index: idx + 1 })}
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
              );
            })}
          </div>
        </form>
      </SlideOverDrawer>

      {/* PO Inspector Drawer (auto-opens on new PO or row Inspect) */}
      <SlideOverDrawer
        open={Boolean(selectedPurchaseId)}
        onClose={() => setSelectedPurchaseId(null)}
        title={
          detail
            ? t("purchases.poInspectorTitleWithNumber", {
                purchaseNumber: detail.purchaseNumber,
              })
            : t("purchases.poInspectorTitleFallback")
        }
        description={
          detail
            ? t("purchases.poInspectorDesc", {
                supplierCode: detail.supplierCode,
                supplierName: detail.supplierName,
                branchCode: detail.branchCode,
              })
            : undefined
        }
        testId="purchases-inspector-drawer"
        size="lg"
      >
        {purchaseDetailQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("purchases.poLoadErrorTitle")}</AlertTitle>
            <AlertDescription>{purchaseDetailQuery.error.message}</AlertDescription>
          </Alert>
        ) : detail ? (
          (() => {
            const workflow = derivePurchaseWorkflowState(
              {
                status: detail.status,
                approvedAt: detail.approvedAt,
                totalAmount: detail.totalAmount,
                paidAmount: detail.paidAmount,
                outstandingAmount: detail.outstandingAmount,
                goodsReceiptsCount: detail.goodsReceipts.length,
                items: detail.items,
                supplierInvoices: detail.supplierInvoices,
              },
              currencyScale,
            );
            const receivePlan = classifyReceiveInputs(detail.items, receiveInputs);
            const grnNumberById = new Map(
              detail.goodsReceipts.map((grn) => [grn.id, grn.receiptNumber]),
            );
            const nextStepGuidance =
              workflow.nextAction === "APPROVE_PO"
                ? t("purchases.nextStepApprove")
                : workflow.nextAction === "RECEIVE_GOODS"
                  ? t("purchases.nextStepReceive")
                  : workflow.nextAction === "RECEIVE_REMAINING"
                    ? t("purchases.nextStepReceiveRemaining", {
                        grnCount: detail.goodsReceipts.length,
                      })
                    : workflow.nextAction === "RECORD_BILL_OR_PAY"
                      ? t("purchases.nextStepRecordBillOrPay")
                      : workflow.nextAction === "PAY_SUPPLIER"
                        ? t("purchases.nextStepPaySupplier")
                        : workflow.nextAction === "COMPLETED"
                          ? t("purchases.nextStepCompleted")
                          : t("purchases.nextStepCancelled");
            return (
              <div className="space-y-4">
                {feedbackError ? (
                  <Alert variant="destructive" role="alert">
                    <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
                    <AlertDescription>{feedbackError}</AlertDescription>
                  </Alert>
                ) : null}

                {/* 4-Step Lifecycle Progress & Next Recommended Action */}
                <div className="space-y-2" data-testid="po-workflow-stepper">
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {renderWorkflowStepChip(t("purchases.progressPoLabel"), workflow.poStep)}
                    {renderWorkflowStepChip(t("purchases.progressGrnLabel"), workflow.grnStep)}
                    {renderWorkflowStepChip(t("purchases.progressBillLabel"), workflow.billStep)}
                    {renderWorkflowStepChip(t("purchases.progressPayLabel"), workflow.payStep)}
                  </div>
                  <p className="erp-type-helper-text rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {t("purchases.nextStepPrefix")}
                    </span>{" "}
                    {nextStepGuidance}
                  </p>
                </div>

                <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
                  <div className="space-y-1">
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("purchases.orderStatusLabel")}
                    </p>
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
                        <span className="erp-type-label inline-flex items-center gap-1 text-[var(--status-success-fg)]">
                          <CheckCircle2 className="size-3" aria-hidden="true" />
                          <span>{t("status.APPROVED")}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("purchases.orderTotalLabel")}
                    </p>
                    <p className="erp-type-financial-amount">
                      {formatMoneyDisplay(detail.totalAmount, currencyScale, currency)}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("purchases.paidToDateLabel")}
                    </p>
                    <p className="erp-type-body-strong font-medium text-[var(--text-secondary)]">
                      {formatMoneyDisplay(detail.paidAmount, currencyScale, currency)}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("purchases.returnedCreditedLabel")}
                    </p>
                    <p className="erp-type-body-strong font-medium text-[var(--text-secondary)]">
                      {formatMoneyDisplay(detail.returnedAmount, currencyScale, currency)} /{" "}
                      {formatMoneyDisplay(detail.creditedAmount, currencyScale, currency)}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <p className="erp-type-label text-[var(--text-muted)]">
                      {t("table.outstandingAp")}
                    </p>
                    <p className="erp-type-financial-amount text-[var(--accent-interactive)]">
                      {formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3
                        id="po-detail-lines-heading"
                        className="erp-type-subsection-title text-[var(--text-primary)]"
                      >
                        {t("purchases.stage1GrnHeading", { count: detail.items.length })}
                      </h3>
                      <p className="erp-type-helper-text text-[var(--text-muted)]">
                        {t("purchases.stage1GrnSubtitle")}
                      </p>
                    </div>
                    {canWrite &&
                    Boolean(detail.approvedAt) &&
                    (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") &&
                    Object.values(receiveInputs).some((val) => val.trim().length > 0) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setReceiveInputs({})}
                      >
                        {t("purchases.resetToFullReceiveButton")}
                      </Button>
                    ) : null}
                  </div>
                  <ResponsiveTableWrapper headingId="po-detail-lines-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.name")}</th>
                          <th>{t("table.unit")}</th>
                          <th className="text-end">{t("status.ORDERED")}</th>
                          <th className="text-end">{t("status.RECEIVED")}</th>
                          <th className="text-end">{t("purchases.colRemaining")}</th>
                          <th className="text-end">{t("table.unitCost")}</th>
                          <th>{t("purchases.colReceiveNow")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.items.map((item) => {
                          const remainingQty = computeRemainingLineQuantity(
                            item.orderedQuantity,
                            item.receivedQuantity,
                          );
                          const isDone = compareDecimal(remainingQty, "0") <= 0;
                          return (
                            <tr key={item.id}>
                              <td data-label={t("table.name")}>
                                <span className="erp-type-table-cell font-mono whitespace-nowrap">
                                  {item.sku}
                                </span>{" "}
                                — {item.productName}
                              </td>
                              <td
                                data-label={t("table.unit")}
                                className="erp-type-table-cell whitespace-nowrap"
                              >
                                {item.unitCode} (×{" "}
                                {formatConversionFactorDisplay(item.conversionFactor)})
                              </td>
                              <td
                                data-label={t("status.ORDERED")}
                                className="erp-type-table-cell text-end whitespace-nowrap"
                              >
                                <QuantityDisplay
                                  value={item.orderedQuantity}
                                  scale={quantityScale}
                                />
                              </td>
                              <td
                                data-label={t("status.RECEIVED")}
                                className="erp-type-table-cell text-end whitespace-nowrap"
                              >
                                <QuantityDisplay
                                  value={item.receivedQuantity}
                                  scale={quantityScale}
                                />
                              </td>
                              <td
                                data-label={t("purchases.colRemaining")}
                                className={`erp-type-table-cell text-end whitespace-nowrap ${
                                  isDone
                                    ? "text-[var(--text-muted)]"
                                    : "font-semibold text-[var(--status-warning-fg)]"
                                }`}
                              >
                                <QuantityDisplay value={remainingQty} scale={quantityScale} />
                              </td>
                              <td
                                data-label={t("table.unitCost")}
                                className="erp-type-table-cell text-end whitespace-nowrap"
                              >
                                {formatMoneyDisplay(item.unitCost, currencyScale, currency)}
                              </td>
                              <td data-label={t("purchases.colReceiveNow")}>
                                {isDone ? (
                                  <StatusBadge status="RECEIVED" label={t("status.COMPLETED")} />
                                ) : (
                                  <Input
                                    aria-label={t("purchases.receiveQtyAriaLabel", {
                                      sku: item.sku,
                                    })}
                                    placeholder={formatQuantityDisplay(remainingQty, quantityScale)}
                                    value={receiveInputs[item.id] ?? ""}
                                    onChange={(event) =>
                                      setReceiveInputs((prev) => ({
                                        ...prev,
                                        [item.id]: event.target.value,
                                      }))
                                    }
                                    className="w-28 font-sans tabular-nums"
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {(detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") &&
                  !detail.approvedAt ? (
                    <Alert>
                      <AlertTitle>{t("purchases.approvalRequiredTitle")}</AlertTitle>
                      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                        <span>{t("purchases.approvalRequiredDesc")}</span>
                        {canApprove ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={approvePurchaseMutation.isPending}
                            onClick={() => approvePurchaseMutation.mutate(detail.id)}
                          >
                            {approvePurchaseMutation.isPending
                              ? t("purchases.approvingButton")
                              : t("purchases.approvePoButton")}
                          </Button>
                        ) : null}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {canWrite &&
                  (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") ? (
                    <div className="space-y-2 pt-1">
                      {detail.approvedAt ? (
                        <p
                          className={`erp-type-helper-text rounded-[var(--radius-sm)] border px-2.5 py-1.5 ${
                            receivePlan.mode === "INVALID"
                              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                              : receivePlan.mode === "PARTIAL"
                                ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {receivePlan.mode === "INVALID"
                            ? t("purchases.receiveModeInvalidHint")
                            : receivePlan.mode === "PARTIAL"
                              ? t("purchases.receiveModePartialHint", {
                                  purchaseNumber: detail.purchaseNumber,
                                })
                              : t("purchases.receiveModeFullHint", {
                                  purchaseNumber: detail.purchaseNumber,
                                })}
                        </p>
                      ) : null}
                      <div className="space-y-1">
                        <Label htmlFor="po-grn-notes">{t("purchases.grnNotesLabel")}</Label>
                        <Input
                          id="po-grn-notes"
                          value={receiveNotes}
                          onChange={(event) => setReceiveNotes(event.target.value)}
                          placeholder={t("purchases.grnNotesPlaceholder")}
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
                            {cancelMutation.isPending
                              ? t("actions.cancelling")
                              : t("purchases.cancelPoButton")}
                          </Button>
                        ) : (
                          <span />
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            receiveMutation.isPending ||
                            !detail.approvedAt ||
                            receivePlan.mode === "INVALID"
                          }
                          onClick={() => receiveMutation.mutate()}
                        >
                          {receiveMutation.isPending
                            ? t("purchases.receivingButton")
                            : receivePlan.mode === "PARTIAL"
                              ? t("purchases.postPartialReceiveButton")
                              : t("purchases.postFullReceiveButton")}
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {detail.goodsReceipts.length > 0 ? (
                    <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="erp-type-label text-[var(--text-secondary)]">
                          {t("purchases.goodsReceiptsHeading", {
                            count: detail.goodsReceipts.length,
                          })}
                        </h4>
                        <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-muted)]">
                          {t("purchases.grnLinkedToPoBadge", {
                            purchaseNumber: detail.purchaseNumber,
                          })}
                        </span>
                      </div>
                      <ul className="erp-type-table-cell space-y-1.5">
                        {detail.goodsReceipts.map((grn) => {
                          const grnTotal = computeGrnItemsTotal(grn.items, currencyScale);
                          return (
                            <li
                              key={grn.id}
                              className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                            >
                              <div>
                                <span className="font-mono font-semibold text-[var(--text-primary)]">
                                  {grn.receiptNumber}
                                </span>{" "}
                                <span className="text-[var(--text-muted)]">
                                  · {formatDisplayDateTime(grn.receivedAt, locale)}
                                </span>
                                {grn.notes ? (
                                  <span className="text-[var(--text-secondary)]">
                                    {" "}
                                    — {grn.notes}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)] tabular-nums">
                                <span>
                                  {grn.items.map((line, lineIdx) => (
                                    <span key={`${line.sku}-${lineIdx}`}>
                                      {lineIdx > 0 ? ", " : ""}
                                      <span className="font-mono">{line.sku}</span>:{" "}
                                      {formatQuantityDisplay(line.receivedQuantity, quantityScale)}{" "}
                                      {line.unitCode}
                                    </span>
                                  ))}
                                </span>
                                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                                  (
                                  {t("purchases.grnValueLabel", {
                                    amount: formatMoneyDisplay(grnTotal, currencyScale, currency),
                                  })}
                                  )
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>

                {/* Stage 2 · Supplier Invoices (AP Bills) */}
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      id="po-supplier-invoices-heading"
                      className="erp-type-subsection-title flex items-center gap-1.5 text-[var(--text-primary)]"
                    >
                      <Receipt className="size-4" aria-hidden="true" />
                      <span>
                        {t("purchases.stage2Heading", { count: detail.supplierInvoices.length })}
                      </span>
                    </h3>
                    <span className="erp-type-helper-text text-[var(--text-muted)]">
                      {t("purchases.stage2CreditSubtitle")}
                    </span>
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
                            <th>{t("table.invoiceNumber")}</th>
                            <th>{t("purchases.colLinkedGrn")}</th>
                            <th>{t("purchases.colVendorRef")}</th>
                            <th>{t("table.dueDate")}</th>
                            <th>{t("table.status")}</th>
                            <th className="text-end">{t("table.total")}</th>
                            <th className="text-end">{t("status.PAID")}</th>
                            <th className="text-end">{t("table.credited")}</th>
                            <th className="text-end">{t("table.outstanding")}</th>
                            {canWrite ? <th className="text-end">{t("table.action")}</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {detail.supplierInvoices.map((inv) => {
                            const canVoid =
                              canWrite &&
                              inv.status === "OPEN" &&
                              compareDecimal(inv.paidAmount, "0") === 0 &&
                              compareDecimal(inv.creditedAmount, "0") === 0;
                            const linkedGrnNo = inv.goodsReceiptId
                              ? (grnNumberById.get(inv.goodsReceiptId) ?? "GRN")
                              : t("purchases.poLevelBillOption");
                            return (
                              <tr key={inv.id}>
                                <td
                                  data-label={t("table.invoiceNumber")}
                                  className="erp-type-table-cell font-mono font-semibold"
                                >
                                  {inv.invoiceNumber}
                                </td>
                                <td
                                  data-label={t("purchases.colLinkedGrn")}
                                  className={`erp-type-table-cell whitespace-nowrap ${
                                    inv.goodsReceiptId
                                      ? "font-mono text-[var(--text-primary)]"
                                      : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {linkedGrnNo}
                                </td>
                                <td
                                  data-label={t("purchases.colVendorRef")}
                                  className="erp-type-table-cell font-mono"
                                >
                                  {inv.supplierReferenceNo ?? "—"}
                                </td>
                                <td
                                  data-label={t("table.dueDate")}
                                  className="erp-type-table-cell whitespace-nowrap"
                                >
                                  {inv.dueDate ? formatDisplayDate(inv.dueDate, locale) : "—"}
                                  {inv.creditTermDays !== null && inv.creditTermDays !== undefined
                                    ? ` (${t("common.daysShort", { days: inv.creditTermDays })})`
                                    : ""}
                                </td>
                                <td data-label={t("table.status")}>
                                  <StatusBadge
                                    status={inv.status}
                                    label={localizeStatus(inv.status)}
                                  />
                                </td>
                                <td
                                  data-label={t("table.total")}
                                  className="erp-type-table-cell text-end"
                                >
                                  {formatMoneyDisplay(inv.totalAmount, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("status.PAID")}
                                  className="erp-type-table-cell text-end"
                                >
                                  {formatMoneyDisplay(inv.paidAmount, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("table.credited")}
                                  className="erp-type-table-cell text-end"
                                >
                                  {formatMoneyDisplay(inv.creditedAmount, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("table.outstanding")}
                                  className="erp-type-table-cell text-end font-semibold"
                                >
                                  {formatMoneyDisplay(
                                    inv.outstandingAmount,
                                    currencyScale,
                                    currency,
                                  )}
                                </td>
                                {canWrite ? (
                                  <td
                                    data-label={t("table.action")}
                                    className="whitespace-nowrap text-end"
                                  >
                                    {canVoid ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        disabled={voidSupplierInvoiceMutation.isPending}
                                        onClick={() => voidSupplierInvoiceMutation.mutate(inv.id)}
                                      >
                                        {t("actions.voidAction")}
                                      </Button>
                                    ) : (
                                      <span className="erp-type-table-cell text-[var(--text-muted)]">
                                        —
                                      </span>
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
                    <p className="erp-type-helper-text text-[var(--text-muted)]">
                      {t("purchases.noSupplierInvoices")}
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
                        <Label htmlFor="sinv-grn">{t("purchases.linkedGrnLabel")}</Label>
                        <Select
                          id="sinv-grn"
                          value={sinvGrnId}
                          onChange={(event) => {
                            const nextGrnId = event.target.value;
                            setSinvGrnId(nextGrnId);
                            if (nextGrnId) {
                              const matchedGrn = detail.goodsReceipts.find(
                                (grn) => grn.id === nextGrnId,
                              );
                              if (matchedGrn) {
                                setSinvSubtotal(
                                  computeGrnItemsTotal(matchedGrn.items, currencyScale),
                                );
                              }
                            } else if (compareDecimal(workflow.unbilledAmount, "0") > 0) {
                              setSinvSubtotal(workflow.unbilledAmount);
                            }
                          }}
                        >
                          <option value="">{t("purchases.poLevelBillOption")}</option>
                          {detail.goodsReceipts.map((grn) => {
                            const grnTotal = computeGrnItemsTotal(grn.items, currencyScale);
                            return (
                              <option key={grn.id} value={grn.id}>
                                {t("purchases.grnOptionWithTotal", {
                                  receiptNumber: grn.receiptNumber,
                                  amount: formatMoneyDisplay(grnTotal, currencyScale, currency),
                                })}
                              </option>
                            );
                          })}
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="sinv-ref">{t("purchases.vendorBillNoLabel")}</Label>
                        <Input
                          id="sinv-ref"
                          value={sinvRefNo}
                          onChange={(event) => setSinvRefNo(event.target.value)}
                          placeholder="BILL-YEW-8821"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="sinv-subtotal">
                            {t("purchases.subtotalCurrencyLabel", { currency })}
                          </Label>
                          {compareDecimal(workflow.unbilledAmount, "0") > 0 ? (
                            <button
                              type="button"
                              onClick={() => setSinvSubtotal(workflow.unbilledAmount)}
                              className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                            >
                              {t("purchases.fillUnbilledAmountButton", {
                                amount: formatMoneyDisplay(
                                  workflow.unbilledAmount,
                                  currencyScale,
                                  currency,
                                ),
                              })}
                            </button>
                          ) : null}
                        </div>
                        <Input
                          id="sinv-subtotal"
                          value={sinvSubtotal}
                          onChange={(event) => setSinvSubtotal(event.target.value)}
                          placeholder={workflow.unbilledAmount}
                          className="font-sans tabular-nums"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="sinv-discount">
                          {t("purchases.discountCurrencyLabel", { currency })}
                        </Label>
                        <Input
                          id="sinv-discount"
                          value={sinvDiscount}
                          onChange={(event) => setSinvDiscount(event.target.value)}
                          className="font-sans tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="sinv-tax">
                          {t("purchases.taxTotalCurrencyLabel", { currency })}
                        </Label>
                        <Input
                          id="sinv-tax"
                          value={sinvTax}
                          onChange={(event) => setSinvTax(event.target.value)}
                          className="font-sans tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="sinv-credit-days">
                          {t("purchases.creditTermDaysLabel")}
                        </Label>
                        <Input
                          id="sinv-credit-days"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={3650}
                          value={sinvCreditTermDays}
                          onChange={(event) => setSinvCreditTermDays(event.target.value)}
                          placeholder={String(
                            suppliers.find((s) => s.id === detail.supplierId)?.paymentTermsDays ??
                              0,
                          )}
                          className="font-sans tabular-nums"
                        />
                        {(() => {
                          const supplierDefaultDays =
                            suppliers.find((s) => s.id === detail.supplierId)?.paymentTermsDays ??
                            0;
                          const parsedDays = sinvCreditTermDays.trim()
                            ? Number.parseInt(sinvCreditTermDays.trim(), 10)
                            : undefined;
                          const derived = computeDerivedDueDate(
                            new Date().toISOString().slice(0, 10),
                            parsedDays,
                            supplierDefaultDays,
                          );
                          return derived ? (
                            <p className="erp-type-helper-text text-[var(--text-muted)] tabular-nums">
                              {t("purchases.derivedDueText", {
                                date: formatDisplayDate(derived, locale),
                              })}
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
                            ? t("actions.recording")
                            : t("purchases.recordSupplierInvoiceButton")}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </div>

                {/* Stage 3 · Supplier AP Settlement */}
                {detail.payments.length > 0 ? (
                  <div className="erp-surface-subtle erp-type-table-cell space-y-1.5 rounded-[var(--radius-md)] p-3">
                    <h4 className="erp-type-label text-[var(--text-secondary)]">
                      {t("purchases.recordedPaymentsHeading", { count: detail.payments.length })}
                    </h4>
                    <ul className="space-y-1">
                      {detail.payments.map((pay) => (
                        <li
                          key={pay.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            <span className="font-semibold">
                              {localizeStatus(pay.paymentMethod)}
                            </span>{" "}
                            · {formatDisplayDate(pay.paidAt, locale)}
                            {pay.referenceNo
                              ? ` · ${t("common.refPrefix", { ref: pay.referenceNo })}`
                              : ""}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {formatMoneyDisplay(pay.amount, currencyScale, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {canPaySupplier &&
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
                      <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                        {t("purchases.stage3Heading")}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setPayAmount(detail.outstandingAmount)}
                        className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                      >
                        {t("purchases.fillFullApButton")}
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0 space-y-1">
                        <Label htmlFor="pay-method">{t("table.paymentMethod")}</Label>
                        <Select
                          id="pay-method"
                          value={payMethod}
                          onChange={(event) =>
                            setPayMethod(event.target.value as SupplierPayMethod)
                          }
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
                        <Label htmlFor="pay-sinv">
                          {t("purchases.supplierInvoiceOptionalLabel")}
                        </Label>
                        <Select
                          id="pay-sinv"
                          value={paySupplierInvoiceId}
                          onChange={(event) => {
                            const nextInvId = event.target.value;
                            setPaySupplierInvoiceId(nextInvId);
                            if (nextInvId) {
                              const matched = detail.supplierInvoices.find(
                                (inv) => inv.id === nextInvId,
                              );
                              if (matched) {
                                setPayAmount(matched.outstandingAmount);
                              }
                            }
                          }}
                        >
                          <option value="">{t("purchases.generalPoSettlementOption")}</option>
                          {detail.supplierInvoices
                            .filter(
                              (inv) => inv.status === "OPEN" || inv.status === "PARTIALLY_PAID",
                            )
                            .map((inv) => (
                              <option key={inv.id} value={inv.id}>
                                {t("purchases.dueLabelWithAmount", {
                                  invoiceNumber: inv.invoiceNumber,
                                  amount: formatMoneyDisplay(
                                    inv.outstandingAmount,
                                    currencyScale,
                                    currency,
                                  ),
                                })}
                              </option>
                            ))}
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pay-amount">
                          {t("common.paymentAmountLabel", { currency })}
                        </Label>
                        <Input
                          id="pay-amount"
                          value={payAmount}
                          onChange={(event) => setPayAmount(event.target.value)}
                          placeholder={detail.outstandingAmount}
                          className="font-sans tabular-nums"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pay-ref">{t("common.referenceNoOptional")}</Label>
                        <Input
                          id="pay-ref"
                          value={payRef}
                          onChange={(event) => setPayRef(event.target.value)}
                          placeholder="KBZ-88421"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="erp-type-helper-text text-[var(--text-secondary)]">
                        {t("purchases.stage3CashDrawerNote")}
                      </p>
                      <Button type="submit" size="sm" disabled={paymentMutation.isPending}>
                        {paymentMutation.isPending
                          ? t("actions.recording")
                          : t("purchases.recordSupplierPaymentButton")}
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
                    <h3 className="erp-type-subsection-title flex items-center gap-1.5 text-[var(--text-primary)]">
                      <PackageMinus className="size-4" aria-hidden="true" />
                      <span>{t("purchases.stage4Heading", { count: detail.returns.length })}</span>
                    </h3>

                    {detail.returns.length > 0 ? (
                      <ul className="erp-surface-subtle erp-type-table-cell space-y-1.5 rounded-[var(--radius-md)] p-3">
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
                            <span className="font-semibold tabular-nums">
                              {formatMoneyDisplay(ret.totalReturnAmount, currencyScale, currency)} (
                              {t("purchases.apCreditText", {
                                amount: formatMoneyDisplay(
                                  ret.apCreditApplied,
                                  currencyScale,
                                  currency,
                                ),
                              })}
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
                            <Label htmlFor="pret-reason">{t("common.returnReason")}</Label>
                            <Input
                              id="pret-reason"
                              value={returnReason}
                              onChange={(event) => setReturnReason(event.target.value)}
                              placeholder={t("purchases.returnReasonPlaceholder")}
                              required
                            />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <Label htmlFor="pret-sinv">
                              {t("purchases.applyCreditToInvoiceLabel")}
                            </Label>
                            <Select
                              id="pret-sinv"
                              value={returnInvoiceId}
                              onChange={(event) => setReturnInvoiceId(event.target.value)}
                            >
                              <option value="">{t("purchases.poLevelApCreditOption")}</option>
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
                                  className="erp-type-table-cell flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <p className="erp-cell-clamp font-medium">
                                      <span className="font-mono">{item.sku}</span> —{" "}
                                      {item.productName}
                                    </p>
                                    <p className="text-[var(--text-muted)]">
                                      {t("purchases.returnablePrefix")}{" "}
                                      <QuantityDisplay
                                        value={remaining}
                                        scale={quantityScale}
                                        unitCode={item.unitCode}
                                      />
                                    </p>
                                  </div>
                                  <Input
                                    aria-label={t("purchases.returnQtyAriaLabel", {
                                      sku: item.sku,
                                    })}
                                    placeholder="0"
                                    value={returnInputs[item.id] ?? ""}
                                    onChange={(event) =>
                                      setReturnInputs((prev) => ({
                                        ...prev,
                                        [item.id]: event.target.value,
                                      }))
                                    }
                                    className="w-24 font-sans tabular-nums"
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
                              ? t("purchases.returningButton")
                              : t("purchases.recordPurchaseReturnButton")}
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })()
        ) : (
          <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
        )}
      </SlideOverDrawer>

      {/* Supplier Products (M:N) Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedSupplierForProducts)}
        onClose={() => setSelectedSupplierForProducts(null)}
        title={
          selectedSupplierForProducts
            ? t("purchases.supplierCatalogTitleWithCode", {
                code: selectedSupplierForProducts.code,
              })
            : t("purchases.supplierCatalogTitleFallback")
        }
        description={selectedSupplierForProducts?.name}
        testId="purchases-supplier-products-drawer"
        size="lg"
      >
        <div className="space-y-4">
          {feedbackError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("purchases.supplierCatalogErrorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <h3 id="supplier-products-drawer-heading" className="sr-only">
            {t("purchases.supplierLinkedProductsHeading")}
          </h3>
          <ResponsiveTableWrapper headingId="supplier-products-drawer-heading" mode="scroll" flush>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>{t("table.product")}</th>
                  <th>{t("table.vendorSku")}</th>
                  <th className="text-end">{t("table.lastCost")}</th>
                  <th className="text-end">{t("table.lead")}</th>
                  <th>{t("table.preferred")}</th>
                  {canWrite ? <th className="text-end">{t("table.actions")}</th> : null}
                </tr>
              </thead>
              <tbody>
                {(supplierProductsQuery.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5} className="text-[var(--text-secondary)]">
                      {t("purchases.noLinkedProducts")}
                    </td>
                  </tr>
                ) : (
                  (supplierProductsQuery.data ?? []).map((link) => (
                    <tr key={link.id}>
                      <td data-label={t("table.product")}>
                        <span className="erp-type-table-cell font-mono font-semibold">
                          {link.sku}
                        </span>{" "}
                        — {link.productName}
                      </td>
                      <td
                        data-label={t("table.vendorSku")}
                        className="erp-type-table-cell font-mono"
                      >
                        {link.supplierProductCode ?? "—"}
                      </td>
                      <td
                        data-label={t("table.lastCost")}
                        className="erp-type-table-cell text-end whitespace-nowrap"
                      >
                        {link.lastPurchasePrice
                          ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                          : "—"}
                      </td>
                      <td
                        data-label={t("table.lead")}
                        className="erp-type-table-cell text-end whitespace-nowrap"
                      >
                        {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                          ? t("common.daysShort", { days: link.leadTimeDays })
                          : "—"}
                      </td>
                      <td data-label={t("table.preferred")}>
                        {link.isPreferred ? (
                          <StatusBadge status="ACTIVE" label={t("table.preferred")} />
                        ) : (
                          <span className="erp-type-table-cell text-[var(--text-muted)]">
                            {t("common.no")}
                          </span>
                        )}
                      </td>
                      {canWrite ? (
                        <td data-label={t("table.actions")} className="whitespace-nowrap text-end">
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
                              title={t("purchases.togglePreferredTitle")}
                              aria-label={t("purchases.togglePreferredTitle")}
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
                              title={t("purchases.unlinkProductTitle")}
                              aria-label={t("purchases.unlinkProductTitle")}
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
                <Label htmlFor="sup-link-product">{t("actions.linkProduct")}</Label>
                <Select
                  id="sup-link-product"
                  value={supLinkProductId}
                  onChange={(event) => setSupLinkProductId(event.target.value)}
                  required
                >
                  <option value="">{t("actions.selectProduct")}</option>
                  {(productsQuery.data ?? []).map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.sku} — {prod.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-sku">{t("common.vendorSkuOptional")}</Label>
                <Input
                  id="sup-link-sku"
                  value={supLinkVendorSku}
                  onChange={(event) => setSupLinkVendorSku(event.target.value)}
                  placeholder="YEW-CBL-25"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-price">{t("catalog.lastPurchaseCostLabel")}</Label>
                <Input
                  id="sup-link-price"
                  value={supLinkLastPrice}
                  onChange={(event) => setSupLinkLastPrice(event.target.value)}
                  placeholder="500.0000"
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-lead">{t("catalog.leadTimeDaysOptionalLabel")}</Label>
                <Input
                  id="sup-link-lead"
                  value={supLinkLeadDays}
                  onChange={(event) => setSupLinkLeadDays(event.target.value)}
                  placeholder="3"
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="flex items-center gap-2 pb-2 pt-5">
                <Checkbox
                  id="sup-link-preferred"
                  checked={supLinkPreferred}
                  onChange={(event) => setSupLinkPreferred(event.target.checked)}
                />
                <Label htmlFor="sup-link-preferred">{t("actions.setPreferredSupplier")}</Label>
              </div>
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" size="sm" disabled={linkSupplierProductMutation.isPending}>
                  {linkSupplierProductMutation.isPending
                    ? t("actions.linking")
                    : t("actions.linkProduct")}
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
        onOpenSupplierPurchases={(supplierCode) => {
          setActiveTab("orders");
          setStatusFilter("");
          setSearchTerm(supplierCode);
        }}
        onRecorded={(recorded) => {
          setPaymentDrawerOpen(false);
          setFeedbackError(null);
          const message = t("purchases.toasts.supplierPaymentRecorded", {
            paymentNumber: recorded.paymentNumber,
            amount: formatMoneyDisplay(recorded.totalAmount, currencyScale, currency),
          });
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

      {/* Supplier Detail & Edit Drawer */}
      <SlideOverDrawer
        open={Boolean(inspectedSupplier)}
        onClose={() => setSelectedSupplierId(null)}
        title={inspectedSupplier ? `${inspectedSupplier.code}` : t("common.recordDetails")}
        description={
          inspectedSupplier
            ? formatBilingualName(inspectedSupplier.name, inspectedSupplier.nameSecondary).primary
            : undefined
        }
        testId="supplier-detail-drawer"
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedSupplierId(null)}
            >
              {t("common.close")}
            </Button>
            {canWrite && inspectedSupplier ? (
              <Button
                type="submit"
                size="sm"
                form="supplier-detail-edit-form"
                disabled={updateSupplierMutation.isPending}
              >
                {updateSupplierMutation.isPending ? t("actions.saving") : t("actions.save")}
              </Button>
            ) : null}
          </div>
        }
      >
        {inspectedSupplier ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t("table.code")} value={inspectedSupplier.code} mono />
              <DetailField
                label={t("table.outstandingAp")}
                value={formatMoneyDisplay(
                  inspectedSupplier.outstandingApBalance,
                  currencyScale,
                  currency,
                )}
              />
              <DetailField
                label={t("table.terms")}
                value={t("purchases.termsDaysValue", {
                  days: inspectedSupplier.paymentTermsDays,
                })}
              />
              <DetailField label={t("table.phone")} value={inspectedSupplier.phone ?? "—"} mono />
              {inspectedSupplier.email ? (
                <DetailField label={t("common.emailOptional")} value={inspectedSupplier.email} />
              ) : null}
              {inspectedSupplier.address ? (
                <DetailField
                  label={t("common.addressOptional")}
                  value={inspectedSupplier.address}
                  fullWidth
                />
              ) : null}
            </DetailSummaryGrid>

            <DetailActionSection title={t("table.actions")}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = inspectedSupplier;
                  setSelectedSupplierId(null);
                  setStatementSupplier({
                    id: target.id,
                    label: `${target.code} — ${target.name}`,
                  });
                }}
              >
                {t("common.statement")}
              </Button>
              {canPaySupplier && compareDecimal(inspectedSupplier.outstandingApBalance, "0") > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const targetId = inspectedSupplier.id;
                    setSelectedSupplierId(null);
                    setPaymentDefaultSupplierId(targetId);
                    setPaymentDrawerOpen(true);
                  }}
                >
                  {t("actions.pay")}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = inspectedSupplier;
                  setSelectedSupplierId(null);
                  setActiveTab("orders");
                  setStatusFilter("");
                  setSearchTerm(target.code);
                }}
              >
                {t("purchases.viewSupplierPosButton")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = inspectedSupplier;
                  setSelectedSupplierId(null);
                  setSelectedSupplierForProducts({
                    id: target.id,
                    code: target.code,
                    name: target.name,
                  });
                }}
              >
                {t("common.products")}
              </Button>
            </DetailActionSection>

            {canWrite ? (
              <form
                id="supplier-detail-edit-form"
                className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  updateSupplierMutation.mutate(inspectedSupplier.id);
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="edit-sup-name">{t("purchases.supplierNameLabel")}</Label>
                  <Input
                    id="edit-sup-name"
                    value={editSupName}
                    onChange={(event) => setEditSupName(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-sup-name-secondary">{t("common.secondaryNameLabel")}</Label>
                  <Input
                    id="edit-sup-name-secondary"
                    value={editSupNameSecondary}
                    onChange={(event) => setEditSupNameSecondary(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-sup-phone">{t("common.phoneOptional")}</Label>
                  <Input
                    id="edit-sup-phone"
                    value={editSupPhone}
                    onChange={(event) => setEditSupPhone(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-sup-email">{t("common.emailOptional")}</Label>
                  <Input
                    id="edit-sup-email"
                    type="email"
                    value={editSupEmail}
                    onChange={(event) => setEditSupEmail(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-sup-terms">{t("purchases.supplierTermsLabel")}</Label>
                  <Input
                    id="edit-sup-terms"
                    type="number"
                    min={0}
                    value={editSupTermsDays}
                    onChange={(event) => setEditSupTermsDays(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-sup-address">{t("common.addressOptional")}</Label>
                  <Input
                    id="edit-sup-address"
                    value={editSupAddress}
                    onChange={(event) => setEditSupAddress(event.target.value)}
                  />
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Supplier Payment Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(inspectedSupplierPayment)}
        onClose={() => setSelectedSupplierPaymentId(null)}
        title={
          inspectedSupplierPayment
            ? inspectedSupplierPayment.paymentNumber
            : t("common.recordDetails")
        }
        description={
          inspectedSupplierPayment
            ? formatDisplayDateTime(inspectedSupplierPayment.paidAt, locale)
            : undefined
        }
        testId="supplier-payment-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedSupplierPaymentId(null)}
            >
              {t("common.close")}
            </Button>
          </div>
        }
      >
        {inspectedSupplierPayment ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("table.paymentNumber")}
                value={inspectedSupplierPayment.paymentNumber}
                mono
              />
              <DetailField
                label={t("table.date")}
                value={formatDisplayDateTime(inspectedSupplierPayment.paidAt, locale)}
              />
              <DetailField
                label={t("table.supplier")}
                fullWidth
                value={`${inspectedSupplierPayment.supplierCode} — ${inspectedSupplierPayment.supplierName}`}
              />
              <DetailField
                label={t("table.method")}
                value={localizeStatus(inspectedSupplierPayment.paymentMethod)}
              />
              <DetailField
                label={t("purchases.colRefNumber")}
                value={inspectedSupplierPayment.referenceNo ?? "—"}
                mono
              />
              <DetailField
                label={t("table.amount")}
                value={formatMoneyDisplay(
                  inspectedSupplierPayment.totalAmount,
                  currencyScale,
                  currency,
                )}
              />
              <DetailField
                label={t("purchases.colAllocations")}
                fullWidth
                value={
                  inspectedSupplierPayment.allocations.length > 0 ? (
                    <ul className="erp-type-table-cell space-y-1">
                      {inspectedSupplierPayment.allocations.map((alloc, index) => (
                        <li
                          key={`${alloc.supplierInvoiceNumber ?? alloc.purchaseNumber ?? index}`}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="font-mono">
                            {alloc.supplierInvoiceNumber ?? alloc.purchaseNumber ?? "—"}
                          </span>
                          <span className="tabular-nums">
                            {formatMoneyDisplay(alloc.amount, currencyScale, currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "—"
                  )
                }
              />
            </DetailSummaryGrid>
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
