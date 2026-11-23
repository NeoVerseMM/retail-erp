"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMoney,
  buildMyanmarSearchVariants,
  compareDecimal,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import {
  ArchiveRestore,
  Calculator,
  CheckCircle2,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/erp-ui";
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
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  computeTenderSettlement,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";
import { BRANCH_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CalculatePreview = components["schemas"]["CalculateSalesCartResponseDto"];
type PayMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";

interface PosCartRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
}

interface TenderRow {
  readonly key: string;
  readonly paymentMethod: PayMethod;
  readonly amount: string;
  readonly referenceNo: string;
}

function parseSafePositiveAmount(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const dec = toDecimal(trimmed);
    return dec.gt(0) ? dec.toString() : null;
  } catch {
    return null;
  }
}

function formatQuantityCue(raw: string): string {
  try {
    return toDecimal(raw).toString();
  } catch {
    return raw;
  }
}

function stepQuantity(rawQty: string, delta: 1 | -1): string {
  try {
    const updated =
      delta === 1 ? addMoney(rawQty || "0", "1", 4) : subtractMoney(rawQty || "0", "1", 4);
    const dec = toDecimal(updated);
    if (dec.lte(0)) {
      return "1";
    }
    return dec.toString();
  } catch {
    return "1";
  }
}

export default function PosPage() {
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canCreateSale = hasPermission("sales.create");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const canReadInventory = hasPermission("inventory.read");
  const canReadSales = hasPermission("sales.read");

  const lineCounterRef = useRef(1);
  const tenderCounterRef = useRef(1);
  const autoCalcSeqRef = useRef(0);

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [activeSaleId, setActiveSaleId] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [parkedDrawerOpen, setParkedDrawerOpen] = useState(false);

  const [cartLines, setCartLines] = useState<PosCartRow[]>([
    { key: "pos-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);
  const [discountType, setDiscountType] = useState<"" | "FIXED" | "PERCENTAGE">("");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [saleNotes, setSaleNotes] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([
    { key: "tender-1", paymentMethod: "CASH", amount: "", referenceNo: "" },
  ]);
  const [activeTenderKey, setActiveTenderKey] = useState<string>("tender-1");

  const [preview, setPreview] = useState<CalculatePreview | null>(null);
  const [isAutoCalculating, setIsAutoCalculating] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [approverEmail, setApproverEmail] = useState("");
  const [approverPassword, setApproverPassword] = useState("");
  const [overrideToken, setOverrideToken] = useState<string | null>(null);
  const [overrideHash, setOverrideHash] = useState<string | null>(null);
  const [overrideApprovedBy, setOverrideApprovedBy] = useState<string | null>(null);

  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const branchesQuery = useQuery({
    queryKey: BRANCH_QUERY_KEYS.options,
    enabled: canCreateSale && canReadBranches,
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
    queryKey: ["customers-pos"],
    enabled: canCreateSale && canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: {
          query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load customers."));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-pos"],
    enabled: canCreateSale && canReadProducts,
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

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canCreateSale,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
    },
  });

  const parkedSalesQuery = useQuery({
    queryKey: ["parked-sales"],
    enabled: canCreateSale && canReadSales,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/sales", {
        params: { query: { page: 1, limit: 20, sortOrder: "desc", status: "DRAFT" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load parked sales."));
      }
      return data.data;
    },
  });

  const shopProfileQuery = useQuery({
    queryKey: ["shop-profile"],
    enabled: canCreateSale && Boolean(session),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/settings/shop-profile");
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const branches = useMemo(
    () => (branchesQuery.data ?? []).filter((b) => b.isActive),
    [branchesQuery.data],
  );
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const product of products) {
      if (product.categoryId && product.categoryName && !seen.has(product.categoryId)) {
        seen.set(product.categoryId, product.categoryName);
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [products]);

  const filteredCatalog = useMemo(() => {
    const trimmed = catalogSearch.trim();
    const variants =
      trimmed.length > 0
        ? buildMyanmarSearchVariants(trimmed).map((variant) => variant.toLowerCase())
        : [];
    return products.filter((prod) => {
      if (selectedCategoryId !== "ALL" && prod.categoryId !== selectedCategoryId) {
        return false;
      }
      if (variants.length === 0) {
        return true;
      }
      const sku = prod.sku.toLowerCase();
      const name = prod.name.toLowerCase();
      const nameSecondary = prod.nameSecondary?.toLowerCase() ?? "";
      const categoryName = prod.categoryName?.toLowerCase() ?? "";
      return variants.some(
        (variant) =>
          sku.includes(variant) ||
          name.includes(variant) ||
          nameSecondary.includes(variant) ||
          categoryName.includes(variant),
      );
    });
  }, [catalogSearch, products, selectedCategoryId]);

  const defaultBranchId =
    session?.branchId ?? branches.find((b) => b.isDefault)?.id ?? branches[0]?.id ?? "";
  const effectiveBranchId = branchId || defaultBranchId;

  const walkInCustomer = customers.find((c) => c.isWalkIn);
  const effectiveCustomerId = customerId || walkInCustomer?.id || customers[0]?.id || "";
  const selectedCustomer = customers.find((c) => c.id === effectiveCustomerId);

  const posLoyaltyQuery = useQuery({
    queryKey: ["loyalty-account", effectiveCustomerId],
    enabled:
      canCreateSale &&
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

  const branchStockQuery = useQuery({
    queryKey: ["pos-branch-stock", effectiveBranchId],
    enabled: canCreateSale && canReadInventory && Boolean(effectiveBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/inventory", {
        params: {
          query: {
            page: 1,
            limit: 100,
            branchId: effectiveBranchId,
            sortOrder: "asc",
          },
        },
      });
      if (error || !data) {
        return [];
      }
      return data.data;
    },
  });

  const branchStockMap = useMemo(
    () => new Map((branchStockQuery.data ?? []).map((item) => [item.productId, item])),
    [branchStockQuery.data],
  );

  const inCartQtyMap = useMemo(() => {
    const totals = new Map<string, string>();
    for (const line of cartLines) {
      const pid = line.productId.trim();
      if (!pid) {
        continue;
      }
      const qty = line.quantity.trim() || "0";
      const current = totals.get(pid) ?? "0";
      try {
        const next = addMoney(current, qty, 4);
        if (toDecimal(next).gt(0)) {
          totals.set(pid, next);
        }
      } catch {
        // Ignore partial decimal input while cashier types.
      }
    }
    return totals;
  }, [cartLines]);

  const normalizedLines = useMemo(
    () =>
      cartLines
        .map((line) => {
          const pid = line.productId || products[0]?.id || "";
          const prod = productMap.get(pid);
          const uid = line.unitId || prod?.baseUnitId || "";
          if (!pid || !line.quantity.trim()) {
            return null;
          }
          return {
            productId: pid,
            ...(uid ? { unitId: uid } : {}),
            quantity: line.quantity.trim(),
            ...(line.actualUnitPrice.trim()
              ? { actualUnitPrice: line.actualUnitPrice.trim() }
              : {}),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    [cartLines, productMap, products],
  );

  const hasExplicitCartSelection = useMemo(
    () => cartLines.some((line) => Boolean(line.productId.trim())),
    [cartLines],
  );

  const normalizedDiscount = useMemo(
    () =>
      discountType && discountValue.trim()
        ? {
            discountType,
            discountValue: discountValue.trim(),
            ...(discountReason.trim() ? { reason: discountReason.trim() } : {}),
          }
        : null,
    [discountReason, discountType, discountValue],
  );

  // Debounced server-side calculation preview whenever cashier adjusts explicit cart lines.
  useEffect(() => {
    if (
      !canCreateSale ||
      !effectiveBranchId ||
      !effectiveCustomerId ||
      !hasExplicitCartSelection ||
      normalizedLines.length === 0
    ) {
      return;
    }

    const seq = ++autoCalcSeqRef.current;
    const timerId = window.setTimeout(() => {
      setIsAutoCalculating(true);
      void apiClient
        .POST("/api/v1/sales/calculate", {
          body: {
            branchId: effectiveBranchId,
            customerId: effectiveCustomerId,
            saleId: activeSaleId,
            invoiceDiscount: normalizedDiscount,
            items: normalizedLines,
          },
        })
        .then(({ data }) => {
          if (seq !== autoCalcSeqRef.current || !data) {
            return;
          }
          setPreview(data);
          setOverrideToken((prev) =>
            overrideHash && data.cartPayloadHash !== overrideHash ? null : prev,
          );
        })
        .finally(() => {
          if (seq === autoCalcSeqRef.current) {
            setIsAutoCalculating(false);
          }
        });
    }, 250);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    activeSaleId,
    canCreateSale,
    effectiveBranchId,
    effectiveCustomerId,
    hasExplicitCartSelection,
    normalizedDiscount,
    normalizedLines,
    overrideHash,
  ]);

  const calculateMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and at least one product line are required.");
      }
      const { data, error } = await apiClient.POST("/api/v1/sales/calculate", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to calculate cart preview."));
      }
      return data;
    },
    onSuccess: (data) => {
      setPreview(data);
      if (overrideHash && data.cartPayloadHash !== overrideHash) {
        setOverrideToken(null);
        setOverrideHash(null);
        setOverrideApprovedBy(null);
      }
      setFeedbackError(null);
      if (tenders.length === 1 && !tenders[0]!.amount.trim() && data.customerIsWalkIn) {
        setTenders([{ ...tenders[0]!, amount: data.grandTotal }]);
      }
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Unable to calculate preview.");
    },
  });

  const overrideMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Complete cart lines before requesting override.");
      }
      const { data, error } = await apiClient.POST("/api/v1/sales/discount-overrides", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
          reason: overrideReason.trim(),
          ...(approverEmail.trim() ? { approverEmail: approverEmail.trim() } : {}),
          ...(approverPassword ? { approverPassword } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to authorize discount override."));
      }
      return data;
    },
    onSuccess: (data) => {
      setOverrideToken(data.overrideToken);
      setOverrideHash(data.cartPayloadHash);
      setOverrideApprovedBy(data.approvedByName);
      setOverrideModalOpen(false);
      setApproverPassword("");
      setFeedbackError(null);
      const message = `Discount override authorized by ${data.approvedByName}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : "Override failed.");
    },
  });

  const parkSaleMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and cart items are required to park a sale.");
      }
      if (activeSaleId) {
        const { data, error } = await apiClient.PATCH("/api/v1/sales/{id}", {
          params: { path: { id: activeSaleId } },
          body: {
            customerId: effectiveCustomerId,
            invoiceDiscount: normalizedDiscount,
            notes: saleNotes.trim() || null,
            items: normalizedLines,
          },
        });
        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, "Unable to update parked cart."));
        }
        return data;
      }

      const { data, error } = await apiClient.POST("/api/v1/sales", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          channel: "POS",
          invoiceDiscount: normalizedDiscount,
          notes: saleNotes.trim() || null,
          items: normalizedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to park draft sale."));
      }
      return data;
    },
    onSuccess: (saved) => {
      setActiveSaleId(saved.id);
      setFeedbackError(null);
      const message = `Parked draft cart ${saved.saleNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to park sale.");
    },
  });

  const voidParkedSaleMutation = useMutation({
    mutationFn: async (saleId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/sales/{id}/void", {
        params: { path: { id: saleId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to discard parked sale."));
      }
      return data;
    },
    onSuccess: (voided) => {
      if (activeSaleId === voided.id) {
        setActiveSaleId(null);
      }
      setFeedbackError(null);
      const message = `Discarded parked cart ${voided.saleNumber}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to discard parked sale.");
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and cart items are required for checkout.");
      }

      const activeTenders = tenders
        .filter((item) => {
          const trimmed = item.amount.trim();
          if (!trimmed) {
            return false;
          }
          try {
            return compareDecimal(trimmed, "0") > 0;
          } catch {
            return false;
          }
        })
        .map((item) => ({
          paymentMethod: item.paymentMethod,
          amount: item.amount.trim(),
          referenceNo: item.referenceNo.trim() || null,
        }));

      const { data, error } = await apiClient.POST("/api/v1/sales/checkout", {
        params: { header: { "Idempotency-Key": crypto.randomUUID() } },
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          saleId: activeSaleId,
          channel: "POS",
          invoiceDiscount: normalizedDiscount,
          notes: saleNotes.trim() || null,
          ...(overrideToken ? { discountOverrideToken: overrideToken } : {}),
          items: normalizedLines,
          ...(activeTenders.length > 0 ? { payments: activeTenders } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "POS checkout failed."));
      }
      return data;
    },
    onSuccess: (res) => {
      resetCartState();
      const message = `Completed sale ${res.sale.saleNumber} -> Invoice ${
        res.invoice.invoiceNumber ?? res.invoice.id
      } (${formatMoneyDisplay(res.invoice.grandTotal, currencyScale, currency)}).`;
      setFeedbackError(null);
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });

      const firstReceiptId = res.payments[0]?.receiptId ?? null;
      if (firstReceiptId) {
        setPrintReceiptId(firstReceiptId);
      }

      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["pos-branch-stock"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "POS checkout failed.");
    },
  });

  function resetCartState(): void {
    setActiveSaleId(null);
    setOverrideToken(null);
    setOverrideHash(null);
    setOverrideApprovedBy(null);
    setPreview(null);
    setDiscountType("");
    setDiscountValue("");
    setDiscountReason("");
    setSaleNotes("");
    lineCounterRef.current += 1;
    setCartLines([
      {
        key: `pos-line-reset-${lineCounterRef.current}`,
        productId: "",
        unitId: "",
        quantity: "1",
        actualUnitPrice: "",
      },
    ]);
    tenderCounterRef.current += 1;
    const resetTenderKey = `tender-reset-${tenderCounterRef.current}`;
    setTenders([
      {
        key: resetTenderKey,
        paymentMethod: "CASH",
        amount: "",
        referenceNo: "",
      },
    ]);
    setActiveTenderKey(resetTenderKey);
  }

  function updateCartLine(key: string, patch: Partial<PosCartRow>): void {
    setCartLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function handleQuickPickProduct(product: (typeof products)[number]): void {
    setCartLines((prev) => {
      const emptyPlaceholderIdx = prev.findIndex((row) => !row.productId.trim());
      if (emptyPlaceholderIdx >= 0) {
        return prev.map((row, index) =>
          index === emptyPlaceholderIdx
            ? {
                ...row,
                productId: product.id,
                unitId: product.baseUnitId,
                quantity: "1",
                actualUnitPrice: product.defaultSellingPrice,
              }
            : row,
        );
      }

      const existingIdx = prev.findIndex(
        (row) =>
          row.productId === product.id && (row.unitId || product.baseUnitId) === product.baseUnitId,
      );
      if (existingIdx >= 0) {
        return prev.map((row, index) =>
          index === existingIdx ? { ...row, quantity: stepQuantity(row.quantity, 1) } : row,
        );
      }

      lineCounterRef.current += 1;
      return [
        ...prev,
        {
          key: `pos-line-${lineCounterRef.current}`,
          productId: product.id,
          unitId: product.baseUnitId,
          quantity: "1",
          actualUnitPrice: product.defaultSellingPrice,
        },
      ];
    });
  }

  function handleLoadParkedSale(sale: NonNullable<typeof parkedSalesQuery.data>[number]): void {
    setActiveSaleId(sale.id);
    setBranchId(sale.branchId);
    setCustomerId(sale.customerId);
    setDiscountType(sale.discountType ?? "");
    setDiscountValue(sale.discountValue ?? "");
    setDiscountReason(sale.discountReason ?? "");
    setSaleNotes(sale.notes ?? "");
    setCartLines(
      sale.items.map((item) => ({
        key: item.id,
        productId: item.productId,
        unitId: item.unitId,
        quantity: item.quantity,
        actualUnitPrice: item.actualUnitPrice,
      })),
    );
    setPreview(null);
    setParkedDrawerOpen(false);
    const message = `Loaded parked cart ${sale.saleNumber}.`;
    setFeedbackSuccess(message);
    pushToast({ title: message, variant: "info" });
  }

  function handleCheckoutSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    checkoutMutation.mutate();
  }

  if (!canCreateSale) {
    return <PermissionDeniedAlert permission="sales.create" />;
  }

  const parkedSales = parkedSalesQuery.data ?? [];
  const shopProfile = shopProfileQuery.data;
  const quantityScale =
    shopProfile &&
    shopProfile.tenantId === session?.tenant?.id &&
    typeof shopProfile.quantityScale === "number"
      ? shopProfile.quantityScale
      : DEFAULT_QUANTITY_DISPLAY_SCALE;
  const hasWalletTender = tenders.some((row) => row.paymentMethod === "BANK_TRANSFER");
  const activeTargetTenderKey =
    tenders.find((row) => row.key === activeTenderKey)?.key ??
    tenders[tenders.length - 1]?.key ??
    "";
  const activeTargetMethod =
    tenders.find((row) => row.key === activeTargetTenderKey)?.paymentMethod ?? "CASH";
  const settlementSummary = computeTenderSettlement(
    tenders.map((row) => row.amount),
    preview?.grandTotal ?? null,
    currencyScale,
  );

  function handleSelectQuickPayChip(method: PayMethod): void {
    setTenders((prev) =>
      prev.map((row) =>
        row.key === activeTargetTenderKey ? { ...row, paymentMethod: method } : row,
      ),
    );
  }

  function handleFillExactTender(rowKey: string): void {
    if (!preview) {
      return;
    }
    const otherAmounts = tenders
      .filter((row) => row.key !== rowKey)
      .map((row) => parseSafePositiveAmount(row.amount))
      .filter((val): val is string => val !== null);
    const alreadyCovered = otherAmounts.length > 0 ? sumMoney(otherAmounts, currencyScale) : "0";
    const remaining = subtractMoney(preview.grandTotal, alreadyCovered, currencyScale);
    const fillAmount = compareDecimal(remaining, "0") > 0 ? remaining : preview.grandTotal;
    setTenders((prev) =>
      prev.map((row) => (row.key === rowKey ? { ...row, amount: fillAmount } : row)),
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.sales}
        title={t.pages.pos.title}
        subtitle={t.pages.pos.subtitle}
        badge={
          activeSaleId ? (
            <StatusBadge status="PARKED" label={localizeStatus("PARKED")} />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canReadSales ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="pos-parked-carts-trigger"
                onClick={() => setParkedDrawerOpen(true)}
                className="gap-1.5"
              >
                <ArchiveRestore className="size-4" aria-hidden="true" />
                <span>
                  {t.pos.parkedCarts} ({parkedSales.length})
                </span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                resetCartState();
                setFeedbackError(null);
                setFeedbackSuccess(null);
              }}
            >
              {t.actions.clearCart}
            </Button>
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>POS error</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>POS update</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left Pane: Quick-Pick Catalog + Structured Cart Line Editor */}
        <div className="space-y-5 lg:col-span-7">
          {canReadProducts ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShoppingCart
                    className="size-4 text-sky-700 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  {t.pos.quickPickGrid}
                </CardTitle>
                <CardDescription>{t.pos.quickPickDesc}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <search aria-label={t.pos.searchProductsPlaceholder} className="relative block">
                  <label htmlFor="pos-catalog-search" className="sr-only">
                    {t.pos.searchProductsPlaceholder}
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                  <Input
                    id="pos-catalog-search"
                    type="search"
                    value={catalogSearch}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    placeholder={t.pos.searchProductsPlaceholder}
                    className="pl-9"
                  />
                </search>

                {categories.length > 0 ? (
                  <div
                    role="group"
                    aria-label={t.table.category}
                    className="flex flex-wrap gap-1.5"
                  >
                    <button
                      type="button"
                      aria-pressed={selectedCategoryId === "ALL"}
                      onClick={() => setSelectedCategoryId("ALL")}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        selectedCategoryId === "ALL"
                          ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {t.pos.allCategories}
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={selectedCategoryId === cat.id}
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          selectedCategoryId === cat.id
                            ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                ) : null}

                {filteredCatalog.length === 0 ? (
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                  />
                ) : (
                  <div className="grid max-h-80 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                    {filteredCatalog.map((prod) => {
                      const label = formatBilingualName(prod.name, prod.nameSecondary);
                      const inCartQtyRaw = inCartQtyMap.get(prod.id);
                      const isInCart = Boolean(inCartQtyRaw);
                      const inCartQtyDisplay = inCartQtyRaw ? formatQuantityCue(inCartQtyRaw) : "";
                      const stockRow = branchStockMap.get(prod.id);
                      const availableRaw = stockRow
                        ? subtractMoney(stockRow.quantityOnHand, stockRow.reservedQuantity, 4)
                        : null;
                      const availableDisplay = availableRaw
                        ? formatQuantityDisplay(availableRaw, quantityScale)
                        : null;
                      const isOutOfStock = availableRaw
                        ? compareDecimal(availableRaw, "0") <= 0
                        : false;
                      const isLowStock = Boolean(stockRow?.isLowStock) && !isOutOfStock;

                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleQuickPickProduct(prod)}
                          className={`group flex flex-col justify-between rounded-xl border p-3 text-start transition-[border-color,background-color,box-shadow,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 ${
                            isInCart
                              ? "border-sky-600 bg-sky-50/70 ring-1 ring-sky-600/20 dark:border-sky-400 dark:bg-sky-950/35 dark:ring-sky-400/25"
                              : "border-slate-200 bg-white hover:border-sky-500 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-sky-400 dark:hover:bg-sky-950/30"
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-start justify-between gap-1.5">
                              <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {prod.sku}
                              </span>
                              {isInCart ? (
                                <span
                                  data-testid={`pos-incart-pill-${prod.id}`}
                                  className="inline-flex shrink-0 items-center rounded-full border border-sky-300 bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-900 tabular-nums dark:border-sky-700 dark:bg-sky-900/70 dark:text-sky-100"
                                >
                                  {t.pos.inCartBadge} ({inCartQtyDisplay})
                                </span>
                              ) : null}
                            </div>
                            <p className="line-clamp-2 text-xs leading-snug font-semibold text-slate-900 dark:text-slate-100">
                              {label.primary}
                            </p>
                            {label.secondary ? (
                              <p className="font-myanmar line-clamp-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {label.secondary}
                              </p>
                            ) : null}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold text-sky-800 tabular-nums dark:bg-slate-800 dark:text-sky-300">
                              {formatMoneyDisplay(
                                prod.defaultSellingPrice,
                                currencyScale,
                                currency,
                              )}
                            </span>
                            {availableDisplay !== null ? (
                              <span
                                className={`text-[11px] font-medium tabular-nums ${
                                  isOutOfStock
                                    ? "text-rose-700 dark:text-rose-300"
                                    : isLowStock
                                      ? "text-amber-700 dark:text-amber-300"
                                      : "text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                {t.table.stock}: {availableDisplay}{" "}
                                {stockRow?.baseUnitCode ?? prod.baseUnitCode}
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <CardTitle className="text-base">{t.pos.activeCart}</CardTitle>
                <CardDescription>{t.pos.activeCartDesc}</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-auto min-h-9 w-full max-w-full shrink-0 whitespace-normal px-3 py-2 text-center leading-snug sm:w-auto"
                onClick={() => {
                  lineCounterRef.current += 1;
                  setCartLines((prev) => [
                    ...prev,
                    {
                      key: `pos-line-${lineCounterRef.current}`,
                      productId: products[0]?.id ?? "",
                      unitId: products[0]?.baseUnitId ?? "",
                      quantity: "1",
                      actualUnitPrice: products[0]?.defaultSellingPrice ?? "",
                    },
                  ]);
                }}
              >
                <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.actions.addLine}</span>
              </Button>
            </CardHeader>

            <CardContent className="space-y-3">
              {cartLines.map((row, index) => {
                const prodId = row.productId || products[0]?.id || "";
                const prod = productMap.get(prodId);
                const baseUnitOption = prod ? unitMap.get(prod.baseUnitId) : undefined;
                const effectiveUnitId = row.unitId || prod?.baseUnitId || "";

                return (
                  <div
                    key={row.key}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    {/* Tier 1: Product Selection + Remove */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <Label htmlFor={`pos-prod-${row.key}`}>
                          {t.pos.cartItemLabel} #{index + 1}
                        </Label>
                        <select
                          id={`pos-prod-${row.key}`}
                          className={SELECT_FIELD_CLASSNAME}
                          value={prodId}
                          onChange={(event) => {
                            const nextProd = productMap.get(event.target.value);
                            updateCartLine(row.key, {
                              productId: event.target.value,
                              unitId: nextProd?.baseUnitId ?? "",
                              actualUnitPrice: nextProd?.defaultSellingPrice ?? "",
                            });
                          }}
                        >
                          <option value="">{t.pos.selectProductOption}</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                              {p.defaultSellingPrice})
                            </option>
                          ))}
                        </select>
                        {prod?.nameSecondary && prod.nameSecondary !== prod.name ? (
                          <p className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                            {prod.nameSecondary}
                          </p>
                        ) : null}
                      </div>

                      {cartLines.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove line ${index + 1}`}
                          onClick={() =>
                            setCartLines((prev) => prev.filter((item) => item.key !== row.key))
                          }
                          className="mt-6 shrink-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-950/60"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>

                    {/* Tier 2: Balanced Unit, Qty Stepper, and Unit Price */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <div className="min-w-0 space-y-1 sm:col-span-4">
                        <Label htmlFor={`pos-unit-${row.key}`}>
                          {t.pos.unitLabel} #{index + 1}
                        </Label>
                        <select
                          id={`pos-unit-${row.key}`}
                          className={SELECT_FIELD_CLASSNAME}
                          value={effectiveUnitId}
                          onChange={(event) =>
                            updateCartLine(row.key, { unitId: event.target.value })
                          }
                        >
                          {prod ? (
                            <option value={prod.baseUnitId}>
                              {baseUnitOption?.code ?? "Base"} (1x)
                            </option>
                          ) : null}
                          {units
                            .filter((u) => !prod || u.id !== prod.baseUnitId)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code} ({u.name})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="min-w-0 space-y-1 sm:col-span-4">
                        <Label htmlFor={`pos-qty-${row.key}`}>
                          {t.pos.qty} #{index + 1}
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-9 shrink-0"
                            aria-label={`Decrease quantity line ${index + 1}`}
                            onClick={() =>
                              updateCartLine(row.key, { quantity: stepQuantity(row.quantity, -1) })
                            }
                          >
                            <Minus className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Input
                            id={`pos-qty-${row.key}`}
                            inputMode="decimal"
                            value={row.quantity}
                            onChange={(event) =>
                              updateCartLine(row.key, { quantity: event.target.value })
                            }
                            className="min-w-[3rem] flex-1 text-center font-mono tabular-nums"
                            required
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-9 shrink-0"
                            aria-label={`Increase quantity line ${index + 1}`}
                            onClick={() =>
                              updateCartLine(row.key, { quantity: stepQuantity(row.quantity, 1) })
                            }
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <div className="min-w-0 space-y-1 sm:col-span-4">
                        <Label htmlFor={`pos-price-${row.key}`}>{t.pos.unitPrice}</Label>
                        <Input
                          id={`pos-price-${row.key}`}
                          inputMode="decimal"
                          value={row.actualUnitPrice}
                          onChange={(event) =>
                            updateCartLine(row.key, { actualUnitPrice: event.target.value })
                          }
                          placeholder={prod?.defaultSellingPrice ?? "Auto"}
                          className="w-full min-w-0 font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3 sm:items-end dark:border-slate-800">
                <div className="space-y-1">
                  <Label htmlFor="pos-disc-type">{t.pos.invoiceDiscountTypeLabel}</Label>
                  <select
                    id="pos-disc-type"
                    className={`${SELECT_FIELD_CLASSNAME} h-10`}
                    value={discountType}
                    onChange={(event) =>
                      setDiscountType(event.target.value as "" | "FIXED" | "PERCENTAGE")
                    }
                  >
                    <option value="">{t.pos.noInvoiceDiscountOption}</option>
                    <option value="FIXED">
                      {t.pos.fixedAmountOption} ({currency})
                    </option>
                    <option value="PERCENTAGE">{t.pos.percentageOption}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="pos-disc-val">{t.pos.discountValueLabel}</Label>
                  <Input
                    id="pos-disc-val"
                    value={discountValue}
                    onChange={(event) => setDiscountValue(event.target.value)}
                    disabled={!discountType}
                    placeholder={discountType === "PERCENTAGE" ? "10" : "2500"}
                    className="font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="pos-disc-reason">{t.pos.discountReasonLabel}</Label>
                  <Input
                    id="pos-disc-reason"
                    value={discountReason}
                    onChange={(event) => setDiscountReason(event.target.value)}
                    disabled={!discountType}
                    placeholder="VIP / Volume"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="pos-notes">{t.pos.saleNotesLabel}</Label>
                <Input
                  id="pos-notes"
                  value={saleNotes}
                  onChange={(event) => setSaleNotes(event.target.value)}
                  placeholder="..."
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Sticky Pane: Context + Live Calculation + Split Tenders + Checkout */}
        <form
          onSubmit={handleCheckoutSubmit}
          className="space-y-4 lg:sticky lg:top-20 lg:col-span-5"
        >
          <Card>
            <CardHeader className="border-b border-slate-100 pb-3 dark:border-slate-800">
              <CardTitle className="text-base">{t.pos.inspectorTitle}</CardTitle>
              <CardDescription>{t.pos.inspectorDesc}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              {/* Zone 1: Customer & Branch Context */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pos-branch">{t.pos.branchSelector}</Label>
                    <select
                      id="pos-branch"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveBranchId}
                      disabled={Boolean(activeSaleId)}
                      onChange={(event) => setBranchId(event.target.value)}
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pos-customer">{t.pos.customerSelector}</Label>
                    <select
                      id="pos-customer"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveCustomerId}
                      onChange={(event) => setCustomerId(event.target.value)}
                    >
                      {customers.map((c) => {
                        const displayName = formatBilingualName(c.name, c.nameSecondary).primary;
                        const walkInSuffix =
                          c.isWalkIn && !c.name.includes("Walk-In") ? " (Walk-In)" : "";
                        return (
                          <option key={c.id} value={c.id}>
                            {c.code} — {displayName}
                            {walkInSuffix}
                          </option>
                        );
                      })}
                    </select>
                    {selectedCustomer && !selectedCustomer.isWalkIn ? (
                      <p className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {posLoyaltyQuery.data?.programActive
                          ? `Loyalty: ${posLoyaltyQuery.data.currentBalance} pts (max ${posLoyaltyQuery.data.maxRedeemPercent}%)`
                          : "Partial / credit settlement allowed"}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={calculateMutation.isPending}
                    onClick={() => calculateMutation.mutate()}
                    className="gap-1.5"
                  >
                    <Calculator className="size-3.5" aria-hidden="true" />
                    <span>
                      {calculateMutation.isPending || isAutoCalculating
                        ? t.pos.calculating
                        : t.pos.calculateTotals}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={parkSaleMutation.isPending}
                    onClick={() => parkSaleMutation.mutate()}
                    className="gap-1.5"
                  >
                    <PauseCircle className="size-3.5" aria-hidden="true" />
                    <span>{activeSaleId ? t.pos.updateParkedCart : t.pos.parkCurrentCart}</span>
                  </Button>
                </div>
              </div>

              {/* Zone 2: Discount Summary & Server Totals Box */}
              <div className="space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-slate-800">
                {normalizedDiscount ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                    <span className="font-medium">
                      {t.pos.invoiceDiscount}:{" "}
                      {normalizedDiscount.discountType === "PERCENTAGE"
                        ? `${normalizedDiscount.discountValue}%`
                        : formatMoneyDisplay(
                            normalizedDiscount.discountValue,
                            currencyScale,
                            currency,
                          )}
                    </span>
                    {normalizedDiscount.reason ? (
                      <span className="text-[11px] opacity-80">{normalizedDiscount.reason}</span>
                    ) : null}
                  </div>
                ) : null}

                {preview ? (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>{t.pos.catalogSubtotal}</span>
                      <span className="font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(preview.catalogSubtotal, currencyScale, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>{t.pos.linePriceAdjustments}</span>
                      <span className="font-mono whitespace-nowrap tabular-nums">
                        -
                        {formatMoneyDisplay(
                          preview.linePriceReductionTotal,
                          currencyScale,
                          currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>{t.pos.invoiceDiscount}</span>
                      <span className="font-mono whitespace-nowrap tabular-nums">
                        -{formatMoneyDisplay(preview.discountTotal, currencyScale, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>{t.pos.tax}</span>
                      <span className="font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(preview.taxTotal, currencyScale, currency)}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-2.5 text-lg font-bold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                      <span>{t.pos.grandTotal}</span>
                      <span className="font-mono text-xl whitespace-nowrap text-sky-700 tabular-nums dark:text-sky-400">
                        {formatMoneyDisplay(preview.grandTotal, currencyScale, currency)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {t.pos.effectiveDiscount}: {preview.effectiveDiscountPercent}% (
                      {t.pos.roleCapLabel}: {preview.callerMaxDiscountPercent}%)
                    </div>

                    {preview.lines.some((l) => !l.hasSufficientStock) ? (
                      <Alert variant="destructive">
                        <AlertTitle>{t.pos.insufficientStockTitle}</AlertTitle>
                        <AlertDescription>{t.pos.insufficientStockDesc}</AlertDescription>
                      </Alert>
                    ) : null}

                    {preview.requiresDiscountOverride ? (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
                        {overrideToken && overrideHash === preview.cartPayloadHash ? (
                          <p className="font-medium text-emerald-800 dark:text-emerald-300">
                            Override authorized by {overrideApprovedBy ?? "Manager"}.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            <p>
                              Effective discount exceeds your role cap. Manager approval is
                              required.
                            </p>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setOverrideModalOpen(true)}
                            >
                              Request Manager Override
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-950/40 dark:text-slate-300">
                    {t.pos.previewPlaceholderPrompt}
                  </p>
                )}
              </div>

              {/* Zone 3: Payment Chips + Tenders + Wallet Receiver */}
              <div className="space-y-3 border-t border-slate-200 pt-3.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:text-slate-300">
                    <CreditCard className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t.pos.tenders}</span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto min-h-8 max-w-full whitespace-normal px-2.5 py-1.5 text-xs leading-snug"
                    onClick={() => {
                      tenderCounterRef.current += 1;
                      const nextKey = `tender-${tenderCounterRef.current}`;
                      setTenders((prev) => [
                        ...prev,
                        {
                          key: nextKey,
                          paymentMethod: "BANK_TRANSFER",
                          amount: "",
                          referenceNo: "",
                        },
                      ]);
                      setActiveTenderKey(nextKey);
                    }}
                  >
                    + {t.actions.addTender}
                  </Button>
                </div>

                {/* Quick Payment Method Chips */}
                <div
                  role="group"
                  aria-label={t.pos.quickPayLabel}
                  data-testid="pos-payment-method-chips"
                  className="flex flex-wrap gap-1.5"
                >
                  {(["CASH", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"] as const).map((method) => {
                    const active = activeTargetMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        data-testid={`pos-chip-${method}`}
                        aria-pressed={active}
                        onClick={() => handleSelectQuickPayChip(method)}
                        className={`min-h-[36px] rounded-lg border px-2.5 py-1.5 text-xs leading-snug font-semibold transition-colors ${
                          active
                            ? "border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        {t.pos.quickPayChips[method]}
                      </button>
                    );
                  })}
                </div>

                {/* Inline Shop KBZPay / WavePay Receiver Banner */}
                {hasWalletTender && (shopProfile?.kbzPayPhone || shopProfile?.wavePayPhone) ? (
                  <div
                    data-testid="pos-wallet-receiver-box"
                    className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100"
                  >
                    <p className="flex items-center gap-1.5 font-semibold">
                      <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.pos.walletReceiverTitle}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-sky-800 dark:text-sky-200">
                      {t.pos.walletReceiverHint}
                    </p>
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                      {shopProfile.kbzPayPhone ? (
                        <p className="font-mono font-medium">
                          KBZPay: {shopProfile.kbzPayPhone}
                          {shopProfile.kbzPayName ? ` (${shopProfile.kbzPayName})` : ""}
                        </p>
                      ) : null}
                      {shopProfile.wavePayPhone ? (
                        <p className="font-mono font-medium">
                          WavePay: {shopProfile.wavePayPhone}
                          {shopProfile.wavePayName ? ` (${shopProfile.wavePayName})` : ""}
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {tenders.map((tender, idx) => (
                  <div
                    key={tender.key}
                    onFocus={() => setActiveTenderKey(tender.key)}
                    className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    {/* Row A: Payment Method (+ Remove button if multiple lines) */}
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <Label htmlFor={`tender-method-${tender.key}`} className="leading-snug">
                          {t.pos.tenderMethod} #{idx + 1}
                        </Label>
                        <select
                          id={`tender-method-${tender.key}`}
                          className={SELECT_FIELD_CLASSNAME}
                          value={tender.paymentMethod}
                          onChange={(event) => {
                            setActiveTenderKey(tender.key);
                            setTenders((prev) =>
                              prev.map((row) =>
                                row.key === tender.key
                                  ? { ...row, paymentMethod: event.target.value as PayMethod }
                                  : row,
                              ),
                            );
                          }}
                        >
                          <option value="CASH">{localizeStatus("CASH")}</option>
                          <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                          <option value="CARD">{localizeStatus("CARD")}</option>
                          <option value="CREDIT_NOTE">{localizeStatus("CREDIT_NOTE")}</option>
                          <option value="LOYALTY">{localizeStatus("LOYALTY")}</option>
                          <option value="OTHER">{localizeStatus("OTHER")}</option>
                        </select>
                      </div>
                      {tenders.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove tender ${idx + 1}`}
                          onClick={() =>
                            setTenders((prev) => prev.filter((row) => row.key !== tender.key))
                          }
                          className="shrink-0 text-rose-600 dark:text-rose-400"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>

                    {/* Row B: Generous Tender Amount + Exact Quick Fill */}
                    <div className="space-y-1">
                      <Label htmlFor={`tender-amount-${tender.key}`} className="leading-snug">
                        {t.pos.tenderAmount} #{idx + 1}
                      </Label>
                      <div className="flex items-center gap-2">
                        <Input
                          id={`tender-amount-${tender.key}`}
                          inputMode="decimal"
                          value={tender.amount}
                          onChange={(event) =>
                            setTenders((prev) =>
                              prev.map((row) =>
                                row.key === tender.key
                                  ? { ...row, amount: event.target.value }
                                  : row,
                              ),
                            )
                          }
                          placeholder={preview?.grandTotal ?? "0"}
                          className="min-w-[120px] flex-1 font-mono tabular-nums"
                        />
                        {preview ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`pos-exact-tender-${idx}`}
                            onClick={() => handleFillExactTender(tender.key)}
                            className="shrink-0 px-3 text-xs whitespace-nowrap"
                          >
                            {t.actions.exactAmount}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {/* Row C: Reference # */}
                    <div className="space-y-1">
                      <Label htmlFor={`tender-ref-${tender.key}`} className="leading-snug">
                        {t.pos.tenderReference} #{idx + 1}
                      </Label>
                      <Input
                        id={`tender-ref-${tender.key}`}
                        value={tender.referenceNo}
                        onChange={(event) =>
                          setTenders((prev) =>
                            prev.map((row) =>
                              row.key === tender.key
                                ? { ...row, referenceNo: event.target.value }
                                : row,
                            ),
                          )
                        }
                        placeholder="KBZPay / Slip / Ref #"
                        className="w-full min-w-0"
                      />
                    </div>
                  </div>
                ))}

                {/* Zone 4: Live Paid Total, Change Due, or Balance Due */}
                <div
                  data-testid="pos-tender-settlement-summary"
                  className={`space-y-1.5 rounded-xl border px-3.5 py-3 text-xs ${
                    settlementSummary.changeDue || settlementSummary.isSettledExact
                      ? "border-emerald-300 bg-emerald-50/80 dark:border-emerald-800 dark:bg-emerald-950/40"
                      : settlementSummary.balanceDue
                        ? "border-amber-300 bg-amber-50/80 dark:border-amber-800 dark:bg-amber-950/40"
                        : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/70"
                  }`}
                >
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-200">
                    <span className="font-medium">{t.pos.paidTotal}</span>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatMoneyDisplay(settlementSummary.paidTotal, currencyScale, currency)}
                    </span>
                  </div>
                  {settlementSummary.changeDue ? (
                    <div className="flex items-center justify-between border-t border-emerald-200/80 pt-1.5 text-sm font-bold text-emerald-800 dark:border-emerald-800/80 dark:text-emerald-200">
                      <span>{t.pos.changeDue}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoneyDisplay(settlementSummary.changeDue, currencyScale, currency)}
                      </span>
                    </div>
                  ) : null}
                  {settlementSummary.balanceDue ? (
                    <div className="flex items-center justify-between border-t border-amber-200/80 pt-1.5 text-sm font-semibold text-amber-900 dark:border-amber-800/80 dark:text-amber-200">
                      <span>{t.pos.balanceDue}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoneyDisplay(settlementSummary.balanceDue, currencyScale, currency)}
                      </span>
                    </div>
                  ) : null}
                  {settlementSummary.isSettledExact ? (
                    <p className="flex items-center gap-1.5 border-t border-emerald-200/80 pt-1.5 font-semibold text-emerald-800 dark:border-emerald-800/80 dark:text-emerald-200">
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.pos.settledExact}</span>
                    </p>
                  ) : null}
                </div>
              </div>

              <Button
                type="submit"
                className="h-11 w-full text-sm font-semibold"
                disabled={checkoutMutation.isPending}
              >
                {checkoutMutation.isPending ? t.pos.processing : t.pos.completeCheckout}
              </Button>
            </CardContent>
          </Card>
        </form>
      </div>

      {/* Parked Carts Drawer */}
      <SlideOverDrawer
        open={parkedDrawerOpen}
        onClose={() => setParkedDrawerOpen(false)}
        title={`${t.pos.parkedCarts} (${parkedSales.length})`}
        description="Resume an active draft sale onto the counter register or void stale carts."
        size="lg"
        testId="pos-parked-carts-drawer"
      >
        {parkedSales.length === 0 ? (
          <EmptyState
            title={t.emptyStates.noRecords}
            description="Park a counter cart to hold items while assisting another customer."
          />
        ) : (
          <>
            <h3 id="parked-sales-heading" className="sr-only">
              {t.pos.parkedCarts}
            </h3>
            <ResponsiveTableWrapper headingId="parked-sales-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Sale #</th>
                    <th scope="col">{t.table.customer}</th>
                    <th scope="col">Lines</th>
                    <th scope="col">{t.table.total}</th>
                    <th scope="col">{t.table.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {parkedSales.map((sale) => (
                    <tr key={sale.id}>
                      <td data-label="Sale #" className="font-mono text-xs font-semibold">
                        {sale.saleNumber}
                      </td>
                      <td data-label={t.table.customer}>{sale.customerName}</td>
                      <td data-label="Lines" className="tabular-nums">
                        {sale.items.length}
                      </td>
                      <td
                        data-label={t.table.total}
                        className="font-mono font-semibold tabular-nums"
                      >
                        {formatMoneyDisplay(
                          sumMoney(
                            sale.items.map((item) => item.lineTotal),
                            currencyScale,
                          ),
                          currencyScale,
                          currency,
                        )}
                      </td>
                      <td data-label={t.table.actions}>
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleLoadParkedSale(sale)}
                          >
                            {t.pos.resumeParked}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={voidParkedSaleMutation.isPending}
                            onClick={() => voidParkedSaleMutation.mutate(sale.id)}
                          >
                            {t.actions.voidAction}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </>
        )}
      </SlideOverDrawer>

      {/* Manager Override Modal */}
      <ModalDialog
        open={overrideModalOpen}
        onClose={() => setOverrideModalOpen(false)}
        title="Manager Discount Override"
        description="Provide a business reason and manager/owner authorization to permit this discount."
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            overrideMutation.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="override-reason">Override reason</Label>
            <Input
              id="override-reason"
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
              placeholder="VIP contractor volume pricing"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="approver-email">Manager email</Label>
            <Input
              id="approver-email"
              type="email"
              value={approverEmail}
              onChange={(event) => setApproverEmail(event.target.value)}
              placeholder="owner@duwun-star.local (leave blank for self-override if permitted)"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="approver-password">Manager password</Label>
            <Input
              id="approver-password"
              type="password"
              value={approverPassword}
              onChange={(event) => setApproverPassword(event.target.value)}
              placeholder="Manager password"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setOverrideModalOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={overrideMutation.isPending}>
              {overrideMutation.isPending ? "Authorizing..." : "Authorize Override"}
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
