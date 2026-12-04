"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMoney,
  buildMyanmarSearchVariants,
  compareDecimal,
  formatBaseQuantity,
  generateSafeUuid,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  CreditCard,
  KeyRound,
  Minus,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { EmptyState, StatusBadge } from "@/components/erp-ui";
import { BarcodeScannerModal, type BarcodeScanOutcome } from "@/components/barcode-scanner-modal";
import { InvoicePrintDialog } from "@/components/invoice-print-dialog";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { PosCartSheet } from "@/components/ui/pos-cart-sheet";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { CashMovementDialog } from "@/features/cash/cash-movement-dialog";
import { CashSessionCloseDialog } from "@/features/cash/cash-session-close-dialog";
import { CashSessionOpenDialog } from "@/features/cash/cash-session-open-dialog";
import {
  getCurrentBusinessDateInTimezone,
  resolveCounterDrawerOccupancy,
  validatePosPinInput,
} from "@/features/cash/cash-helpers";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import {
  PosBarcodePickerModal,
  type ProductLookupItem,
} from "@/features/pos/pos-barcode-picker-modal";
import { PosChangePad } from "@/features/pos/pos-change-pad";
import { PosCustomerPicker, type PosCustomerItem } from "@/features/pos/pos-customer-picker";
import {
  computeNegotiatedDiscountPercent,
  deriveCartTotalsState,
  evaluateCartStockIssues,
  evaluatePosDrawerSaleGate,
  fetchRemainingPagesInChunks,
  formatCartItemCountLabel,
  isStockZeroOrLess,
  nextCheckoutIdempotencyKey,
  resolveDefaultSaleUnit,
  resolveProductAvailableStock,
  resolveProductUnitPrice,
  stepQuantity,
} from "@/features/pos/pos-helpers";
import { useBarcodeScanner } from "@/features/pos/use-barcode-scanner";
import {
  extractCreditLimitExceededDetails,
  type CreditLimitExceededDetails,
} from "@/features/purchases/credit-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { hasMultipleBranches } from "@/lib/branch-helpers";
import {
  computeTenderSettlement,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
  isValidQuantityInput,
} from "@/lib/money";
import {
  getBoundTerminalServerSnapshot,
  readBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { BRANCH_QUERY_KEYS } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

type CalculatePreview = components["schemas"]["CalculateSalesCartResponseDto"];
type PayMethod =
  "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";

const QUICK_PAY_CHIP_KEYS = {
  CASH: "status.CASH",
  MMQR: "status.MMQR",
  KPAY: "pos.quickPayChips.KPAY",
  BANK_TRANSFER: "pos.quickPayChips.BANK_TRANSFER",
  CARD: "status.CARD",
  CREDIT_NOTE: "pos.quickPayChips.CREDIT_NOTE",
} as const;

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

const POS_TWO_PANE_QUERY = "(min-width: 768px) and (min-height: 600px)";

function subscribeTwoPaneMedia(callback: () => void): () => void {
  const mql = window.matchMedia(POS_TWO_PANE_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getTwoPaneSnapshot(): boolean {
  return window.matchMedia(POS_TWO_PANE_QUERY).matches;
}

function getTwoPaneServerSnapshot(): boolean {
  return true;
}

export default function PosPage() {
  const router = useRouter();
  const { session, hasPermission, logout } = useAuth();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canCreateSale = hasPermission("sales.create");
  const canOperateCashSession = hasPermission("cash.session.operate");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const canReadInventory = hasPermission("inventory.read");

  const posPinActive = isPosPinSession(session);
  const boundTerminal = useSyncExternalStore(
    subscribeBoundTerminal,
    readBoundTerminal,
    getBoundTerminalServerSnapshot,
  );

  const isTwoPane = useSyncExternalStore(
    subscribeTwoPaneMedia,
    getTwoPaneSnapshot,
    getTwoPaneServerSnapshot,
  );

  const lineCounterRef = useRef(1);
  const tenderCounterRef = useRef(1);
  const autoCalcSeqRef = useRef(0);
  const checkoutIdempotencyRef = useRef<{
    readonly key: string;
    readonly signature: string;
  } | null>(null);
  const cartScrollContainerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const backToCartRef = useRef<HTMLButtonElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const tenderAutoFilledRef = useRef(false);

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [pickedCustomer, setPickedCustomer] = useState<PosCustomerItem | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [extraProductsById, setExtraProductsById] = useState<Record<string, ProductLookupItem>>({});
  const [barcodePickerState, setBarcodePickerState] = useState<{
    readonly code: string;
    readonly matches: readonly ProductLookupItem[];
  } | null>(null);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<"cart" | "pay">("cart");
  const [expandedTenderRefs, setExpandedTenderRefs] = useState<Record<string, boolean>>({});
  const [discountOpen, setDiscountOpen] = useState(false);
  const effectiveCartSheetOpen = !isTwoPane && cartSheetOpen;
  const mobileCheckoutPillRef = useRef<HTMLButtonElement>(null);
  const restoreMobilePillFocusRef = useRef(false);

  useEffect(() => {
    if (!effectiveCartSheetOpen && restoreMobilePillFocusRef.current) {
      restoreMobilePillFocusRef.current = false;
      mobileCheckoutPillRef.current?.focus();
    }
  }, [effectiveCartSheetOpen]);

  const [cartLines, setCartLines] = useState<PosCartRow[]>([
    { key: "pos-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);
  const cartLinesRef = useRef<PosCartRow[]>(cartLines);
  useEffect(() => {
    cartLinesRef.current = cartLines;
  }, [cartLines]);
  const [discountType, setDiscountType] = useState<"" | "FIXED" | "PERCENTAGE">("");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [saleNotes, setSaleNotes] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([
    { key: "tender-1", paymentMethod: "CASH", amount: "", referenceNo: "" },
  ]);
  const [activeTenderKey, setActiveTenderKey] = useState<string>("tender-1");

  const [preview, setPreview] = useState<CalculatePreview | null>(null);
  const [calculatedInputKey, setCalculatedInputKey] = useState<string | null>(null);
  const [isAutoCalculating, setIsAutoCalculating] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overrideAuthMode, setOverrideAuthMode] = useState<"PIN" | "PASSWORD">(() =>
    posPinActive ? "PIN" : "PASSWORD",
  );
  const [overrideReason, setOverrideReason] = useState("");
  const [approverEmail, setApproverEmail] = useState("");
  const [approverPassword, setApproverPassword] = useState("");
  const [approverMembershipId, setApproverMembershipId] = useState("");
  const [approverPin, setApproverPin] = useState("");
  const [overrideToken, setOverrideToken] = useState<string | null>(null);
  const [overrideHash, setOverrideHash] = useState<string | null>(null);
  const [overrideApprovedBy, setOverrideApprovedBy] = useState<string | null>(null);

  const [openCashDialog, setOpenCashDialog] = useState(false);
  const [closeCashDialog, setCloseCashDialog] = useState(false);
  const [movementCashDialog, setMovementCashDialog] = useState(false);
  const [isSwitchingStaff, setIsSwitchingStaff] = useState(false);

  const [printInvoiceId, setPrintInvoiceId] = useState<string | null>(null);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [scannerTargetCartKey, setScannerTargetCartKey] = useState<string | null>(null);
  const [creditLimitModal, setCreditLimitModal] = useState<
    | (CreditLimitExceededDetails & {
        readonly customerId: string;
        readonly customerName: string;
      })
    | null
  >(null);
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
    staleTime: 120_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const firstPage = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (firstPage.error || !firstPage.data) {
        throw new Error(extractApiErrorMessage(firstPage.error, "Failed to load products."));
      }
      if (firstPage.data.meta.totalPages <= 1) {
        return firstPage.data.data;
      }
      const remaining = await fetchRemainingPagesInChunks({
        totalPages: firstPage.data.meta.totalPages,
        maxPages: 25,
        chunkSize: 4,
        fetchPage: async (page) => {
          const res = await apiClient.GET("/api/v1/products", {
            params: {
              query: { page, limit: 100, sortOrder: "asc", includeArchived: false },
            },
          });
          if (res.error || !res.data) {
            throw new Error(extractApiErrorMessage(res.error, "Failed to load products."));
          }
          return res.data.data;
        },
      });
      return [...firstPage.data.data, ...remaining.items];
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canCreateSale && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
      }
      return data;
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
  const defaultBranchId =
    session?.branchId ?? branches.find((b) => b.isDefault)?.id ?? branches[0]?.id ?? "";
  const effectiveBranchId = branchId || defaultBranchId;

  const currentCashSessionQuery = useQuery({
    queryKey: ["cashier-session-current", effectiveBranchId, session?.cashDrawerId ?? null],
    enabled: canCreateSale && Boolean(effectiveBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/current", {
        params: {
          query: {
            branchId: effectiveBranchId,
            ...(session?.cashDrawerId ? { cashDrawerId: session.cashDrawerId } : {}),
          },
        },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const discountApproversQuery = useQuery({
    queryKey: ["approval-approvers", effectiveBranchId, "DISCOUNT_OVERRIDE"],
    enabled: overrideModalOpen && Boolean(effectiveBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/approvals/approvers", {
        params: { query: { branchId: effectiveBranchId, action: "DISCOUNT_OVERRIDE" } },
      });
      if (error || !data) {
        return [];
      }
      return data;
    },
  });
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const units = useMemo(() => unitsQuery.data ?? [], [unitsQuery.data]);

  const productMap = useMemo(() => {
    const map = new Map<string, (typeof products)[number] | ProductLookupItem>(
      products.map((p) => [p.id, p]),
    );
    for (const [id, extra] of Object.entries(extraProductsById)) {
      if (!map.has(id)) {
        map.set(id, extra);
      }
    }
    return map;
  }, [extraProductsById, products]);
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
      const barcode = prod.barcode?.toLowerCase() ?? "";
      const name = prod.name.toLowerCase();
      const nameSecondary = prod.nameSecondary?.toLowerCase() ?? "";
      const categoryName = prod.categoryName?.toLowerCase() ?? "";
      return variants.some(
        (variant) =>
          sku.includes(variant) ||
          barcode.includes(variant) ||
          name.includes(variant) ||
          nameSecondary.includes(variant) ||
          categoryName.includes(variant),
      );
    });
  }, [catalogSearch, products, selectedCategoryId]);

  const showBranchSelector = hasMultipleBranches(branches);

  const walkInCustomer = customers.find((c) => c.isWalkIn) ?? null;
  const effectiveCustomerId = customerId || walkInCustomer?.id || customers[0]?.id || "";
  const selectedCustomer =
    (pickedCustomer && pickedCustomer.id === effectiveCustomerId
      ? pickedCustomer
      : customers.find((c) => c.id === effectiveCustomerId)) ?? null;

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
    staleTime: 120_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const firstPage = await apiClient.GET("/api/v1/inventory", {
        params: {
          query: {
            page: 1,
            limit: 100,
            branchId: effectiveBranchId,
            sortOrder: "asc",
          },
        },
      });
      if (firstPage.error || !firstPage.data) {
        throw new Error(extractApiErrorMessage(firstPage.error, "Failed to load branch stock."));
      }
      if (firstPage.data.meta.totalPages <= 1) {
        return {
          items: firstPage.data.data,
          isTruncated: false,
        };
      }
      const remaining = await fetchRemainingPagesInChunks({
        totalPages: firstPage.data.meta.totalPages,
        maxPages: 25,
        chunkSize: 4,
        fetchPage: async (page) => {
          const res = await apiClient.GET("/api/v1/inventory", {
            params: {
              query: {
                page,
                limit: 100,
                branchId: effectiveBranchId,
                sortOrder: "asc",
              },
            },
          });
          if (res.error || !res.data) {
            throw new Error(extractApiErrorMessage(res.error, "Failed to load branch stock."));
          }
          return res.data.data;
        },
      });
      return {
        items: [...firstPage.data.data, ...remaining.items],
        isTruncated: remaining.isTruncated,
      };
    },
  });

  const branchStockMap = useMemo(
    () => new Map((branchStockQuery.data?.items ?? []).map((item) => [item.productId, item])),
    [branchStockQuery.data?.items],
  );

  const isTruncated = branchStockQuery.data?.isTruncated ?? false;
  const stockReady =
    canReadInventory && branchStockQuery.isSuccess && !branchStockQuery.isError && !isTruncated;

  const lookupQuantityByProductId = useMemo(() => {
    const map = new Map<string, string>();
    for (const [id, extra] of Object.entries(extraProductsById)) {
      if (typeof extra.branchQuantityOnHand === "string") {
        map.set(id, extra.branchQuantityOnHand);
      }
    }
    return map;
  }, [extraProductsById]);

  const tenantTimezone =
    shopProfileQuery.data?.timezone ?? session?.tenant?.timezone ?? "Asia/Yangon";
  const todayBusinessDate = getCurrentBusinessDateInTimezone(tenantTimezone);

  const occupancy = useMemo(
    () =>
      resolveCounterDrawerOccupancy(currentCashSessionQuery.data, session?.cashDrawerId ?? null),
    [currentCashSessionQuery.data, session?.cashDrawerId],
  );

  const drawerSaleGate = useMemo(
    () =>
      evaluatePosDrawerSaleGate({
        occupancy,
        todayBusinessDate,
        isLoading: currentCashSessionQuery.isLoading,
      }),
    [currentCashSessionQuery.isLoading, occupancy, todayBusinessDate],
  );

  const canInspectAllSessions =
    hasPermission("cash.session.review") || hasPermission("cash.session.view_all");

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
          const pid = line.productId.trim();
          const prod = pid ? productMap.get(pid) : undefined;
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
    [cartLines, productMap],
  );

  const hasExplicitCartSelection = normalizedLines.length > 0;

  const cartStockEvaluation = useMemo(
    () =>
      evaluateCartStockIssues({
        lines: cartLines,
        productMap,
        branchStockMap,
        lookupQuantityByProductId,
        stockReady,
        previewLines: normalizedLines.length > 0 ? preview?.lines : undefined,
      }),
    [
      branchStockMap,
      cartLines,
      lookupQuantityByProductId,
      normalizedLines.length,
      preview?.lines,
      productMap,
      stockReady,
    ],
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

  const calculationInputKey = useMemo(
    () =>
      JSON.stringify({
        branchId: effectiveBranchId,
        customerId: effectiveCustomerId,
        invoiceDiscount: normalizedDiscount,
        items: normalizedLines,
      }),
    [effectiveBranchId, effectiveCustomerId, normalizedDiscount, normalizedLines],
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
    const sentKey = calculationInputKey;
    const timerId = window.setTimeout(() => {
      setIsAutoCalculating(true);
      const calcRequest = apiClient.POST("/api/v1/sales/calculate", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
        },
      });
      void calcRequest
        .then(({ data }) => {
          if (seq !== autoCalcSeqRef.current || !data) {
            return;
          }
          setPreview(data);
          setCalculatedInputKey(sentKey);
          setOverrideToken((prev) =>
            overrideHash && data.cartPayloadHash !== overrideHash ? null : prev,
          );
          setTenders((prev) => {
            if (prev.length === 1 && tenderAutoFilledRef.current) {
              return [{ ...prev[0]!, amount: data.grandTotal }];
            }
            return prev;
          });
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
    calculationInputKey,
    canCreateSale,
    effectiveBranchId,
    effectiveCustomerId,
    hasExplicitCartSelection,
    normalizedDiscount,
    normalizedLines,
    overrideHash,
  ]);

  useEffect(() => {
    const scroller = cartScrollContainerRef.current;
    if (!scroller) {
      return;
    }
    scroller.scrollTop = 0;
    const rafId = window.requestAnimationFrame(() => {
      if (cartScrollContainerRef.current) {
        cartScrollContainerRef.current.scrollTop = 0;
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [effectiveCartSheetOpen, isTwoPane]);

  useLayoutEffect(() => {
    if (!isTwoPane) {
      return;
    }
    const el = workspaceRef.current;
    if (!el) {
      return;
    }
    const measure = () => {
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      el.style.setProperty("--pos-workspace-top", `${top}px`);
      const mainEl = el.closest("main");
      const padBottom = mainEl ? parseFloat(getComputedStyle(mainEl).paddingBottom) : NaN;
      el.style.setProperty(
        "--pos-workspace-gap",
        `${Number.isFinite(padBottom) ? padBottom : 12}px`,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    const observer = el.parentElement ? new ResizeObserver(measure) : null;
    if (observer && el.parentElement) {
      observer.observe(el.parentElement);
    }
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [isTwoPane]);

  const overrideMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Complete cart lines before requesting override.");
      }
      const chosenApproverId =
        approverMembershipId || discountApproversQuery.data?.[0]?.membershipId || "";
      if (overrideAuthMode === "PIN") {
        if (!chosenApproverId) {
          throw new Error("Select a manager with a Counter POS PIN.");
        }
        if (!validatePosPinInput(approverPin)) {
          throw new Error("Enter a 4 to 8 digit Manager POS PIN.");
        }
      }
      const { data, error } = await apiClient.POST("/api/v1/sales/discount-overrides", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          invoiceDiscount: normalizedDiscount,
          items: normalizedLines,
          reason: overrideReason.trim(),
          ...(overrideAuthMode === "PIN"
            ? {
                approverMembershipId: chosenApproverId,
                approverPin,
              }
            : {
                ...(approverEmail.trim() ? { approverEmail: approverEmail.trim() } : {}),
                ...(approverPassword ? { approverPassword } : {}),
              }),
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
      setOverrideError(null);
      setApproverPassword("");
      setApproverPin("");
      setFeedbackError(null);
      const message = t("pos.overrideAuthorizedToast", {
        name: data.approvedByName,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setApproverPin("");
      const message = err instanceof Error ? err.message : "Override failed.";
      setOverrideError(message);
      setFeedbackError(message);
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: async (creditLimitApprovalToken?: string) => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and cart items are required for checkout.");
      }
      for (const line of normalizedLines) {
        if (!isValidQuantityInput(line.quantity)) {
          throw new Error("Cart line quantities may contain at most 4 decimal places.");
        }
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

      const checkoutSignature = JSON.stringify({
        branchId: effectiveBranchId,
        customerId: effectiveCustomerId,
        invoiceDiscount: normalizedDiscount,
        notes: saleNotes.trim() || null,
        discountOverrideToken: overrideToken,
        creditLimitApprovalToken: creditLimitApprovalToken ?? null,
        items: normalizedLines,
        payments: activeTenders,
      });
      const idempotency = nextCheckoutIdempotencyKey(
        checkoutIdempotencyRef.current?.signature ?? null,
        checkoutSignature,
        checkoutIdempotencyRef.current?.key ?? null,
        generateSafeUuid,
      );
      checkoutIdempotencyRef.current = idempotency;

      const { data, error } = await apiClient.POST("/api/v1/sales/checkout", {
        params: { header: { "Idempotency-Key": idempotency.key } },
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          channel: "POS",
          invoiceDiscount: normalizedDiscount,
          notes: saleNotes.trim() || null,
          ...(overrideToken ? { discountOverrideToken: overrideToken } : {}),
          ...(creditLimitApprovalToken ? { creditLimitApprovalToken } : {}),
          items: normalizedLines,
          ...(activeTenders.length > 0 ? { payments: activeTenders } : {}),
        },
      });
      if (error || !data) {
        const creditDetails = extractCreditLimitExceededDetails(error);
        const err = new Error(extractApiErrorMessage(error, "POS checkout failed.")) as Error & {
          creditLimitExceeded?: CreditLimitExceededDetails;
        };
        if (creditDetails && !creditLimitApprovalToken) {
          err.creditLimitExceeded = creditDetails;
        }
        throw err;
      }
      return data;
    },
    onSuccess: (res) => {
      setCreditLimitModal(null);
      setCartSheetOpen(false);
      resetCartState();
      const message = t("pos.completedSaleSuccess", {
        saleNumber: res.sale.saleNumber,
        invoiceNumber: res.invoice.invoiceNumber ?? res.invoice.id,
        total: formatMoneyDisplay(res.invoice.grandTotal, currencyScale, currency),
      });
      setFeedbackError(null);
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });

      setPrintInvoiceId(res.invoice.id);

      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customers-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["pos-branch-stock"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
      void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      const candidate = err as Error & { creditLimitExceeded?: CreditLimitExceededDetails };
      if (candidate.creditLimitExceeded && effectiveCustomerId) {
        const custName =
          selectedCustomer?.name ??
          (customersQuery.data ?? []).find((c) => c.id === effectiveCustomerId)?.name ??
          t("table.customer");
        setCreditLimitModal({
          customerId: effectiveCustomerId,
          customerName: custName,
          ...candidate.creditLimitExceeded,
        });
      }
      setFeedbackError(err instanceof Error ? err.message : "POS checkout failed.");
    },
  });

  function resetCartState(): void {
    checkoutIdempotencyRef.current = null;
    tenderAutoFilledRef.current = false;
    setOverrideToken(null);
    setOverrideHash(null);
    setOverrideApprovedBy(null);
    setPreview(null);
    setCalculatedInputKey(null);
    setDiscountType("");
    setDiscountValue("");
    setDiscountReason("");
    setSaleNotes("");
    setExpandedTenderRefs({});
    setMobileSheetTab("cart");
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
    if (cartScrollContainerRef.current) {
      cartScrollContainerRef.current.scrollTop = 0;
    }
  }

  const shopProfile = shopProfileQuery.data;
  const quantityScale =
    shopProfile &&
    shopProfile.tenantId === session?.tenant?.id &&
    typeof shopProfile.quantityScale === "number"
      ? shopProfile.quantityScale
      : DEFAULT_QUANTITY_DISPLAY_SCALE;

  function getAvailableStockForProduct(
    prod: (typeof products)[number] | ProductLookupItem,
  ): string | null {
    const stockRow = branchStockMap.get(prod.id);
    const lookupQty =
      "branchQuantityOnHand" in prod && typeof prod.branchQuantityOnHand === "string"
        ? prod.branchQuantityOnHand
        : (extraProductsById[prod.id]?.branchQuantityOnHand ?? null);
    return resolveProductAvailableStock({
      branchStock: stockRow,
      lookupQuantityOnHand: lookupQty,
      stockReady,
    });
  }

  function notifyOutOfStock(prod: (typeof products)[number] | ProductLookupItem): void {
    const bilingual = formatBilingualName(prod.name, prod.nameSecondary);
    const stockUnitCode = branchStockMap.get(prod.id)?.baseUnitCode ?? prod.baseUnitCode;
    pushToast({
      title: t("pos.outOfStockBlockedToast", {
        sku: prod.sku,
        name: bilingual.primary,
        unit: stockUnitCode,
      }),
      variant: "warning",
    });
  }

  function getDrawerGateCopy(): {
    readonly title: string;
    readonly description: string;
    readonly actionLabel: string | null;
    readonly onAction: (() => void) | null;
  } {
    const activeCashSession = occupancy.ownSession;
    const pendingHandover = occupancy.pendingHandover;
    const primaryOther = occupancy.primaryOtherSession;

    switch (drawerSaleGate.reason) {
      case "STALE_SESSION_DATE":
        return {
          title: t("pos.drawerStaleDateAlertTitle", {
            sessionDate: drawerSaleGate.sessionBusinessDate ?? "",
          }),
          description: t("pos.drawerStaleDateAlertDesc", {
            sessionNumber: drawerSaleGate.sessionNumber ?? activeCashSession?.sessionNumber ?? "",
            todayDate: drawerSaleGate.todayBusinessDate,
          }),
          actionLabel: canOperateCashSession ? t("pos.closePreviousShiftButton") : null,
          onAction: canOperateCashSession ? () => setCloseCashDialog(true) : null,
        };
      case "OCCUPIED_BY_OTHER":
        return {
          title: t("pos.drawerOccupiedAlertTitle"),
          description: t("pos.drawerOccupiedAlertDesc", {
            cashierName:
              drawerSaleGate.occupiedByName ?? primaryOther?.cashierName ?? t("table.cashier"),
            sessionNumber:
              drawerSaleGate.occupiedSessionNumber ?? primaryOther?.sessionNumber ?? "",
          }),
          actionLabel: canInspectAllSessions
            ? t("cash.manageOpenSessionsButton")
            : canOperateCashSession
              ? t("cash.viewCashDrawerButton")
              : null,
          onAction: canInspectAllSessions
            ? () => router.push("/admin/cash?tab=sessions")
            : canOperateCashSession
              ? () => router.push("/admin/cash")
              : null,
        };
      case "NO_DRAWER_CONFIGURED":
        return {
          title: t("pos.drawerNoneConfiguredAlertTitle"),
          description: t("pos.drawerNoneConfiguredAlertDesc"),
          actionLabel: canOperateCashSession ? t("pos.setupCashDrawerButton") : null,
          onAction: canOperateCashSession ? () => router.push("/admin/cash?tab=setup") : null,
        };
      case "PENDING_HANDOVER":
        return {
          title: t("pos.drawerPendingHandoverAlertTitle"),
          description: t("pos.drawerPendingHandoverAlertDesc", {
            cashierName: pendingHandover?.cashierName ?? t("table.cashier"),
            sessionNumber: pendingHandover?.sessionNumber ?? "",
            todayDate: drawerSaleGate.todayBusinessDate,
          }),
          actionLabel: canOperateCashSession ? t("pos.openDrawerForTodayButton") : null,
          onAction: canOperateCashSession ? () => setOpenCashDialog(true) : null,
        };
      case "DRAWER_CLOSED":
      default:
        return {
          title: t("pos.drawerClosedAlertTitle"),
          description: t("pos.drawerClosedAlertDesc", {
            todayDate: drawerSaleGate.todayBusinessDate,
          }),
          actionLabel: canOperateCashSession ? t("pos.openDrawerForTodayButton") : null,
          onAction: canOperateCashSession ? () => setOpenCashDialog(true) : null,
        };
    }
  }

  function updateCartLine(key: string, patch: Partial<PosCartRow>): void {
    setCartLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function handleQuickPickProduct(
    product: (typeof products)[number] | ProductLookupItem,
    preferredEmptyKey?: string | null,
  ): {
    readonly action: "added" | "incremented" | "blocked_out_of_stock" | "blocked_stock_limit";
    readonly quantity: string;
    readonly unitCode: string;
    readonly unitPrice: string;
  } {
    const {
      unitId: defaultUnitId,
      unitCode: defaultUnitCode,
      unitPrice: defaultPrice,
    } = resolveDefaultSaleUnit(product, currencyScale);

    const availableStock = getAvailableStockForProduct(product);
    if (isStockZeroOrLess(availableStock)) {
      notifyOutOfStock(product);
      return {
        action: "blocked_out_of_stock",
        quantity: "0",
        unitCode: defaultUnitCode,
        unitPrice: defaultPrice,
      };
    }

    const prev = cartLinesRef.current;
    const existingIdx = prev.findIndex(
      (row) => row.productId === product.id && (row.unitId || product.baseUnitId) === defaultUnitId,
    );
    if (existingIdx >= 0) {
      const nextQuantity = stepQuantity(prev[existingIdx]!.quantity, 1);
      if (availableStock !== null) {
        const factor =
          defaultUnitId !== product.baseUnitId
            ? (product.unitConversions?.find((c) => c.unitId === defaultUnitId)?.factorToBase ??
              "1")
            : "1";
        let projectedBaseTotal = toDecimal(nextQuantity).times(toDecimal(factor));
        for (let idx = 0; idx < prev.length; idx += 1) {
          if (idx === existingIdx || prev[idx]!.productId !== product.id) {
            continue;
          }
          const otherRow = prev[idx]!;
          const otherUnitId = otherRow.unitId || product.baseUnitId;
          const otherFactor =
            otherUnitId !== product.baseUnitId
              ? (product.unitConversions?.find((c) => c.unitId === otherUnitId)?.factorToBase ??
                "1")
              : "1";
          try {
            projectedBaseTotal = projectedBaseTotal.plus(
              toDecimal(otherRow.quantity || "0").times(toDecimal(otherFactor)),
            );
          } catch {
            // Ignore partial invalid numeric entry on other rows.
          }
        }
        if (projectedBaseTotal.gt(toDecimal(availableStock))) {
          const stockUnitCode =
            branchStockMap.get(product.id)?.baseUnitCode ?? product.baseUnitCode;
          pushToast({
            title: t("pos.stockLimitReachedToast", {
              sku: product.sku,
              available: formatQuantityDisplay(availableStock, quantityScale),
              unit: stockUnitCode,
            }),
            variant: "warning",
          });
          return {
            action: "blocked_stock_limit",
            quantity: prev[existingIdx]!.quantity,
            unitCode: defaultUnitCode,
            unitPrice: defaultPrice,
          };
        }
      }
      const nextLines = prev
        .map((row, index) => (index === existingIdx ? { ...row, quantity: nextQuantity } : row))
        .filter((row, index) => {
          if (
            preferredEmptyKey &&
            row.key === preferredEmptyKey &&
            index !== existingIdx &&
            !row.productId.trim() &&
            prev.length > 1
          ) {
            return false;
          }
          return true;
        });
      cartLinesRef.current = nextLines;
      setCartLines(nextLines);
      return {
        action: "incremented",
        quantity: nextQuantity,
        unitCode: defaultUnitCode,
        unitPrice: defaultPrice,
      };
    }

    const preferredIdx = preferredEmptyKey
      ? prev.findIndex((row) => row.key === preferredEmptyKey && !row.productId.trim())
      : -1;
    const emptyPlaceholderIdx =
      preferredIdx >= 0 ? preferredIdx : prev.findIndex((row) => !row.productId.trim());

    if (emptyPlaceholderIdx >= 0) {
      const targetRow = prev[emptyPlaceholderIdx]!;
      const preservedQty =
        isValidQuantityInput(targetRow.quantity) && compareDecimal(targetRow.quantity, "0") > 0
          ? targetRow.quantity
          : "1";
      const nextLines = prev.map((row, index) =>
        index === emptyPlaceholderIdx
          ? {
              ...row,
              productId: product.id,
              unitId: defaultUnitId,
              quantity: preservedQty,
              actualUnitPrice: defaultPrice,
            }
          : row,
      );
      cartLinesRef.current = nextLines;
      setCartLines(nextLines);
      return {
        action: "added",
        quantity: preservedQty,
        unitCode: defaultUnitCode,
        unitPrice: defaultPrice,
      };
    }

    lineCounterRef.current += 1;
    const nextLines: PosCartRow[] = [
      ...prev,
      {
        key: `pos-line-${lineCounterRef.current}`,
        productId: product.id,
        unitId: defaultUnitId,
        quantity: "1",
        actualUnitPrice: defaultPrice,
      },
    ];
    cartLinesRef.current = nextLines;
    setCartLines(nextLines);
    return {
      action: "added",
      quantity: "1",
      unitCode: defaultUnitCode,
      unitPrice: defaultPrice,
    };
  }

  function rememberLookupProduct(match: ProductLookupItem): void {
    setExtraProductsById((prev) => ({ ...prev, [match.id]: match }));
  }

  async function handleBarcodeLookup(
    rawCode: string,
    preferredEmptyKey?: string | null,
  ): Promise<BarcodeScanOutcome | void> {
    const code = rawCode.trim();
    if (!code || !canReadProducts) {
      return;
    }

    const { data, error } = await apiClient.GET("/api/v1/products/lookup", {
      params: {
        query: {
          code,
          ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
        },
      },
    });
    if (error || !data) {
      const errorMessage = extractApiErrorMessage(error, `Barcode lookup failed for "${code}".`);
      pushToast({
        title: errorMessage,
        variant: "warning",
      });
      return {
        status: "error",
        code,
        title: errorMessage,
      };
    }

    if (data.matches.length === 0) {
      pushToast({
        title: t("pos.barcodeNoMatchToast", { code }),
        variant: "warning",
      });
      return {
        status: "not_found",
        code,
        title: t("pos.scannerNotFoundTitle", { code }),
        subtitle: t("pos.scannerNotFoundDesc"),
      };
    }

    if (data.matches.length === 1) {
      const onlyMatch = data.matches[0]!;
      rememberLookupProduct(onlyMatch);
      const available = getAvailableStockForProduct(onlyMatch);
      if (isStockZeroOrLess(available)) {
        notifyOutOfStock(onlyMatch);
        return {
          status: "error",
          code,
          title: t("pos.scannerOutOfStockTitle", {
            sku: onlyMatch.sku,
            name: onlyMatch.name,
          }),
          subtitle: t("pos.scannerOutOfStockDesc", {
            unit: branchStockMap.get(onlyMatch.id)?.baseUnitCode ?? onlyMatch.baseUnitCode,
          }),
        };
      }
      const result = handleQuickPickProduct(onlyMatch, preferredEmptyKey);
      if (result.action === "blocked_out_of_stock") {
        return {
          status: "error",
          code,
          title: t("pos.scannerOutOfStockTitle", {
            sku: onlyMatch.sku,
            name: onlyMatch.name,
          }),
          subtitle: t("pos.scannerOutOfStockDesc", {
            unit: branchStockMap.get(onlyMatch.id)?.baseUnitCode ?? onlyMatch.baseUnitCode,
          }),
        };
      }
      if (result.action === "blocked_stock_limit") {
        const stockUnitCode =
          branchStockMap.get(onlyMatch.id)?.baseUnitCode ?? onlyMatch.baseUnitCode;
        return {
          status: "error",
          code,
          title: t("pos.stockLimitReachedToast", {
            sku: onlyMatch.sku,
            available: formatQuantityDisplay(available ?? "0", quantityScale),
            unit: stockUnitCode,
          }),
        };
      }
      setScannerTargetCartKey(null);
      setCatalogSearch("");
      pushToast({
        title: t("pos.barcodeAddedToast", {
          sku: onlyMatch.sku,
          name: onlyMatch.name,
        }),
        variant: "info",
      });
      return {
        status: "added",
        code,
        title: t(
          result.action === "incremented" ? "pos.scannerUpdatedQtyTitle" : "pos.scannerAddedTitle",
          {
            sku: onlyMatch.sku,
            name: onlyMatch.name,
          },
        ),
        subtitle: t("pos.scannerAddedSubtitle", {
          price: formatMoneyDisplay(result.unitPrice, currencyScale, currency),
          unit: result.unitCode,
          qty: result.quantity,
          code,
        }),
      };
    }

    setBarcodeScannerOpen(false);
    setScannerTargetCartKey(null);
    setBarcodePickerState({ code, matches: data.matches });
    return {
      status: "multiple",
      code,
      title: t("pos.barcodeMatchesTitle", { code }),
    };
  }

  useBarcodeScanner({
    enabled:
      canCreateSale &&
      canReadProducts &&
      !overrideModalOpen &&
      !openCashDialog &&
      !closeCashDialog &&
      !movementCashDialog &&
      !printInvoiceId &&
      !creditLimitModal &&
      !barcodeScannerOpen &&
      !barcodePickerState,
    onScan: (code) => {
      void handleBarcodeLookup(code);
    },
  });

  function handleCheckoutSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);

    if (drawerSaleGate.blocked) {
      const gateCopy = getDrawerGateCopy();
      setFeedbackError(gateCopy.description);
      pushToast({ title: gateCopy.title, variant: "warning" });
      if (drawerSaleGate.reason === "STALE_SESSION_DATE" && canOperateCashSession) {
        setCloseCashDialog(true);
      } else if (
        (drawerSaleGate.reason === "DRAWER_CLOSED" ||
          drawerSaleGate.reason === "PENDING_HANDOVER") &&
        canOperateCashSession
      ) {
        setOpenCashDialog(true);
      }
      return;
    }

    if (cartStockEvaluation.hasBlockingIssue) {
      const stockMessage = t("pos.cartStockBlockedSummary", {
        count: cartStockEvaluation.issues.length,
      });
      setFeedbackError(stockMessage);
      pushToast({ title: stockMessage, variant: "warning" });
      return;
    }

    checkoutMutation.mutate(undefined);
  }

  if (!canCreateSale) {
    return <PermissionDeniedAlert permission="sales.create" />;
  }
  const hasWalletTender = tenders.some(
    (row) =>
      row.paymentMethod === "BANK_TRANSFER" ||
      row.paymentMethod === "MMQR" ||
      row.paymentMethod === "KPAY",
  );
  const activeTargetTenderKey =
    tenders.find((row) => row.key === activeTenderKey)?.key ??
    tenders[tenders.length - 1]?.key ??
    "";
  const activeTargetMethod =
    tenders.find((row) => row.key === activeTargetTenderKey)?.paymentMethod ?? "CASH";
  const effectivePreview = normalizedLines.length > 0 ? preview : null;
  const isTotalsFresh =
    normalizedLines.length > 0 &&
    effectivePreview !== null &&
    calculatedInputKey === calculationInputKey;
  const totalsState = deriveCartTotalsState({
    itemCount: normalizedLines.length,
    hasPreview: effectivePreview !== null,
    isFresh: isTotalsFresh,
    isCalculating: isAutoCalculating,
  });

  const settlementSummary = computeTenderSettlement(
    tenders.map((row) => row.amount),
    isTotalsFresh && effectivePreview ? effectivePreview.grandTotal : null,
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
    if (!effectivePreview || !isTotalsFresh) {
      return;
    }
    const otherAmounts = tenders
      .filter((row) => row.key !== rowKey)
      .map((row) => parseSafePositiveAmount(row.amount))
      .filter((val): val is string => val !== null);
    const alreadyCovered = otherAmounts.length > 0 ? sumMoney(otherAmounts, currencyScale) : "0";
    const remaining = subtractMoney(effectivePreview.grandTotal, alreadyCovered, currencyScale);
    const fillAmount = compareDecimal(remaining, "0") > 0 ? remaining : effectivePreview.grandTotal;
    tenderAutoFilledRef.current = tenders.length === 1;
    setTenders((prev) =>
      prev.map((row) => (row.key === rowKey ? { ...row, amount: fillAmount } : row)),
    );
  }

  const hasDiscountOrNotes = Boolean(
    discountType || discountValue.trim() || discountReason.trim() || saleNotes.trim(),
  );
  const activeCartItemCount = cartLines.filter((row) => Boolean(row.productId)).length;
  const cartItemCountLabel = formatCartItemCountLabel(
    activeCartItemCount,
    t("pos.cartItemSingular"),
    t("pos.cartItemsSuffix"),
  );

  const drawerGateCopy = drawerSaleGate.blocked ? getDrawerGateCopy() : null;
  const isCheckoutDisabled =
    checkoutMutation.isPending ||
    normalizedLines.length === 0 ||
    currentCashSessionQuery.isLoading ||
    drawerSaleGate.blocked ||
    cartStockEvaluation.hasBlockingIssue;

  const goToPayStep = () => {
    if (
      tenders.length === 1 &&
      (tenderAutoFilledRef.current || !tenders[0]!.amount.trim()) &&
      effectivePreview &&
      compareDecimal(effectivePreview.grandTotal, "0") > 0
    ) {
      tenderAutoFilledRef.current = true;
      setTenders([{ ...tenders[0]!, amount: effectivePreview.grandTotal }]);
    }
    setMobileSheetTab("pay");
    window.requestAnimationFrame(() => backToCartRef.current?.focus());
  };

  const goToCartStep = () => {
    setMobileSheetTab("cart");
    window.requestAnimationFrame(() => continueRef.current?.focus());
  };

  const renderGrandTotalAmount = (withStatus: boolean) =>
    totalsState === "calculated" && effectivePreview ? (
      <span className="inline-flex items-baseline font-sans whitespace-nowrap tabular-nums">
        <span className="erp-type-financial-amount leading-none text-[var(--text-primary)]">
          {formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, "")}
        </span>{" "}
        <span className="erp-type-caption ml-1 font-medium text-[var(--text-muted)]">
          {currency}
        </span>
      </span>
    ) : totalsState === "empty" ? (
      <span className="inline-flex items-baseline font-sans whitespace-nowrap tabular-nums">
        <span className="erp-type-financial-amount leading-none text-[var(--text-muted)]">
          {formatMoneyDisplay("0", currencyScale, "")}
        </span>{" "}
        <span className="erp-type-caption ml-1 font-medium text-[var(--text-muted)]">
          {currency}
        </span>
      </span>
    ) : (
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-baseline font-sans whitespace-nowrap text-[var(--text-muted)] tabular-nums opacity-70">
          {effectivePreview ? (
            <>
              <span className="erp-type-financial-amount leading-none text-inherit">
                {formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, "")}
              </span>{" "}
              <span className="erp-type-caption ml-1 font-medium text-inherit">{currency}</span>
            </>
          ) : (
            <span className="erp-type-financial-amount leading-none text-inherit">—</span>
          )}
        </span>
        {withStatus ? (
          <span
            data-testid="pos-totals-status"
            className={`erp-type-label rounded-[var(--radius-pill)] border px-2 py-0.5 ${
              totalsState === "calculating"
                ? "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
            }`}
          >
            {totalsState === "calculating"
              ? t("pos.calculating")
              : totalsState === "stale"
                ? t("pos.totalsOutdated")
                : t("pos.totalsNotCalculated")}
          </span>
        ) : null}
      </span>
    );

  const checkoutDockForm = (
    <form
      onSubmit={handleCheckoutSubmit}
      id="pos-checkout-dock"
      className={
        isTwoPane ? "flex h-full min-h-0 min-w-0 flex-col" : "flex min-h-0 min-w-0 flex-1 flex-col"
      }
    >
      <Card
        variant="worklist"
        className={
          isTwoPane
            ? "@container/cart flex h-full min-h-0 min-w-0 flex-col"
            : "@container/cart flex min-h-0 min-w-0 flex-1 flex-col rounded-none border-0 shadow-none sm:rounded-[var(--radius-card)]"
        }
      >
        {/* Zone A — Register Header: step controls in 2-step desktop/tablet/mobile flow */}
        <div
          className={`flex shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] px-2.5 @[365px]/cart:px-3.5 ${
            isTwoPane ? "py-2.5" : "py-1.5"
          } ${mobileSheetTab === "cart" && !isTwoPane ? "justify-end" : "justify-between"}`}
        >
          {mobileSheetTab === "cart" ? (
            <>
              {isTwoPane ? (
                <div className="flex min-w-0 items-baseline gap-2">
                  <h2 className="erp-type-subsection-title truncate whitespace-nowrap text-[var(--text-primary)]">
                    {t("pos.activeCart")}
                  </h2>
                  <span className="erp-type-caption shrink-0 font-medium text-[var(--text-muted)] tabular-nums">
                    {cartItemCountLabel}
                  </span>
                </div>
              ) : null}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={t("actions.clearCart")}
                  title={t("actions.clearCart")}
                  className={`erp-compact-hit erp-type-label inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-button)] font-medium text-[var(--text-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--status-danger-bg)]/70 hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:h-[30px] ${
                    isTwoPane
                      ? "w-7 px-0 @[380px]/cart:w-auto @[380px]/cart:px-2.5 [@media(pointer:coarse)]:w-[30px] @[380px]/cart:[@media(pointer:coarse)]:w-auto [html[data-locale=MY]_&]:w-7 [html[data-locale=MY]_&]:px-0 @[500px]/cart:[html[data-locale=MY]_&]:w-auto @[500px]/cart:[html[data-locale=MY]_&]:px-2.5"
                      : "px-2.5"
                  }`}
                  onClick={() => {
                    resetCartState();
                    setDiscountOpen(false);
                    setFeedbackError(null);
                    setFeedbackSuccess(null);
                  }}
                >
                  <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span
                    className={
                      isTwoPane
                        ? "hidden @[380px]/cart:inline [html[data-locale=MY]_&]:hidden @[500px]/cart:[html[data-locale=MY]_&]:inline"
                        : undefined
                    }
                  >
                    {t("actions.clearCart")}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={t("actions.addLine")}
                  title={t("actions.addLine")}
                  className={`erp-compact-hit erp-type-label inline-flex h-7 max-w-full shrink-0 items-center justify-center gap-1 rounded-[var(--radius-button)] bg-[var(--bg-surface-muted)] font-medium text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--border-subtle)]/70 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:h-[30px] ${
                    isTwoPane
                      ? "w-7 px-0 @[380px]/cart:w-auto @[380px]/cart:px-3 [@media(pointer:coarse)]:w-[30px] @[380px]/cart:[@media(pointer:coarse)]:w-auto [html[data-locale=MY]_&]:w-7 [html[data-locale=MY]_&]:px-0 @[500px]/cart:[html[data-locale=MY]_&]:w-auto @[500px]/cart:[html[data-locale=MY]_&]:px-3"
                      : "px-3"
                  }`}
                  onClick={() => {
                    lineCounterRef.current += 1;
                    const addedKey = `pos-line-${lineCounterRef.current}`;
                    setCartLines((prev) => [
                      ...prev,
                      {
                        key: addedKey,
                        productId: "",
                        unitId: "",
                        quantity: "1",
                        actualUnitPrice: "",
                      },
                    ]);
                  }}
                >
                  <Plus
                    className="size-3.5 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <span
                    className={
                      isTwoPane
                        ? "hidden @[380px]/cart:inline [html[data-locale=MY]_&]:hidden @[500px]/cart:[html[data-locale=MY]_&]:inline"
                        : undefined
                    }
                  >
                    {t("actions.addLine")}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <Button
                type="button"
                ref={backToCartRef}
                variant="ghost"
                size="sm"
                data-testid="pos-back-to-cart"
                onClick={goToCartStep}
                className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2"
              >
                <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
                <span>{t("pos.backToCart")}</span>
              </Button>
              {isTwoPane ? (
                <span className="erp-type-caption shrink-0 font-medium text-[var(--text-muted)] tabular-nums">
                  {cartItemCountLabel}
                </span>
              ) : null}
            </>
          )}
        </div>

        {/* Zone B — Dedicated Scrollable Cart Items Region (preserved with hidden on Pay step) */}
        <div
          ref={cartScrollContainerRef}
          data-testid="pos-cart-scroll-body"
          role="region"
          aria-label={t("pos.activeCart")}
          hidden={mobileSheetTab !== "cart"}
          className="@container/cart-body min-h-[160px] min-w-0 flex-1 divide-y divide-[var(--border-subtle)]/80 overflow-x-hidden overflow-y-auto overscroll-contain"
        >
          {cartLines.map((row, index) => {
            const prodId = row.productId;
            const prod = prodId ? productMap.get(prodId) : undefined;
            const isSelected = Boolean(prodId && prod);
            const baseUnitOption = prod ? unitMap.get(prod.baseUnitId) : undefined;
            const effectiveUnitId = row.unitId || prod?.baseUnitId || "";
            const matchedPreviewLine =
              isTotalsFresh && effectivePreview
                ? effectivePreview.lines.find(
                    (line) => line.productId === prodId && line.unitId === effectiveUnitId,
                  )
                : undefined;
            const catalogPriceForUnit = prod
              ? resolveProductUnitPrice(prod, effectiveUnitId, currencyScale)
              : "0";
            const negotiatedPct = computeNegotiatedDiscountPercent(
              catalogPriceForUnit,
              row.actualUnitPrice,
            );
            const bilingual = prod ? formatBilingualName(prod.name, prod.nameSecondary) : null;
            const lineStockIssue = prodId
              ? cartStockEvaluation.issuesByProductId.get(prodId)
              : undefined;

            return (
              <div
                key={row.key}
                data-testid={`pos-cart-line-${index}`}
                className={`group/line min-w-0 scroll-my-1 px-2.5 py-2 transition-colors motion-reduce:transition-none @[365px]/cart:px-3.5 @[365px]/cart:py-2.5 ${
                  lineStockIssue
                    ? "bg-[var(--status-danger-bg)]/35"
                    : "hover:bg-[var(--bg-surface-muted)]/35"
                }`}
              >
                {isSelected && prod && bilingual ? (
                  <>
                    {/* Row 1: Product Name + Crisp Sans Line Total + Quiet Dismiss */}
                    <div className="flex min-w-0 items-center gap-1.5 @[365px]/cart:gap-2">
                      <p
                        title={`${prod.sku} — ${bilingual.combined}`}
                        className="erp-type-table-cell min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]"
                      >
                        {bilingual.primary}
                      </p>
                      {matchedPreviewLine ? (
                        <span className="erp-type-table-cell shrink-0 font-semibold whitespace-nowrap text-[var(--text-primary)] tabular-nums">
                          {formatMoneyDisplay(matchedPreviewLine.lineTotal, currencyScale, "")}{" "}
                          <span className="erp-type-caption font-medium text-[var(--text-muted)]">
                            {currency}
                          </span>
                        </span>
                      ) : null}
                      <button
                        type="button"
                        aria-label={t("pos.removeLineLabel", {
                          n: index + 1,
                        })}
                        title={t("pos.removeLineLabel", {
                          n: index + 1,
                        })}
                        onClick={() =>
                          setCartLines((prev) =>
                            prev.length > 1
                              ? prev.filter((item) => item.key !== row.key)
                              : [
                                  {
                                    key: row.key,
                                    productId: "",
                                    unitId: "",
                                    quantity: "1",
                                    actualUnitPrice: "",
                                  },
                                ],
                          )
                        }
                        className="erp-compact-hit inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)]/70 transition-colors motion-reduce:transition-none hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-7"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {/* Row 2: Unified Capsule Unit+Price Pill & Capsule Segmented Qty Stepper */}
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center justify-between gap-1.5 @[365px]/cart:gap-2">
                      <div className="flex min-w-0 items-center gap-1 @[365px]/cart:gap-1.5">
                        <div className="inline-flex h-7 items-center rounded-[var(--radius-pill)] border border-transparent bg-[var(--bg-surface-muted)]/75 transition-colors focus-within:border-[var(--accent-interactive)] focus-within:bg-[var(--bg-surface)] hover:border-[var(--border-subtle)] [@media(pointer:coarse)]:h-9">
                          <div className="relative flex h-full items-center">
                            <select
                              id={`pos-unit-${row.key}`}
                              aria-label={`${t("table.unit")} #${index + 1}`}
                              value={effectiveUnitId}
                              onChange={(event) => {
                                const nextUnitId = event.target.value;
                                const nextPrice = resolveProductUnitPrice(
                                  prod,
                                  nextUnitId,
                                  currencyScale,
                                );
                                updateCartLine(row.key, {
                                  unitId: nextUnitId,
                                  actualUnitPrice: nextPrice,
                                });
                              }}
                              className="erp-type-label h-full min-h-[var(--target-size)] w-[4.25rem] cursor-pointer appearance-none rounded-[var(--radius-pill)] border-0 bg-transparent py-0 pr-4 pl-2 font-medium text-[var(--text-secondary)] focus:text-[var(--text-primary)] focus:outline-none @[365px]/cart:w-[4.75rem] @[365px]/cart:pr-5 @[365px]/cart:pl-2.5"
                            >
                              <option value={prod.baseUnitId}>
                                {baseUnitOption?.code ?? prod.baseUnitCode}
                              </option>
                              {(prod.unitConversions ?? []).map((conv) => (
                                <option key={conv.unitId} value={conv.unitId}>
                                  {conv.unitCode} ×
                                  {formatConversionFactorDisplay(conv.factorToBase)}
                                </option>
                              ))}
                            </select>
                            <ChevronDown
                              className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                          </div>

                          <span
                            aria-hidden="true"
                            className="h-3.5 w-px shrink-0 bg-[var(--border-subtle)]"
                          />

                          <input
                            id={`pos-price-${row.key}`}
                            aria-label={`${t("pos.unitPrice")} #${index + 1}`}
                            inputMode="decimal"
                            value={row.actualUnitPrice}
                            onChange={(event) =>
                              updateCartLine(row.key, { actualUnitPrice: event.target.value })
                            }
                            placeholder={catalogPriceForUnit || "0"}
                            className="erp-type-label h-full min-h-[var(--target-size)] w-[4.5rem] rounded-[var(--radius-pill)] border-0 bg-transparent pr-2 pl-1.5 text-right font-medium text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)] focus:outline-none @[365px]/cart:w-[5.25rem] @[365px]/cart:pr-2.5 @[365px]/cart:pl-2"
                          />
                        </div>

                        {negotiatedPct ? (
                          <span
                            title={`${t("pos.catalogPriceLabel")}: ${formatMoneyDisplay(catalogPriceForUnit, currencyScale, currency)}`}
                            className="erp-type-label shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-1.5 py-0.5 text-[var(--accent-interactive)] tabular-nums"
                          >
                            -{negotiatedPct}%
                          </span>
                        ) : null}
                      </div>

                      <div className="ml-auto inline-flex h-7 shrink-0 items-center rounded-[var(--radius-pill)] border border-transparent bg-[var(--bg-surface-muted)]/75 p-0.5 transition-colors focus-within:border-[var(--accent-interactive)] focus-within:bg-[var(--bg-surface)] hover:border-[var(--border-subtle)] [@media(pointer:coarse)]:h-9">
                        <Label htmlFor={`pos-qty-${row.key}`} className="sr-only">
                          {t("table.quantity")} #{index + 1}
                        </Label>
                        <button
                          type="button"
                          className="erp-compact-hit inline-flex size-5.5 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-7"
                          aria-label={t("pos.decreaseQtyLabel", {
                            n: index + 1,
                          })}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, -1) })
                          }
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </button>
                        <input
                          id={`pos-qty-${row.key}`}
                          aria-label={`${t("table.quantity")} #${index + 1}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) =>
                            updateCartLine(row.key, { quantity: event.target.value })
                          }
                          className="erp-type-table-cell h-full min-h-[var(--target-size)] w-7 rounded-[var(--radius-pill)] border-0 bg-transparent px-0.5 text-center font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none @[365px]/cart:w-8"
                          required
                        />
                        <button
                          type="button"
                          className="erp-compact-hit inline-flex size-5.5 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-7"
                          aria-label={t("pos.increaseQtyLabel", {
                            n: index + 1,
                          })}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, 1) })
                          }
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {lineStockIssue ? (
                      <p
                        data-testid={`pos-cart-line-stock-error-${index}`}
                        role="alert"
                        className="erp-type-helper-text mt-1.5 flex items-center gap-1.5 font-medium text-[var(--status-danger-fg)]"
                      >
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full bg-[var(--status-danger-fg)]"
                        />
                        <span className="min-w-0 truncate">
                          {lineStockIssue.kind === "OUT_OF_STOCK"
                            ? t("pos.cartLineOutOfStockCue", {
                                unit: lineStockIssue.baseUnitCode,
                              })
                            : t("pos.cartLineInsufficientStockCue", {
                                available: formatQuantityDisplay(
                                  lineStockIssue.availableBaseQty,
                                  quantityScale,
                                ),
                                requested: formatQuantityDisplay(
                                  lineStockIssue.requestedBaseQty,
                                  quantityScale,
                                ),
                                unit: lineStockIssue.baseUnitCode,
                              })}
                        </span>
                      </p>
                    ) : null}
                  </>
                ) : (
                  <div className="space-y-1.5">
                    {/* Unselected Line Row: Direct Product Dropdown + Barcode + Unified Stepper */}
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Label htmlFor={`pos-prod-${row.key}`} className="sr-only">
                        {t("pos.cartItemLabel")} #{index + 1}
                      </Label>
                      <Select
                        id={`pos-prod-${row.key}`}
                        value=""
                        containerClassName="min-w-0 flex-1"
                        className="erp-type-table-cell h-8 min-h-[max(2rem,var(--target-size))] py-1"
                        onChange={(event) => {
                          const nextProd = productMap.get(event.target.value);
                          if (!nextProd) {
                            return;
                          }
                          if (isStockZeroOrLess(getAvailableStockForProduct(nextProd))) {
                            notifyOutOfStock(nextProd);
                            return;
                          }
                          const { unitId: defaultUnitId, unitPrice: defaultPrice } =
                            resolveDefaultSaleUnit(nextProd, currencyScale);
                          updateCartLine(row.key, {
                            productId: event.target.value,
                            unitId: defaultUnitId,
                            actualUnitPrice: defaultPrice,
                          });
                        }}
                      >
                        <option value="">{t("actions.selectProduct")}</option>
                        {products.map((p) => {
                          const defaultSale = resolveDefaultSaleUnit(p, currencyScale);
                          const optionAvailable = getAvailableStockForProduct(p);
                          const optionOutOfStock = isStockZeroOrLess(optionAvailable);
                          return (
                            <option key={p.id} value={p.id} disabled={optionOutOfStock}>
                              {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                              {defaultSale.unitPrice} / {defaultSale.unitCode})
                              {optionOutOfStock ? ` [${t("common.outOfStockLower")}]` : ""}
                            </option>
                          );
                        })}
                      </Select>
                      <button
                        type="button"
                        aria-label={t("pos.scanBarcodeButton")}
                        title={t("pos.scanBarcodeButton")}
                        onClick={() => {
                          setScannerTargetCartKey(row.key);
                          setBarcodeScannerOpen(true);
                        }}
                        className="erp-compact-hit inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--bg-surface-muted)] text-[var(--accent-interactive)] transition-colors motion-reduce:transition-none hover:bg-[var(--border-subtle)]/70 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                        data-testid={`pos-cart-line-scan-btn-${index}`}
                      >
                        <ScanBarcode className="size-4" aria-hidden="true" />
                      </button>
                      {cartLines.length > 1 ? (
                        <button
                          type="button"
                          aria-label={t("pos.removeLineLabel", {
                            n: index + 1,
                          })}
                          title={t("pos.removeLineLabel", {
                            n: index + 1,
                          })}
                          onClick={() =>
                            setCartLines((prev) => prev.filter((item) => item.key !== row.key))
                          }
                          className="erp-compact-hit inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)]/70 transition-colors motion-reduce:transition-none hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                      <span className="erp-type-helper-text min-w-0">
                        {t("pos.selectProductHint")}
                      </span>
                      <div className="ml-auto inline-flex h-7 shrink-0 items-center rounded-[var(--radius-pill)] border border-transparent bg-[var(--bg-surface-muted)]/75 p-0.5 transition-colors focus-within:border-[var(--accent-interactive)] focus-within:bg-[var(--bg-surface)] hover:border-[var(--border-subtle)] [@media(pointer:coarse)]:h-9">
                        <Label htmlFor={`pos-qty-${row.key}`} className="sr-only">
                          {t("table.quantity")} #{index + 1}
                        </Label>
                        <button
                          type="button"
                          className="erp-compact-hit inline-flex size-5.5 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-7"
                          aria-label={t("pos.decreaseQtyLabel", {
                            n: index + 1,
                          })}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, -1) })
                          }
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </button>
                        <input
                          id={`pos-qty-${row.key}`}
                          aria-label={`${t("table.quantity")} #${index + 1}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) =>
                            updateCartLine(row.key, { quantity: event.target.value })
                          }
                          className="erp-type-table-cell h-full min-h-[var(--target-size)] w-8 rounded-[var(--radius-pill)] border-0 bg-transparent px-1 text-center font-semibold text-[var(--text-primary)] tabular-nums focus:outline-none"
                          required
                        />
                        <button
                          type="button"
                          className="erp-compact-hit inline-flex size-5.5 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-7"
                          aria-label={t("pos.increaseQtyLabel", {
                            n: index + 1,
                          })}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, 1) })
                          }
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Two-Step Cart Step Footer: Grand Total + Continue to Checkout */}
        {mobileSheetTab === "cart" ? (
          <div
            data-testid="pos-cart-step-footer"
            className="pos-register-footer space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] @[365px]/cart:px-3.5 [@media(min-height:760px)]:space-y-2.5 [@media(min-height:760px)]:pt-3 [@media(min-height:760px)]:pb-[max(0.875rem,env(safe-area-inset-bottom,0px))]"
          >
            {cartStockEvaluation.hasBlockingIssue ? (
              <div
                data-testid="pos-cart-stock-blocked-banner"
                role="alert"
                className="erp-type-helper-text flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1.5 font-medium text-[var(--status-danger-fg)]"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t("pos.cartStockBlockedSummary", {
                    count: cartStockEvaluation.issues.length,
                  })}
                </span>
              </div>
            ) : null}
            {drawerSaleGate.blocked && drawerGateCopy ? (
              <div
                data-testid="pos-cart-drawer-blocked-banner"
                role="alert"
                className="erp-type-helper-text flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-1.5 font-medium text-[var(--status-warning-fg)]"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{drawerGateCopy.title}</span>
                </span>
                {drawerGateCopy.actionLabel && drawerGateCopy.onAction ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={drawerGateCopy.onAction}
                    className="h-6 min-h-[max(1.5rem,var(--target-size))] shrink-0 px-2"
                  >
                    {drawerGateCopy.actionLabel}
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="erp-type-body font-medium text-[var(--text-secondary)]">
                {t("table.grandTotal")}
              </span>
              {renderGrandTotalAmount(false)}
            </div>
            <Button
              type="button"
              ref={continueRef}
              data-testid="pos-continue-checkout"
              onClick={goToPayStep}
              className="erp-touch-primary min-h-10 w-full rounded-[var(--radius-button)]"
            >
              {t("pos.continueToCheckout")}
            </Button>
          </div>
        ) : null}

        {/* Zone C — Checkout Region: Payment Matrix, Tender Lines, Quick Cash, Settlement & Discount */}
        {mobileSheetTab === "pay" ? (
          <div
            data-testid="pos-checkout-region"
            role="region"
            aria-label={t("pos.inspectorTitle")}
            className="pos-register-checkout pos-register-checkout--fill min-w-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 @[365px]/cart:space-y-2.5 @[365px]/cart:px-3.5 @[365px]/cart:py-2.5"
          >
            {/* 1. Payment Method Header + Uniform 2x3 Method Matrix */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="erp-type-label text-[var(--text-muted)]">
                  {t("table.paymentMethod")}
                </span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="xs"
                  aria-label={t("actions.addTender")}
                  title={t("actions.addTender")}
                  className="erp-compact-hit erp-type-label h-6 gap-1 px-1.5 font-medium [@media(pointer:coarse)]:h-7"
                  onClick={() => {
                    tenderAutoFilledRef.current = false;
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
                  <CreditCard className="size-3 shrink-0" aria-hidden="true" />
                  <span>+ {t("pos.splitPaymentShort")}</span>
                </Button>
              </div>

              <div
                role="group"
                aria-label={t("pos.quickPayLabel")}
                data-testid="pos-payment-method-chips"
                className="flex flex-wrap gap-1.5"
              >
                {(posLoyaltyQuery.data?.programActive
                  ? ([
                      "CASH",
                      "MMQR",
                      "KPAY",
                      "BANK_TRANSFER",
                      "CARD",
                      "CREDIT_NOTE",
                      "LOYALTY",
                    ] as const)
                  : (["CASH", "MMQR", "KPAY", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"] as const)
                ).map((method) => {
                  const active = activeTargetMethod === method;
                  const chipLabel =
                    method === "LOYALTY"
                      ? localizeStatus("LOYALTY")
                      : t(QUICK_PAY_CHIP_KEYS[method]);
                  return (
                    <button
                      key={method}
                      type="button"
                      data-testid={`pos-chip-${method}`}
                      aria-pressed={active}
                      title={chipLabel}
                      onClick={() => handleSelectQuickPayChip(method)}
                      className="erp-chip justify-center px-2 py-0.5 whitespace-nowrap sm:px-2.5"
                    >
                      {chipLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {hasWalletTender && (shopProfile?.kbzPayPhone || shopProfile?.wavePayPhone) ? (
              <div
                data-testid="pos-wallet-receiver-box"
                className="erp-type-helper-text rounded-[var(--radius-control-web)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[var(--text-primary)]"
              >
                <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-interactive)]">
                  <Smartphone className="size-3 shrink-0" aria-hidden="true" />
                  <span>{t("pos.walletReceiverTitle")}</span>
                </p>
                <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 font-sans font-medium">
                  {shopProfile.kbzPayPhone ? (
                    <span>
                      KBZPay: <span className="font-mono">{shopProfile.kbzPayPhone}</span>
                      {shopProfile.kbzPayName ? ` (${shopProfile.kbzPayName})` : ""}
                    </span>
                  ) : null}
                  {shopProfile.wavePayPhone ? (
                    <span>
                      WavePay: <span className="font-mono">{shopProfile.wavePayPhone}</span>
                      {shopProfile.wavePayName ? ` (${shopProfile.wavePayName})` : ""}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* 2. Unified Capsule Soft-Pill Payment Tender Line(s) */}
            <div className="space-y-1.5">
              {tenders.map((tender, idx) => {
                const showTenderRef =
                  tender.paymentMethod !== "CASH" ||
                  Boolean(tender.referenceNo.trim()) ||
                  Boolean(expandedTenderRefs[tender.key]);
                const isSplitMode = tenders.length > 1;
                const isActiveSplitLine = isSplitMode && activeTargetTenderKey === tender.key;
                return (
                  <div
                    key={tender.key}
                    onFocus={() => setActiveTenderKey(tender.key)}
                    className={`group/tender border transition-colors focus-within:border-[var(--accent-interactive)] focus-within:bg-[var(--bg-surface)] ${
                      showTenderRef
                        ? "rounded-[var(--radius-card)]"
                        : isSplitMode
                          ? "rounded-[var(--radius-card)] @[376px]/cart:rounded-[var(--radius-pill)]"
                          : "rounded-[var(--radius-pill)]"
                    } ${
                      isActiveSplitLine
                        ? "border-[var(--accent-interactive)]/45 bg-[var(--bg-surface)]"
                        : "border-transparent bg-[var(--bg-surface-muted)]/75 hover:border-[var(--border-subtle)]"
                    }`}
                  >
                    <div
                      className={
                        isSplitMode
                          ? "flex min-h-9 min-w-0 flex-wrap items-center gap-x-1 gap-y-1 px-2 py-1 @[376px]/cart:flex-nowrap @[376px]/cart:gap-y-0 @[376px]/cart:px-1.5 @[376px]/cart:py-0.5"
                          : "flex min-h-9 min-w-0 items-center gap-1 px-1.5 py-0.5"
                      }
                    >
                      {isSplitMode ? (
                        <>
                          <div className="relative order-1 flex min-w-0 flex-1 items-center @[376px]/cart:flex-none">
                            <Label htmlFor={`tender-method-${tender.key}`} className="sr-only">
                              {t("table.method")} #{idx + 1}
                            </Label>
                            <select
                              id={`tender-method-${tender.key}`}
                              aria-label={`${t("table.method")} #${idx + 1}`}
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
                              className="erp-type-label h-7 min-h-[var(--target-size)] w-full cursor-pointer appearance-none truncate rounded-[var(--radius-pill)] border-0 bg-transparent py-0 pr-5 pl-1.5 font-medium text-[var(--text-secondary)] focus:text-[var(--text-primary)] focus:outline-none @[376px]/cart:w-[6.25rem] @[376px]/cart:pl-2"
                            >
                              <option value="CASH">{localizeStatus("CASH")}</option>
                              <option value="MMQR">{localizeStatus("MMQR")}</option>
                              <option value="KPAY">{localizeStatus("KPAY")}</option>
                              <option value="BANK_TRANSFER">
                                {localizeStatus("BANK_TRANSFER")}
                              </option>
                              <option value="CARD">{localizeStatus("CARD")}</option>
                              <option value="CREDIT_NOTE">{localizeStatus("CREDIT_NOTE")}</option>
                              <option value="LOYALTY">{localizeStatus("LOYALTY")}</option>
                              <option value="OTHER">{localizeStatus("OTHER")}</option>
                            </select>
                            <ChevronDown
                              className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                          </div>
                          <span
                            aria-hidden="true"
                            className="order-2 hidden h-4 w-px shrink-0 bg-[var(--border-subtle)] @[376px]/cart:block"
                          />
                        </>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="erp-type-caption shrink-0 pl-2 font-medium text-[var(--text-muted)] select-none"
                        >
                          {currency}
                        </span>
                      )}

                      <div
                        className={
                          isSplitMode
                            ? "order-3 flex w-full min-w-0 items-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-1 @[376px]/cart:w-auto @[376px]/cart:flex-1 @[376px]/cart:border-t-0 @[376px]/cart:pt-0"
                            : "flex min-w-0 flex-1 items-center"
                        }
                      >
                        {isSplitMode ? (
                          <span
                            aria-hidden="true"
                            className="erp-type-caption shrink-0 pl-1.5 font-medium text-[var(--text-muted)] select-none @[376px]/cart:hidden"
                          >
                            {currency}
                          </span>
                        ) : null}
                        <Label htmlFor={`tender-amount-${tender.key}`} className="sr-only">
                          {t("pos.tenderAmount")} #{idx + 1}
                        </Label>
                        <input
                          id={`tender-amount-${tender.key}`}
                          aria-label={`${t("pos.tenderAmount")} #${idx + 1}`}
                          inputMode="decimal"
                          value={tender.amount}
                          onChange={(event) => {
                            tenderAutoFilledRef.current = false;
                            setTenders((prev) =>
                              prev.map((row) =>
                                row.key === tender.key
                                  ? { ...row, amount: event.target.value }
                                  : row,
                              ),
                            );
                          }}
                          placeholder="0"
                          className="erp-type-body h-7 min-h-[var(--target-size)] min-w-0 flex-1 rounded-[var(--radius-pill)] border-0 bg-transparent px-1.5 text-right font-semibold text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                      </div>

                      {effectivePreview || !showTenderRef || isSplitMode ? (
                        <span
                          aria-hidden="true"
                          className={
                            isSplitMode
                              ? "order-4 hidden h-4 w-px shrink-0 bg-[var(--border-subtle)] @[376px]/cart:block"
                              : "h-4 w-px shrink-0 bg-[var(--border-subtle)]"
                          }
                        />
                      ) : null}

                      <div
                        className={
                          isSplitMode
                            ? "order-2 flex shrink-0 items-center gap-1 @[376px]/cart:order-5"
                            : "flex shrink-0 items-center gap-1"
                        }
                      >
                        {effectivePreview ? (
                          <button
                            type="button"
                            disabled={!isTotalsFresh}
                            data-testid={`pos-exact-tender-${idx}`}
                            onClick={() => handleFillExactTender(tender.key)}
                            className={`erp-compact-hit erp-type-label inline-flex h-6 shrink-0 items-center justify-center rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:text-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-45 [@media(pointer:coarse)]:h-[26px] ${
                              isActiveSplitLine
                                ? "bg-[var(--bg-surface-muted)]"
                                : "bg-[var(--bg-surface)] group-focus-within/tender:bg-[var(--bg-surface-muted)]"
                            }`}
                          >
                            {t("actions.exactAmount")}
                          </button>
                        ) : null}

                        {!showTenderRef ? (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTenderRefs((prev) => ({ ...prev, [tender.key]: true }))
                            }
                            className="erp-compact-hit erp-type-label inline-flex h-6 shrink-0 items-center justify-center rounded-[var(--radius-button)] px-1.5 font-medium text-[var(--text-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:h-[26px]"
                            title={t("table.reference")}
                          >
                            {t("pos.addRefButton")}
                          </button>
                        ) : null}

                        {isSplitMode ? (
                          <button
                            type="button"
                            aria-label={t("pos.removeTenderLabel", {
                              n: idx + 1,
                            })}
                            title={t("pos.removeTenderLabel", {
                              n: idx + 1,
                            })}
                            onClick={() => {
                              tenderAutoFilledRef.current = false;
                              setTenders((prev) => prev.filter((row) => row.key !== tender.key));
                            }}
                            className="erp-compact-hit inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)]/70 transition-colors motion-reduce:transition-none hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-[26px]"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {showTenderRef ? (
                      <div className="flex items-center gap-2 border-t border-[var(--border-subtle)]/70 px-3 py-1">
                        <Label
                          htmlFor={`tender-ref-${tender.key}`}
                          className="shrink-0 font-medium text-[var(--text-muted)]"
                        >
                          {t("table.reference")} #{idx + 1}
                        </Label>
                        <input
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
                          placeholder={t("pos.tenderRefPlaceholder")}
                          className="erp-type-table-cell h-6 min-h-[var(--target-size)] w-full min-w-0 rounded-[var(--radius-pill)] border-0 bg-transparent px-1 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {activeTargetMethod === "CASH" && isTotalsFresh && effectivePreview ? (
              <PosChangePad
                grandTotal={effectivePreview.grandTotal}
                currentCashAmount={
                  tenders.find((row) => row.key === activeTargetTenderKey)?.amount ?? ""
                }
                currency={currency}
                currencyScale={currencyScale}
                onSelectTenderAmount={(amount: string) => {
                  tenderAutoFilledRef.current = false;
                  setTenders((prev) =>
                    prev.map((row) =>
                      row.key === activeTargetTenderKey ? { ...row, amount } : row,
                    ),
                  );
                }}
              />
            ) : null}

            {/* 3. Crisp Settlement Status Strip */}
            <div
              data-testid="pos-tender-settlement-summary"
              className={`erp-type-table-cell space-y-0.5 rounded-[var(--radius-md)] border px-2.5 py-1.5 ${
                settlementSummary.changeDue || settlementSummary.isSettledExact
                  ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                  : settlementSummary.balanceDue
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
              }`}
            >
              {settlementSummary.isSettledExact ? (
                <div className="erp-type-table-cell flex items-center justify-between gap-2 font-semibold text-[var(--status-success-fg)]">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t("pos.settledExact")}</span>
                  </span>
                  <span className="font-sans tabular-nums">
                    {formatMoneyDisplay(settlementSummary.paidTotal, currencyScale, currency)}
                  </span>
                </div>
              ) : (
                <>
                  <div className="erp-type-caption flex items-center justify-between text-[var(--text-secondary)]">
                    <span className="font-medium">{t("pos.paidTotal")}</span>
                    <span className="font-sans font-semibold tabular-nums">
                      {formatMoneyDisplay(settlementSummary.paidTotal, currencyScale, currency)}
                    </span>
                  </div>
                  {settlementSummary.changeDue ? (
                    <div className="erp-type-table-cell flex items-center justify-between border-t border-[var(--status-success-border)] pt-0.5 font-bold text-[var(--status-success-fg)]">
                      <span>{t("pos.changeDue")}</span>
                      <span className="font-sans tabular-nums">
                        {formatMoneyDisplay(settlementSummary.changeDue, currencyScale, currency)}
                      </span>
                    </div>
                  ) : null}
                  {settlementSummary.balanceDue ? (
                    <div className="erp-type-table-cell flex items-center justify-between border-t border-[var(--status-warning-border)] pt-0.5 font-semibold text-[var(--status-warning-fg)]">
                      <span>{t("pos.balanceDue")}</span>
                      <span className="font-sans tabular-nums">
                        {formatMoneyDisplay(settlementSummary.balanceDue, currencyScale, currency)}
                      </span>
                    </div>
                  ) : null}
                </>
              )}
            </div>

            {cartStockEvaluation.hasBlockingIssue ||
            effectivePreview?.lines.some((l) => !l.hasSufficientStock) ? (
              <Alert
                variant="destructive"
                className="py-1.5"
                data-testid="pos-checkout-stock-alert"
              >
                <AlertTitle className="erp-type-table-cell font-semibold text-inherit">
                  {t("pos.insufficientStockTitle")}
                </AlertTitle>
                <AlertDescription className="erp-type-helper-text text-inherit">
                  {cartStockEvaluation.hasBlockingIssue
                    ? t("pos.cartStockBlockedSummary", {
                        count: cartStockEvaluation.issues.length,
                      })
                    : t("pos.insufficientStockDesc")}
                </AlertDescription>
              </Alert>
            ) : null}

            {effectivePreview?.requiresDiscountOverride ? (
              <div className="erp-type-table-cell rounded-[var(--radius-control-web)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2 text-[var(--status-warning-fg)]">
                {overrideToken && overrideHash === effectivePreview.cartPayloadHash ? (
                  <p className="font-medium text-[var(--status-success-fg)]">
                    {t("pos.overrideAuthorizedBy", {
                      name: overrideApprovedBy ?? t("pos.managerFallback"),
                    })}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="erp-type-helper-text text-inherit">
                      {t("pos.discountExceedsCap")}
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setOverrideModalOpen(true)}
                      className="min-h-[max(1.5rem,var(--target-size))]"
                    >
                      {t("pos.requestManagerOverride")}
                    </Button>
                  </div>
                )}
              </div>
            ) : null}

            {/* 4. Discount & Sale Notes Disclosure (collapsed by default) */}
            <details
              className="erp-disclosure"
              open={discountOpen}
              onToggle={(event) => setDiscountOpen(event.currentTarget.open)}
            >
              <summary>
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <span>{t("pos.discountAndNotesTitle")}</span>
                  {hasDiscountOrNotes && normalizedDiscount ? (
                    <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-1.5 py-0.5 text-[var(--accent-interactive)] tabular-nums">
                      {normalizedDiscount.discountType === "PERCENTAGE"
                        ? `${normalizedDiscount.discountValue}%`
                        : formatMoneyDisplay(
                            normalizedDiscount.discountValue,
                            currencyScale,
                            currency,
                          )}
                    </span>
                  ) : null}
                </span>
                <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
              </summary>
              <div className="space-y-2 p-2.5">
                <div className="grid gap-2 sm:grid-cols-3 sm:items-end">
                  <div className="space-y-1">
                    <Label htmlFor="pos-disc-type">{t("pos.invoiceDiscountTypeLabel")}</Label>
                    <Select
                      id="pos-disc-type"
                      value={discountType}
                      className="min-h-[max(2rem,var(--target-size))]"
                      onChange={(event) =>
                        setDiscountType(event.target.value as "" | "FIXED" | "PERCENTAGE")
                      }
                    >
                      <option value="">{t("pos.noInvoiceDiscountOption")}</option>
                      <option value="FIXED">
                        {t("pos.fixedAmountOption")} ({currency})
                      </option>
                      <option value="PERCENTAGE">{t("pos.percentageOption")}</option>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="pos-disc-val">{t("pos.discountValueLabel")}</Label>
                    <Input
                      id="pos-disc-val"
                      value={discountValue}
                      onChange={(event) => setDiscountValue(event.target.value)}
                      disabled={!discountType}
                      placeholder={discountType === "PERCENTAGE" ? "10" : "2500"}
                      className="erp-type-table-cell h-8 min-h-[max(2rem,var(--target-size))] tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="pos-disc-reason">{t("pos.discountReasonLabel")}</Label>
                    <Input
                      id="pos-disc-reason"
                      value={discountReason}
                      onChange={(event) => setDiscountReason(event.target.value)}
                      disabled={!discountType}
                      placeholder={t("pos.discountReasonPlaceholder")}
                      className="erp-type-table-cell h-8 min-h-[max(2rem,var(--target-size))]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="pos-notes">{t("pos.saleNotesLabel")}</Label>
                  <Input
                    id="pos-notes"
                    value={saleNotes}
                    onChange={(event) => setSaleNotes(event.target.value)}
                    placeholder={t("pos.saleNotesPlaceholder")}
                    className="erp-type-table-cell h-8 min-h-[max(2rem,var(--target-size))]"
                  />
                </div>

                {normalizedDiscount ? (
                  <div className="erp-type-helper-text flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[var(--accent-interactive)]">
                    <span className="font-medium">
                      {t("pos.invoiceDiscount")}:{" "}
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

                {effectivePreview ? (
                  <div
                    className={`erp-type-helper-text space-y-1 border-t border-[var(--border-subtle)] pt-1.5 text-[var(--text-secondary)] ${
                      isTotalsFresh ? "" : "opacity-70"
                    }`}
                  >
                    <p className="font-medium">
                      {t("pos.effectiveDiscount")}: {effectivePreview.effectiveDiscountPercent}% (
                      {t("pos.roleCapLabel")}: {effectivePreview.callerMaxDiscountPercent}%) ·{" "}
                      {t("pos.catalogSubtotal")}:{" "}
                      {formatMoneyDisplay(
                        effectivePreview.catalogSubtotal,
                        currencyScale,
                        currency,
                      )}
                    </p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                      <div className="flex justify-between">
                        <span>{t("pos.linePriceAdjustments")}</span>
                        <span className="font-sans tabular-nums">
                          -
                          {formatMoneyDisplay(
                            effectivePreview.linePriceReductionTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t("pos.invoiceDiscount")}</span>
                        <span className="font-sans tabular-nums">
                          -
                          {formatMoneyDisplay(
                            effectivePreview.discountTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>{t("table.tax")}</span>
                        <span className="font-sans tabular-nums">
                          {formatMoneyDisplay(effectivePreview.taxTotal, currencyScale, currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </details>
          </div>
        ) : null}

        {/* Zone D — Pinned Grand Total & Complete Sale Footer (rendered in 2-step Pay step) */}
        {mobileSheetTab === "pay" ? (
          <div
            data-testid="pos-complete-footer"
            className="pos-register-footer space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] @[365px]/cart:px-3.5 [@media(min-height:760px)]:space-y-2.5 [@media(min-height:760px)]:pt-3 [@media(min-height:760px)]:pb-[max(0.875rem,env(safe-area-inset-bottom,0px))]"
          >
            {drawerSaleGate.blocked && drawerGateCopy ? (
              <div
                data-testid="pos-checkout-drawer-blocked"
                role="alert"
                className="erp-type-helper-text space-y-1.5 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[var(--status-danger-fg)] [@media(max-height:759px)]:flex [@media(max-height:759px)]:flex-wrap [@media(max-height:759px)]:items-center [@media(max-height:759px)]:justify-between [@media(max-height:759px)]:gap-1.5 [@media(max-height:759px)]:space-y-0 [@media(min-height:760px)]:py-2"
              >
                <p className="flex min-w-0 items-center gap-1.5 font-semibold">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate [@media(min-height:760px)]:whitespace-normal">
                    {drawerGateCopy.title}
                  </span>
                </p>
                <p className="hidden leading-snug opacity-95 [@media(min-height:760px)]:block">
                  {drawerGateCopy.description}
                </p>
                {drawerGateCopy.actionLabel && drawerGateCopy.onAction ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="pos-checkout-open-drawer-btn"
                    onClick={drawerGateCopy.onAction}
                    className="erp-type-label h-6.5 min-h-[max(1.5rem,var(--target-size))] shrink-0 gap-1 border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-2.5 text-[var(--text-primary)] [@media(min-height:760px)]:h-7"
                  >
                    <Banknote
                      className="size-3.5 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>{drawerGateCopy.actionLabel}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div
              data-testid="pos-grand-total-display"
              className="flex items-baseline justify-between gap-2 tabular-nums"
            >
              <span className="erp-type-body shrink-0 font-medium text-[var(--text-secondary)]">
                {t("table.grandTotal")}
              </span>
              {renderGrandTotalAmount(true)}
            </div>
            <Button
              type="submit"
              data-testid="pos-complete-checkout-btn"
              className="erp-touch-primary min-h-10 w-full rounded-[var(--radius-button)]"
              disabled={isCheckoutDisabled}
            >
              {checkoutMutation.isPending ? t("pos.processing") : t("pos.completeCheckout")}
            </Button>
          </div>
        ) : null}
      </Card>
    </form>
  );

  return (
    <div
      className={
        isTwoPane ? "min-w-0 space-y-2" : "pos-portrait-pad min-w-0 space-y-2 overflow-x-hidden"
      }
    >
      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("pos.posErrorTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("pos.posUpdateTitle")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      {/* Unified Compact Counter Session, Customer & Actions Context Bar */}
      {(() => {
        const activeCashSession = occupancy.ownSession;
        const pendingHandover = occupancy.pendingHandover;
        const primaryOther = occupancy.primaryOtherSession;

        return (
          <section
            aria-label={t("pos.counterSessionLabel")}
            data-testid="pos-cash-session-banner"
            className="erp-surface-card erp-type-table-cell flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-[var(--radius-md)] px-2.5 py-1"
          >
            {/* Left: Drawer Status + Direct Session Action */}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {posPinActive ? (
                <>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {session?.user.fullName ?? t("table.cashier")}
                  </span>
                  <StatusBadge status="POS_PIN" label={t("status.POS_PIN")} />
                </>
              ) : null}

              {activeCashSession ? (
                <span className="erp-type-label inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[var(--status-success-fg)]">
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-[var(--status-success-fg)]"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    <span className="font-mono">{activeCashSession.sessionNumber}</span> ·{" "}
                    {activeCashSession.cashDrawerName}
                  </span>
                </span>
              ) : occupancy.state === "OCCUPIED_NO_FREE_DRAWER" && primaryOther ? (
                <span
                  data-testid="pos-drawer-occupied-badge"
                  title={t("pos.askCashierToHandover", {
                    cashierName: primaryOther.cashierName,
                  })}
                  className="erp-type-label inline-flex max-w-full min-w-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[var(--status-danger-fg)]"
                >
                  <span className="shrink-0 font-mono">{primaryOther.cashDrawerCode}</span>
                  <span className="min-w-0 truncate">
                    {t("pos.drawerOpenBy", {
                      cashierName: primaryOther.cashierName,
                    })}{" "}
                    <span className="font-mono">({primaryOther.sessionNumber})</span>
                  </span>
                </span>
              ) : occupancy.state === "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER" && primaryOther ? (
                <span
                  data-testid="pos-drawer-partial-badge"
                  title={`${primaryOther.cashDrawerCode} ${t("pos.drawerOpenBy", { cashierName: primaryOther.cashierName })}`}
                  className="erp-type-label inline-flex max-w-full min-w-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-2 py-0.5 text-[var(--status-info-fg)]"
                >
                  <span className="shrink-0 font-mono">{primaryOther.cashDrawerCode}</span>
                  <span className="truncate">
                    ·{" "}
                    {t(
                      occupancy.freeDrawerCount === 1
                        ? "pos.freeDrawerSingular"
                        : "pos.freeDrawerPlural",
                      { count: occupancy.freeDrawerCount },
                    )}
                  </span>
                </span>
              ) : (
                <span
                  title={
                    pendingHandover
                      ? `${t("cash.pendingHandoverTitle")} (${pendingHandover.sessionNumber} · ${pendingHandover.cashierName})`
                      : t("cash.drawerClosedBanner")
                  }
                  className="erp-type-label inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[var(--status-warning-fg)]"
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-[var(--status-warning-fg)]"
                    aria-hidden="true"
                  />
                  {pendingHandover ? t("cash.pendingHandoverTitle") : t("pos.drawerClosedShort")}
                </span>
              )}

              {activeCashSession && canOperateCashSession ? (
                <>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="pos-cash-movement-trigger"
                    aria-label={t("cash.cashMovementButton")}
                    title={t("cash.cashMovementButton")}
                    onClick={() => setMovementCashDialog(true)}
                    className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2"
                  >
                    <Plus className="size-3" aria-hidden="true" />
                    <span>{t("pos.cashMovementShort")}</span>
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="pos-cash-close-trigger"
                    aria-label={t("cash.closeHandoverButton")}
                    title={t("cash.closeHandoverButton")}
                    onClick={() => setCloseCashDialog(true)}
                    className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2"
                  >
                    <Clock className="size-3" aria-hidden="true" />
                    <span>{t("pos.closeHandoverShort")}</span>
                  </Button>
                </>
              ) : occupancy.state === "OCCUPIED_NO_FREE_DRAWER" ? (
                canInspectAllSessions ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="pos-manage-open-sessions-trigger"
                    onClick={() => router.push("/admin/cash?tab=sessions")}
                    className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2"
                  >
                    <Banknote className="size-3.5" aria-hidden="true" />
                    <span>{t("cash.manageOpenSessionsButton")}</span>
                  </Button>
                ) : canOperateCashSession ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="pos-view-drawer-status-trigger"
                    onClick={() => router.push("/admin/cash")}
                    className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2"
                  >
                    <Banknote className="size-3.5" aria-hidden="true" />
                    <span>{t("cash.viewCashDrawerButton")}</span>
                  </Button>
                ) : null
              ) : canOperateCashSession ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-testid="pos-cash-open-trigger"
                  aria-label={t("cash.openSessionButton")}
                  title={t("cash.openSessionButton")}
                  onClick={() => setOpenCashDialog(true)}
                  className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2.5"
                >
                  <Banknote
                    className="size-3.5 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{t("pos.openSessionShort")}</span>
                </Button>
              ) : null}
            </div>

            {/* Right: Branch (if multi-branch) + Compact Customer Picker + Staff Switch */}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {showBranchSelector ? (
                <div className="flex min-w-[120px] max-w-[170px] items-center">
                  <Label htmlFor="pos-branch" className="sr-only">
                    {t("table.branch")}
                  </Label>
                  <Select
                    id="pos-branch"
                    value={effectiveBranchId}
                    containerClassName="min-w-0 flex-1"
                    className="erp-type-table-cell h-7 min-h-[max(1.75rem,var(--target-size))] py-0"
                    onChange={(event) => setBranchId(event.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <div className="flex min-w-[120px] max-w-[220px] items-center">
                <Label htmlFor="pos-customer" className="sr-only">
                  {t("table.customer")}
                </Label>
                <div className="min-w-0 flex-1">
                  <PosCustomerPicker
                    selectedCustomerId={effectiveCustomerId}
                    selectedCustomer={selectedCustomer}
                    initialCustomers={customers}
                    currency={currency}
                    currencyScale={currencyScale}
                    onSelect={(cust) => {
                      setCustomerId(cust.id);
                      setPickedCustomer(cust);
                    }}
                  />
                </div>
              </div>

              {selectedCustomer && !selectedCustomer.isWalkIn ? (
                <p className="erp-surface-subtle erp-type-label inline-flex max-w-full min-w-0 items-center truncate rounded-[var(--radius-pill)] px-2 py-0.5 font-medium text-[var(--text-secondary)] sm:max-w-[240px]">
                  {posLoyaltyQuery.data?.programActive
                    ? t("pos.loyaltyBalanceCue", {
                        points: posLoyaltyQuery.data.currentBalance,
                        maxPercent: posLoyaltyQuery.data.maxRedeemPercent,
                      })
                    : t("pos.partialCreditAllowed")}
                </p>
              ) : null}

              {posPinActive || boundTerminal ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={isSwitchingStaff}
                  data-testid="pos-switch-staff-button"
                  onClick={() => {
                    setIsSwitchingStaff(true);
                    void logout().finally(() => {
                      router.replace("/counter");
                    });
                  }}
                  className="h-7 min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 text-[var(--accent-interactive)]"
                >
                  <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                  <span>{t("counter.switchStaffButton")}</span>
                </Button>
              ) : null}
            </div>
          </section>
        );
      })()}

      {drawerSaleGate.blocked && drawerGateCopy ? (
        <Alert
          variant="destructive"
          role="alert"
          data-testid="pos-drawer-closed-alert"
          className="flex flex-col items-start gap-2 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:py-2"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <AlertTitle className="erp-type-body-strong flex items-center gap-1.5 text-inherit">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{drawerGateCopy.title}</span>
            </AlertTitle>
            <AlertDescription className="erp-type-helper-text text-inherit">
              {drawerGateCopy.description}
            </AlertDescription>
          </div>
          {drawerGateCopy.actionLabel && drawerGateCopy.onAction ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="pos-drawer-closed-alert-action"
              onClick={drawerGateCopy.onAction}
              className="h-7 min-h-[max(1.75rem,var(--target-size))] shrink-0 gap-1.5 border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-2.5 text-[var(--text-primary)] sm:h-8 sm:px-3"
            >
              <Banknote className="size-3.5 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>{drawerGateCopy.actionLabel}</span>
            </Button>
          ) : null}
        </Alert>
      ) : null}

      {canReadInventory && branchStockQuery.isError ? (
        <Alert
          variant="destructive"
          role="alert"
          data-testid="pos-stock-error-alert"
          className="flex flex-col items-start gap-2 py-1.5 sm:flex-row sm:items-center sm:justify-between sm:py-2"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <AlertTitle className="erp-type-body-strong flex items-center gap-1.5 text-inherit">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("pos.stockLoadErrorTitle")}</span>
            </AlertTitle>
            <AlertDescription className="erp-type-helper-text text-inherit">
              {t("pos.stockLoadErrorDesc")}
            </AlertDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="pos-stock-retry-btn"
            disabled={branchStockQuery.isFetching}
            onClick={() => void branchStockQuery.refetch()}
            className="h-8 min-h-[max(2rem,var(--target-size))] shrink-0 border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-3 text-[var(--text-primary)]"
          >
            {t("actions.retry")}
          </Button>
        </Alert>
      ) : null}

      <div
        ref={workspaceRef}
        data-testid="pos-workspace"
        className={
          isTwoPane
            ? "pos-workspace grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] xl:grid-cols-[minmax(0,1.68fr)_minmax(360px,1fr)] wide:grid-cols-[minmax(0,1.85fr)_minmax(380px,440px)]"
            : "min-w-0 space-y-3"
        }
      >
        {/* Left Pane (>= 768px & height >= 600px) / Full-Width Catalog (Mobile & Short Viewports) */}
        <div className={isTwoPane ? "h-full min-h-0 min-w-0" : "min-w-0"}>
          {canReadProducts ? (
            <Card
              variant="worklist"
              className={
                isTwoPane
                  ? "erp-cq-host flex h-full min-h-0 min-w-0 flex-col"
                  : "erp-cq-host flex min-w-0 flex-col"
              }
            >
              <div className="min-w-0 shrink-0 space-y-1.5 border-b border-[var(--border-subtle)] px-2.5 py-2">
                <h2 className="sr-only">{t("pos.quickPickGrid")}</h2>

                <search
                  aria-label={t("pos.searchProductsPlaceholder")}
                  className="flex min-w-0 items-center gap-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <label htmlFor="pos-catalog-search" className="sr-only">
                      {t("pos.searchProductsPlaceholder")}
                    </label>
                    <SearchInput
                      id="pos-catalog-search"
                      value={catalogSearch}
                      onChange={(event) => setCatalogSearch(event.target.value)}
                      onClear={() => setCatalogSearch("")}
                      className="min-h-[max(2rem,var(--target-size))]"
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && catalogSearch.trim().length > 0) {
                          event.preventDefault();
                          event.stopPropagation();
                          const normalized = catalogSearch.trim().toLowerCase();
                          const exactMatch =
                            filteredCatalog.find(
                              (p) =>
                                p.sku.toLowerCase() === normalized ||
                                (p.barcode?.toLowerCase() ?? "") === normalized,
                            ) ?? (filteredCatalog.length === 1 ? filteredCatalog[0] : undefined);
                          if (exactMatch) {
                            const pickRes = handleQuickPickProduct(exactMatch);
                            if (pickRes.action === "added" || pickRes.action === "incremented") {
                              setCatalogSearch("");
                            }
                            return;
                          }
                          void handleBarcodeLookup(catalogSearch.trim());
                        }
                      }}
                      placeholder={t("pos.searchProductsPlaceholder")}
                    />
                  </div>
                  <span
                    aria-label={t("pos.quickPickGrid")}
                    className="erp-surface-subtle erp-type-caption hidden shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 font-medium text-[var(--text-secondary)] tabular-nums sm:inline-flex"
                  >
                    {filteredCatalog.length}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={t("pos.scanBarcodeButton")}
                    title={t("pos.scanBarcodeButton")}
                    onClick={() => {
                      setScannerTargetCartKey(null);
                      setBarcodeScannerOpen(true);
                    }}
                    className="h-8 min-h-[max(2rem,var(--target-size))] shrink-0 gap-1 px-2.5"
                    data-testid="pos-scan-barcode-btn"
                  >
                    <ScanBarcode className="size-3.5" aria-hidden="true" />
                    <span>{t("actions.scan")}</span>
                  </Button>
                </search>

                {categories.length > 0 ? (
                  <div
                    role="group"
                    aria-label={t("table.category")}
                    className="flex max-w-full min-w-0 flex-nowrap gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible"
                  >
                    <button
                      type="button"
                      aria-pressed={selectedCategoryId === "ALL"}
                      onClick={() => setSelectedCategoryId("ALL")}
                      className="erp-chip shrink-0 px-2.5 py-0.5 whitespace-nowrap"
                    >
                      {t("pos.allCategories")}
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={selectedCategoryId === cat.id}
                        onClick={() => setSelectedCategoryId(cat.id)}
                        className="erp-chip shrink-0 px-2.5 py-0.5 whitespace-nowrap"
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div
                className={
                  isTwoPane
                    ? "min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-2.5"
                    : "min-w-0 bg-[var(--bg-canvas)] p-2.5"
                }
              >
                {filteredCatalog.length === 0 ? (
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    description={t("emptyStates.tryDifferentFilter")}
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
                        ? formatBaseQuantity(
                            toDecimal(stockRow.quantityOnHand).minus(
                              toDecimal(stockRow.reservedQuantity),
                            ),
                          )
                        : stockReady
                          ? "0"
                          : null;
                      const availableDisplay = availableRaw
                        ? formatQuantityDisplay(availableRaw, quantityScale)
                        : null;
                      const isOutOfStock = availableRaw
                        ? compareDecimal(availableRaw, "0") <= 0
                        : false;
                      const isLowStock = Boolean(stockRow?.isLowStock) && !isOutOfStock;
                      const defaultSale = resolveDefaultSaleUnit(prod, currencyScale);
                      const stockUnitCode = stockRow?.baseUnitCode ?? prod.baseUnitCode;
                      const formattedPriceNumber = formatMoneyDisplay(
                        defaultSale.unitPrice,
                        currencyScale,
                        "",
                      );

                      return (
                        <button
                          key={prod.id}
                          type="button"
                          data-sku={prod.sku}
                          aria-disabled={isOutOfStock || undefined}
                          title={
                            isOutOfStock
                              ? `${prod.sku} — ${label.combined} (${t("common.outOfStockLower")})`
                              : `${prod.sku} — ${label.combined}`
                          }
                          onClick={() => handleQuickPickProduct(prod)}
                          className={`@container/tile group flex min-h-[78px] max-w-full min-w-0 flex-col justify-between rounded-[var(--radius-md)] border px-2.5 py-2 text-start transition-[border-color,background-color,box-shadow,transform] duration-150 ease-out motion-reduce:transition-none @[185px]/tile:min-h-[84px] @[185px]/tile:px-3 @[185px]/tile:py-2.5 ${
                            isOutOfStock
                              ? "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60"
                              : isInCart
                                ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]/55 shadow-[0_0_0_1px_var(--accent-primary)] active:scale-[0.985]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xs hover:border-[var(--border-strong)] hover:shadow-sm active:scale-[0.985]"
                          }`}
                        >
                          <div className="flex min-w-0 items-start justify-between gap-1.5 @[185px]/tile:gap-2">
                            <p
                              className={`font-myanmar erp-type-table-cell line-clamp-2 font-semibold break-words ${
                                isOutOfStock
                                  ? "text-[var(--text-secondary)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              {label.primary}
                            </p>
                            {isInCart ? (
                              <span
                                data-testid={`pos-incart-pill-${prod.id}`}
                                title={`${t("pos.inCartBadge")} (${inCartQtyDisplay})`}
                                className="erp-type-label inline-flex h-[18px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1.5 leading-none text-[var(--accent-primary-ink)] tabular-nums"
                              >
                                ×{inCartQtyDisplay}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-2 flex min-w-0 flex-col gap-1 @[185px]/tile:mt-2.5 @[185px]/tile:gap-1.5">
                            <div className="flex min-w-0 items-baseline gap-0.5 font-sans leading-none @[185px]/tile:gap-1">
                              <span
                                className={`erp-type-body-strong shrink-0 leading-none font-semibold tabular-nums ${
                                  isOutOfStock
                                    ? "text-[var(--text-muted)]"
                                    : "text-[var(--text-primary)]"
                                }`}
                              >
                                {formattedPriceNumber}
                              </span>
                              <span className="erp-type-caption truncate text-[var(--text-muted)]">
                                {currency} / {defaultSale.unitCode}
                              </span>
                            </div>

                            {availableDisplay !== null ? (
                              <div
                                title={
                                  isOutOfStock
                                    ? `${t("pos.stockOutCue")} · ${availableDisplay} ${stockUnitCode}`
                                    : isLowStock
                                      ? `${t("pos.stockLowCue")} · ${availableDisplay} ${stockUnitCode}`
                                      : `${availableDisplay} ${stockUnitCode}`
                                }
                                className="erp-type-caption flex min-w-0 items-center gap-1 font-medium tabular-nums @[185px]/tile:gap-1.5"
                              >
                                <span
                                  className={`size-[6px] shrink-0 rounded-full ${
                                    isOutOfStock
                                      ? "bg-[var(--status-danger-fg)]"
                                      : isLowStock
                                        ? "bg-[var(--status-warning-fg)]"
                                        : "bg-[var(--status-success-fg)]"
                                  }`}
                                  aria-hidden="true"
                                />
                                <span
                                  className={`truncate ${
                                    isOutOfStock
                                      ? "text-[var(--status-danger-fg)]"
                                      : isLowStock
                                        ? "text-[var(--status-warning-fg)]"
                                        : "text-[var(--text-muted)]"
                                  }`}
                                >
                                  {isOutOfStock
                                    ? `${t("pos.stockOutCue")} · ${availableDisplay} ${stockUnitCode}`
                                    : isLowStock
                                      ? `${t("pos.stockLowCue")} · ${availableDisplay} ${stockUnitCode}`
                                      : `${availableDisplay} ${stockUnitCode}`}
                                </span>
                              </div>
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

        {isTwoPane ? checkoutDockForm : null}
      </div>

      {/* Portrait Tablet / Mobile Floating Cart Summary Bar + Full-Height Cart Sheet */}
      {!isTwoPane ? (
        <>
          {!effectiveCartSheetOpen ? (
            <div className="pos-floating-bar pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center">
              <button
                ref={mobileCheckoutPillRef}
                type="button"
                data-testid="pos-mobile-checkout-pill"
                onClick={() => setCartSheetOpen(true)}
                className="erp-mist-floating erp-type-table-cell pointer-events-auto flex min-h-[48px] w-full max-w-md items-center justify-between gap-3 rounded-[var(--radius-pill)] px-4 py-2.5 active:scale-[0.99]"
              >
                <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)] tabular-nums">
                  <ShoppingCart
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{cartItemCountLabel}</span>
                </span>
                <span className="erp-type-body-strong flex items-center gap-2 font-bold text-[var(--accent-interactive)] tabular-nums">
                  <span>
                    {totalsState === "calculated" && effectivePreview
                      ? formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, currency)
                      : totalsState === "empty"
                        ? formatMoneyDisplay("0", currencyScale, currency)
                        : totalsState === "calculating"
                          ? effectivePreview
                            ? formatMoneyDisplay(
                                effectivePreview.grandTotal,
                                currencyScale,
                                currency,
                              )
                            : t("pos.calculating")
                          : totalsState === "stale"
                            ? t("pos.totalsOutdated")
                            : t("pos.totalsNotCalculated")}
                  </span>
                  <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-3 py-1 font-semibold text-[var(--accent-primary-ink)]">
                    {t("pos.openCartAction")}
                  </span>
                </span>
              </button>
            </div>
          ) : null}

          <PosCartSheet
            open={effectiveCartSheetOpen}
            onClose={() => {
              restoreMobilePillFocusRef.current = true;
              setCartSheetOpen(false);
              setMobileSheetTab("cart");
            }}
            title={mobileSheetTab === "pay" ? t("pos.checkoutStepTitle") : t("pos.activeCart")}
            itemCountLabel={cartItemCountLabel}
            closeLabel={t("pos.closeCartSheet")}
          >
            {feedbackError ? (
              <Alert variant="destructive" className="mb-3 shrink-0">
                <AlertTitle>{t("pos.posErrorTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}
            {checkoutDockForm}
          </PosCartSheet>
        </>
      ) : null}

      {/* Manager Override Modal */}
      <ModalDialog
        open={overrideModalOpen}
        onClose={() => {
          setOverrideModalOpen(false);
          setOverrideError(null);
        }}
        title={t("pos.overrideModalTitle")}
        description={t("pos.overrideModalDesc")}
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setOverrideError(null);
            overrideMutation.mutate();
          }}
        >
          {overrideError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("pos.overrideFailedTitle")}</AlertTitle>
              <AlertDescription>{overrideError}</AlertDescription>
            </Alert>
          ) : null}
          <div
            role="group"
            aria-label={t("pos.overrideAuthMethodLabel")}
            className="erp-segmented grid grid-cols-2 gap-1"
          >
            <button
              type="button"
              aria-pressed={overrideAuthMode === "PIN"}
              onClick={() => setOverrideAuthMode("PIN")}
              className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 transition-colors"
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              <span>{t("pos.overrideMethodPin")}</span>
            </button>
            <button
              type="button"
              aria-pressed={overrideAuthMode === "PASSWORD"}
              onClick={() => setOverrideAuthMode("PASSWORD")}
              className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 transition-colors"
            >
              <span>{t("pos.overrideMethodPassword")}</span>
            </button>
          </div>

          <div className="space-y-1">
            <Label htmlFor="override-reason">{t("pos.overrideReasonLabel")}</Label>
            <Input
              id="override-reason"
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
              placeholder={t("pos.overrideReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
            />
          </div>

          {overrideAuthMode === "PIN" ? (
            <>
              {(discountApproversQuery.data ?? []).length === 0 &&
              !discountApproversQuery.isLoading ? (
                <Alert variant="destructive">
                  <AlertTitle>{t("cash.managerApprovalTitle")}</AlertTitle>
                  <AlertDescription>{t("cash.noEligibleApproversWarning")}</AlertDescription>
                </Alert>
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="override-approver-select">{t("cash.managerSelectLabel")}</Label>
                <Select
                  id="override-approver-select"
                  value={
                    approverMembershipId || discountApproversQuery.data?.[0]?.membershipId || ""
                  }
                  onChange={(event) => setApproverMembershipId(event.target.value)}
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  {(discountApproversQuery.data ?? []).map((approver) => (
                    <option key={approver.membershipId} value={approver.membershipId}>
                      {approver.displayName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="override-approver-pin">{t("cash.managerPinLabel")}</Label>
                <Input
                  id="override-approver-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  minLength={6}
                  maxLength={8}
                  value={approverPin}
                  onChange={(event) =>
                    setApproverPin(event.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                  placeholder={t("counter.pinDigitsPlaceholder")}
                  className="min-h-[max(2rem,var(--target-size))] font-mono"
                  required
                />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <Label htmlFor="approver-email">{t("pos.approverEmailLabel")}</Label>
                <Input
                  id="approver-email"
                  type="email"
                  value={approverEmail}
                  onChange={(event) => setApproverEmail(event.target.value)}
                  placeholder={t("pos.approverEmailPlaceholder")}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="approver-password">{t("pos.approverPasswordLabel")}</Label>
                <Input
                  id="approver-password"
                  type="password"
                  value={approverPassword}
                  onChange={(event) => setApproverPassword(event.target.value)}
                  placeholder={t("pos.approverPasswordLabel")}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOverrideModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={overrideMutation.isPending}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {overrideMutation.isPending
                ? t("pos.authorizingOverride")
                : t("pos.authorizeOverrideButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <CashSessionOpenDialog
        open={openCashDialog}
        branchId={effectiveBranchId}
        fixedDrawerId={session?.cashDrawerId ?? null}
        initialPendingHandover={currentCashSessionQuery.data?.pendingHandover ?? null}
        onClose={() => setOpenCashDialog(false)}
        onOpened={(opened) => {
          setOpenCashDialog(false);
          pushToast({
            title: t("pos.openedCashSessionToast", {
              sessionNumber: opened.sessionNumber,
            }),
            variant: "success",
          });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
          void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
          void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
        }}
      />

      <CashSessionCloseDialog
        open={closeCashDialog}
        sessionId={currentCashSessionQuery.data?.session?.id ?? null}
        onClose={() => setCloseCashDialog(false)}
        onClosed={(closed) => {
          setCloseCashDialog(false);
          pushToast({
            title: t("cash.closedSessionToast", {
              sessionNumber: closed.sessionNumber,
            }),
            variant: "success",
          });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
          void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
          void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
        }}
      />

      <CashMovementDialog
        open={movementCashDialog}
        sessionId={currentCashSessionQuery.data?.session?.id ?? null}
        branchId={effectiveBranchId}
        onClose={() => setMovementCashDialog(false)}
        onRecorded={() => {
          setMovementCashDialog(false);
          pushToast({ title: t("pos.cashMovementRecordedToast"), variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-sessions"] });
          void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
          void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
        }}
      />

      <InvoicePrintDialog
        invoiceId={printInvoiceId}
        open={Boolean(printInvoiceId)}
        onClose={() => setPrintInvoiceId(null)}
      />

      <BarcodeScannerModal
        open={barcodeScannerOpen}
        onClose={() => {
          setBarcodeScannerOpen(false);
          setScannerTargetCartKey(null);
        }}
        mode="pos"
        onScan={(code) => handleBarcodeLookup(code, scannerTargetCartKey)}
      />

      <PosBarcodePickerModal
        open={Boolean(barcodePickerState)}
        queryCode={barcodePickerState?.code ?? ""}
        matches={barcodePickerState?.matches ?? []}
        currency={currency}
        currencyScale={currencyScale}
        quantityScale={quantityScale}
        onOutOfStockSelect={(match) => {
          rememberLookupProduct(match);
          notifyOutOfStock(match);
        }}
        onSelect={(match) => {
          rememberLookupProduct(match);
          const pickRes = handleQuickPickProduct(match);
          if (
            pickRes.action === "blocked_out_of_stock" ||
            pickRes.action === "blocked_stock_limit"
          ) {
            return;
          }
          setBarcodePickerState(null);
          setCatalogSearch("");
          pushToast({
            title: t("pos.barcodeAddedToast", {
              sku: match.sku,
              name: match.name,
            }),
            variant: "info",
          });
        }}
        onClose={() => setBarcodePickerState(null)}
      />

      <ManagerApprovalModal
        open={Boolean(creditLimitModal)}
        onClose={() => setCreditLimitModal(null)}
        action="CREDIT_LIMIT_OVERRIDE"
        branchId={effectiveBranchId}
        binding={
          creditLimitModal
            ? {
                customerId: creditLimitModal.customerId,
                projectedTotalAr: creditLimitModal.projectedTotalAr,
              }
            : {}
        }
        title={t("pos.creditLimitModalTitle")}
        description={
          creditLimitModal
            ? t("pos.creditLimitModalDesc", {
                customerName: creditLimitModal.customerName,
                projectedAr: formatMoneyDisplay(
                  creditLimitModal.projectedTotalAr,
                  currencyScale,
                  currency,
                ),
                creditLimit: formatMoneyDisplay(
                  creditLimitModal.creditLimit,
                  currencyScale,
                  currency,
                ),
              })
            : ""
        }
        onApproved={(approval) => {
          setCreditLimitModal(null);
          checkoutMutation.mutate(approval.approvalToken);
        }}
      />
    </div>
  );
}
