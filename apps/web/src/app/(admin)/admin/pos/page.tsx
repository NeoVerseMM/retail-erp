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
  ChevronDown,
  CreditCard,
  Minus,
  PauseCircle,
  Plus,
  ShoppingCart,
  Smartphone,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge } from "@/components/erp-ui";
import { ReceiptPrintDialog } from "@/components/receipt-print-dialog";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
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
  const checkoutFooterRef = useRef<HTMLDivElement | null>(null);
  const [isCheckoutFooterVisible, setIsCheckoutFooterVisible] = useState(false);

  useEffect(() => {
    const target = checkoutFooterRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setIsCheckoutFooterVisible(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [canCreateSale]);

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [activeSaleId, setActiveSaleId] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [parkedDrawerOpen, setParkedDrawerOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);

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

  const hasDiscountOrNotes = Boolean(
    discountType || discountValue.trim() || discountReason.trim() || saleNotes.trim(),
  );

  return (
    <div className="space-y-3 pb-16 lg:pb-0">
      <PageHeader
        compact
        title={t.pages.pos.title}
        subtitle={t.pos.activeCartDesc}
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
                setDiscountOpen(false);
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

      {/* Unified Top Terminal Context Strip: keeps Branch + Customer accessible without eating Checkout Dock height */}
      <section
        aria-label={t.pos.inspectorTitle}
        className="erp-surface-card flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] px-3.5 py-2"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <div className="flex min-w-[180px] flex-1 items-center gap-2 sm:max-w-xs">
            <Label htmlFor="pos-branch" className="shrink-0 text-xs text-[var(--text-secondary)]">
              {t.pos.branchSelector}
            </Label>
            <Select
              id="pos-branch"
              value={effectiveBranchId}
              disabled={Boolean(activeSaleId)}
              onChange={(event) => setBranchId(event.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                </option>
              ))}
            </Select>
          </div>

          <div className="flex min-w-[200px] flex-1 items-center gap-2 sm:max-w-sm">
            <Label htmlFor="pos-customer" className="shrink-0 text-xs text-[var(--text-secondary)]">
              {t.pos.customerSelector}
            </Label>
            <Select
              id="pos-customer"
              value={effectiveCustomerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              {customers.map((c) => {
                const displayName = formatBilingualName(c.name, c.nameSecondary).primary;
                const walkInSuffix = c.isWalkIn && !c.name.includes("Walk-In") ? " (Walk-In)" : "";
                return (
                  <option key={c.id} value={c.id}>
                    {c.code} — {displayName}
                    {walkInSuffix}
                  </option>
                );
              })}
            </Select>
          </div>
        </div>

        {selectedCustomer && !selectedCustomer.isWalkIn ? (
          <p className="erp-surface-subtle inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {posLoyaltyQuery.data?.programActive
              ? `Loyalty: ${posLoyaltyQuery.data.currentBalance} pts (max ${posLoyaltyQuery.data.maxRedeemPercent}%)`
              : "Partial / credit settlement allowed"}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-start">
        {/* Left Pane: Full-Height Quick-Pick Counter Catalog */}
        <div className="lg:col-span-7">
          {canReadProducts ? (
            <Card variant="worklist" className="erp-cq-host flex flex-col">
              <div className="space-y-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <ShoppingCart
                      className="size-4 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>{t.pos.quickPickGrid}</span>
                  </h2>
                  <span className="erp-surface-subtle rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                    {filteredCatalog.length}
                  </span>
                </div>

                <search aria-label={t.pos.searchProductsPlaceholder} className="block">
                  <label htmlFor="pos-catalog-search" className="sr-only">
                    {t.pos.searchProductsPlaceholder}
                  </label>
                  <SearchInput
                    id="pos-catalog-search"
                    value={catalogSearch}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    onClear={() => setCatalogSearch("")}
                    placeholder={t.pos.searchProductsPlaceholder}
                  />
                </search>

                {categories.length > 0 ? (
                  <div
                    role="group"
                    aria-label={t.table.category}
                    className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={selectedCategoryId === "ALL"}
                      onClick={() => setSelectedCategoryId("ALL")}
                      className={`shrink-0 rounded-[var(--radius-pill)] border px-3 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        selectedCategoryId === "ALL"
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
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
                        className={`shrink-0 rounded-[var(--radius-pill)] border px-3 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                          selectedCategoryId === cat.id
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="max-h-[420px] overflow-y-auto p-3 lg:max-h-[calc(100dvh-16rem)]">
                {filteredCatalog.length === 0 ? (
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                  />
                ) : (
                  <div className="erp-pos-grid">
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
                          className={`group flex flex-col justify-between rounded-[var(--radius-card)] border p-2.5 text-start transition-[border-color,background-color] duration-120 ease-out motion-reduce:transition-none ${
                            isInCart
                              ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)]"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-start justify-between gap-1">
                              <span className="erp-surface-subtle inline-block rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                                {prod.sku}
                              </span>
                              {isInCart ? (
                                <span
                                  data-testid={`pos-incart-pill-${prod.id}`}
                                  className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-interactive)] tabular-nums"
                                >
                                  {t.pos.inCartBadge} ({inCartQtyDisplay})
                                </span>
                              ) : null}
                            </div>
                            <p className="line-clamp-2 text-xs leading-snug font-semibold text-[var(--text-primary)]">
                              {label.primary}
                            </p>
                            {label.secondary ? (
                              <p className="font-myanmar line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                                {label.secondary}
                              </p>
                            ) : null}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border-subtle)] pt-1.5">
                            <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                              {formatMoneyDisplay(
                                prod.defaultSellingPrice,
                                currencyScale,
                                currency,
                              )}
                            </span>
                            {availableDisplay !== null ? (
                              <span
                                className={`text-[10px] font-medium tabular-nums ${
                                  isOutOfStock
                                    ? "text-[var(--status-danger-fg)]"
                                    : isLowStock
                                      ? "text-[var(--status-warning-fg)]"
                                      : "text-[var(--text-secondary)]"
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
              </div>
            </Card>
          ) : null}
        </div>

        {/* Right Pane: Unified Register Ticket & Pinned Settlement Dock */}
        <form
          onSubmit={handleCheckoutSubmit}
          id="pos-checkout-dock"
          className="lg:sticky lg:top-14 lg:col-span-5"
        >
          <Card variant="worklist" className="flex flex-col lg:max-h-[calc(100dvh-4.5rem)]">
            {/* Register Header */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t.pos.activeCart}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-xs"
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
              </div>
            </div>

            {/* Scrollable Ticket Body: Compact Cart Lines + Progressive Discount/Notes Disclosure */}
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
              {cartLines.map((row, index) => {
                const prodId = row.productId || products[0]?.id || "";
                const prod = productMap.get(prodId);
                const baseUnitOption = prod ? unitMap.get(prod.baseUnitId) : undefined;
                const effectiveUnitId = row.unitId || prod?.baseUnitId || "";
                const matchedPreviewLine = preview?.lines.find(
                  (line) => line.productId === prodId && line.unitId === effectiveUnitId,
                );

                return (
                  <div
                    key={row.key}
                    className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-2"
                  >
                    {/* Line Row 1: Compact SKU/Product Dropdown + Server Line Total + Remove */}
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor={`pos-prod-${row.key}`} className="sr-only">
                        {t.pos.cartItemLabel} #{index + 1}
                      </Label>
                      <div className="min-w-0 flex-1">
                        <Select
                          id={`pos-prod-${row.key}`}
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
                        </Select>
                      </div>
                      {matchedPreviewLine ? (
                        <span className="shrink-0 font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                          {formatMoneyDisplay(
                            matchedPreviewLine.lineTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      ) : null}
                      {cartLines.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove line ${index + 1}`}
                          onClick={() =>
                            setCartLines((prev) => prev.filter((item) => item.key !== row.key))
                          }
                          className="size-7 shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>

                    {/* Line Row 2: Tight Unit + Stepper Qty + Unit Price */}
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                      <div className="min-w-0 space-y-0.5 sm:col-span-4">
                        <Label htmlFor={`pos-unit-${row.key}`} className="text-[11px]">
                          {t.pos.unitLabel} #{index + 1}
                        </Label>
                        <Select
                          id={`pos-unit-${row.key}`}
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
                        </Select>
                      </div>

                      <div className="min-w-0 space-y-0.5 sm:col-span-4">
                        <Label htmlFor={`pos-qty-${row.key}`} className="text-[11px]">
                          {t.pos.qty} #{index + 1}
                        </Label>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-7 shrink-0"
                            aria-label={`Decrease quantity line ${index + 1}`}
                            onClick={() =>
                              updateCartLine(row.key, { quantity: stepQuantity(row.quantity, -1) })
                            }
                          >
                            <Minus className="size-3" aria-hidden="true" />
                          </Button>
                          <Input
                            id={`pos-qty-${row.key}`}
                            inputMode="decimal"
                            value={row.quantity}
                            onChange={(event) =>
                              updateCartLine(row.key, { quantity: event.target.value })
                            }
                            className="h-8 min-w-[2.5rem] flex-1 px-1.5 text-center font-mono text-xs tabular-nums"
                            required
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-7 shrink-0"
                            aria-label={`Increase quantity line ${index + 1}`}
                            onClick={() =>
                              updateCartLine(row.key, { quantity: stepQuantity(row.quantity, 1) })
                            }
                          >
                            <Plus className="size-3" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5 sm:col-span-4">
                        <Label htmlFor={`pos-price-${row.key}`} className="text-[11px]">
                          {t.pos.unitPrice}
                        </Label>
                        <Input
                          id={`pos-price-${row.key}`}
                          inputMode="decimal"
                          value={row.actualUnitPrice}
                          onChange={(event) =>
                            updateCartLine(row.key, { actualUnitPrice: event.target.value })
                          }
                          placeholder={prod?.defaultSellingPrice ?? "Auto"}
                          className="h-8 w-full min-w-0 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Progressive Disclosure for Invoice Discount & Sale Notes (content-first-noise-reduction) */}
              <details
                className="erp-disclosure"
                open={discountOpen || hasDiscountOrNotes}
                onToggle={(event) => setDiscountOpen(event.currentTarget.open)}
              >
                <summary>
                  <span>
                    {t.pos.invoiceDiscount} &amp; {t.pos.saleNotesLabel}
                  </span>
                  <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                </summary>
                <div className="space-y-2 p-2.5">
                  <div className="grid gap-2 sm:grid-cols-3 sm:items-end">
                    <div className="space-y-1">
                      <Label htmlFor="pos-disc-type" className="text-[11px]">
                        {t.pos.invoiceDiscountTypeLabel}
                      </Label>
                      <Select
                        id="pos-disc-type"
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
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="pos-disc-val" className="text-[11px]">
                        {t.pos.discountValueLabel}
                      </Label>
                      <Input
                        id="pos-disc-val"
                        value={discountValue}
                        onChange={(event) => setDiscountValue(event.target.value)}
                        disabled={!discountType}
                        placeholder={discountType === "PERCENTAGE" ? "10" : "2500"}
                        className="h-8 font-mono text-xs tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="pos-disc-reason" className="text-[11px]">
                        {t.pos.discountReasonLabel}
                      </Label>
                      <Input
                        id="pos-disc-reason"
                        value={discountReason}
                        onChange={(event) => setDiscountReason(event.target.value)}
                        disabled={!discountType}
                        placeholder="VIP / Volume"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="pos-notes" className="text-[11px]">
                      {t.pos.saleNotesLabel}
                    </Label>
                    <Input
                      id="pos-notes"
                      value={saleNotes}
                      onChange={(event) => setSaleNotes(event.target.value)}
                      placeholder="..."
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </details>
            </div>

            {/* Pinned Bottom Settlement & Checkout Dock (Always reachable on Desktop) */}
            <div
              ref={checkoutFooterRef}
              className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5"
            >
              {/* Totals Strip + Quick Calculate / Hold Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={calculateMutation.isPending}
                    onClick={() => calculateMutation.mutate()}
                    className="h-7 gap-1 px-2.5 text-xs"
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
                    className="h-7 gap-1 px-2.5 text-xs"
                  >
                    <PauseCircle className="size-3.5" aria-hidden="true" />
                    <span>{activeSaleId ? t.pos.updateParkedCart : t.pos.parkCurrentCart}</span>
                  </Button>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {t.pos.grandTotal}
                  </span>
                  <span className="font-mono text-lg font-bold whitespace-nowrap text-[var(--accent-interactive)] tabular-nums">
                    {preview
                      ? formatMoneyDisplay(preview.grandTotal, currencyScale, currency)
                      : formatMoneyDisplay("0", currencyScale, currency)}
                  </span>
                </div>
              </div>

              {normalizedDiscount ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[11px] text-[var(--accent-interactive)]">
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
                    <span className="opacity-80">{normalizedDiscount.reason}</span>
                  ) : null}
                </div>
              ) : null}

              {preview ? (
                <div className="space-y-1.5">
                  <details className="text-[11px] text-[var(--text-secondary)]">
                    <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                      {t.pos.effectiveDiscount}: {preview.effectiveDiscountPercent}% (
                      {t.pos.roleCapLabel}: {preview.callerMaxDiscountPercent}%) ·{" "}
                      {t.pos.catalogSubtotal}:{" "}
                      {formatMoneyDisplay(preview.catalogSubtotal, currencyScale, currency)}
                    </summary>
                    <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-[var(--border-subtle)] pt-1">
                      <div className="flex justify-between">
                        <span>{t.pos.linePriceAdjustments}</span>
                        <span className="font-mono tabular-nums">
                          -
                          {formatMoneyDisplay(
                            preview.linePriceReductionTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t.pos.invoiceDiscount}</span>
                        <span className="font-mono tabular-nums">
                          -{formatMoneyDisplay(preview.discountTotal, currencyScale, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t.pos.tax}</span>
                        <span className="font-mono tabular-nums">
                          {formatMoneyDisplay(preview.taxTotal, currencyScale, currency)}
                        </span>
                      </div>
                    </div>
                  </details>

                  {preview.lines.some((l) => !l.hasSufficientStock) ? (
                    <Alert variant="destructive" className="py-1.5">
                      <AlertTitle className="text-xs">{t.pos.insufficientStockTitle}</AlertTitle>
                      <AlertDescription className="text-[11px]">
                        {t.pos.insufficientStockDesc}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {preview.requiresDiscountOverride ? (
                    <div className="rounded-[var(--radius-control)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2 text-xs text-[var(--status-warning-fg)]">
                      {overrideToken && overrideHash === preview.cartPayloadHash ? (
                        <p className="font-medium text-[var(--status-success-fg)]">
                          Override authorized by {overrideApprovedBy ?? "Manager"}.
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px]">
                            Discount exceeds role cap. Manager approval required.
                          </span>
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
              ) : null}

              {/* Quick Payment Chips + Add Tender */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div
                  role="group"
                  aria-label={t.pos.quickPayLabel}
                  data-testid="pos-payment-method-chips"
                  className="flex flex-wrap gap-1"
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
                        className={`min-h-[30px] rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-[11px] leading-snug font-semibold transition-colors ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {t.pos.quickPayChips[method]}
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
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
                  <CreditCard className="mr-1 size-3 shrink-0" aria-hidden="true" />+{" "}
                  {t.actions.addTender}
                </Button>
              </div>

              {hasWalletTender && (shopProfile?.kbzPayPhone || shopProfile?.wavePayPhone) ? (
                <div
                  data-testid="pos-wallet-receiver-box"
                  className="rounded-[var(--radius-control)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1.5 text-[11px] text-[var(--text-primary)]"
                >
                  <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-interactive)]">
                    <Smartphone className="size-3 shrink-0" aria-hidden="true" />
                    <span>{t.pos.walletReceiverTitle}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-mono font-medium">
                    {shopProfile.kbzPayPhone ? (
                      <span>
                        KBZPay: {shopProfile.kbzPayPhone}
                        {shopProfile.kbzPayName ? ` (${shopProfile.kbzPayName})` : ""}
                      </span>
                    ) : null}
                    {shopProfile.wavePayPhone ? (
                      <span>
                        WavePay: {shopProfile.wavePayPhone}
                        {shopProfile.wavePayName ? ` (${shopProfile.wavePayName})` : ""}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="max-h-36 space-y-1.5 overflow-y-auto">
                {tenders.map((tender, idx) => (
                  <div
                    key={tender.key}
                    onFocus={() => setActiveTenderKey(tender.key)}
                    className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-control)] p-2"
                  >
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                      <div className="min-w-0 space-y-0.5 sm:col-span-5">
                        <Label htmlFor={`tender-method-${tender.key}`} className="text-[11px]">
                          {t.pos.tenderMethod} #{idx + 1}
                        </Label>
                        <Select
                          id={`tender-method-${tender.key}`}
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
                        </Select>
                      </div>

                      <div className="min-w-0 space-y-0.5 sm:col-span-7">
                        <Label htmlFor={`tender-amount-${tender.key}`} className="text-[11px]">
                          {t.pos.tenderAmount} #{idx + 1}
                        </Label>
                        <div className="flex items-center gap-1">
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
                            className="h-8 min-w-[90px] flex-1 font-mono text-xs tabular-nums"
                          />
                          {preview ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`pos-exact-tender-${idx}`}
                              onClick={() => handleFillExactTender(tender.key)}
                              className="h-8 shrink-0 px-2.5 text-xs whitespace-nowrap"
                            >
                              {t.actions.exactAmount}
                            </Button>
                          ) : null}
                          {tenders.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove tender ${idx + 1}`}
                              onClick={() =>
                                setTenders((prev) => prev.filter((row) => row.key !== tender.key))
                              }
                              className="size-7 shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor={`tender-ref-${tender.key}`}
                        className="shrink-0 text-[11px] text-[var(--text-secondary)]"
                      >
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
                        className="h-7 w-full min-w-0 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div
                data-testid="pos-tender-settlement-summary"
                className={`space-y-0.5 rounded-[var(--radius-control)] border px-3 py-1.5 text-xs ${
                  settlementSummary.changeDue || settlementSummary.isSettledExact
                    ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                    : settlementSummary.balanceDue
                      ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                }`}
              >
                <div className="flex items-center justify-between text-[var(--text-secondary)]">
                  <span className="font-medium">{t.pos.paidTotal}</span>
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {formatMoneyDisplay(settlementSummary.paidTotal, currencyScale, currency)}
                  </span>
                </div>
                {settlementSummary.changeDue ? (
                  <div className="flex items-center justify-between border-t border-[var(--status-success-border)] pt-0.5 text-xs font-bold text-[var(--status-success-fg)]">
                    <span>{t.pos.changeDue}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(settlementSummary.changeDue, currencyScale, currency)}
                    </span>
                  </div>
                ) : null}
                {settlementSummary.balanceDue ? (
                  <div className="flex items-center justify-between border-t border-[var(--status-warning-border)] pt-0.5 text-xs font-semibold text-[var(--status-warning-fg)]">
                    <span>{t.pos.balanceDue}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(settlementSummary.balanceDue, currencyScale, currency)}
                    </span>
                  </div>
                ) : null}
                {settlementSummary.isSettledExact ? (
                  <p className="flex items-center gap-1.5 border-t border-[var(--status-success-border)] pt-0.5 text-[11px] font-semibold text-[var(--status-success-fg)]">
                    <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
                    <span>{t.pos.settledExact}</span>
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                className="min-h-10 w-full rounded-[var(--radius-pill)] text-sm font-semibold"
                disabled={checkoutMutation.isPending}
              >
                {checkoutMutation.isPending ? t.pos.processing : t.pos.completeCheckout}
              </Button>
            </div>
          </Card>
        </form>
      </div>

      {/* Mobile / Tablet Sticky Register Pill Bar (hidden once settlement controls enter viewport) */}
      {!isCheckoutFooterVisible ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-3 z-20 flex justify-center lg:hidden">
          <a
            href="#pos-checkout-dock"
            data-testid="pos-mobile-checkout-pill"
            className="erp-mist-floating pointer-events-auto flex w-full max-w-md items-center justify-between gap-3 rounded-[var(--radius-pill)] px-4 py-2 text-xs shadow-lg"
          >
            <span className="font-semibold text-[var(--text-primary)] tabular-nums">
              {cartLines.filter((r) => Boolean(r.productId)).length} {t.pos.activeCart}
            </span>
            <span className="flex items-center gap-2 font-mono font-bold text-[var(--accent-interactive)] tabular-nums">
              {preview
                ? formatMoneyDisplay(preview.grandTotal, currencyScale, currency)
                : formatMoneyDisplay("0", currencyScale, currency)}
              <span className="rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-2.5 py-0.5 font-sans text-[11px] font-semibold text-[var(--accent-primary-ink)]">
                {t.pos.calculateTotals}
              </span>
            </span>
          </a>
        </div>
      ) : null}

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
