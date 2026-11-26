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
  ArchiveRestore,
  ArrowLeftRight,
  Banknote,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  CreditCard,
  KeyRound,
  Minus,
  PauseCircle,
  Plus,
  ShoppingCart,
  Smartphone,
  Trash2,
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
import { EmptyState, PageHeader, StatusBadge } from "@/components/erp-ui";
import { InvoicePrintDialog } from "@/components/invoice-print-dialog";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { PosCartSheet } from "@/components/ui/pos-cart-sheet";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { CashMovementDialog } from "@/features/cash/cash-movement-dialog";
import { CashSessionCloseDialog } from "@/features/cash/cash-session-close-dialog";
import { CashSessionOpenDialog } from "@/features/cash/cash-session-open-dialog";
import { validatePosPinInput } from "@/features/cash/cash-helpers";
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
  formatCartItemCountLabel,
  nextCheckoutIdempotencyKey,
  resolveDefaultSaleUnit,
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

const POS_TWO_PANE_QUERY = "(min-width: 1024px) and (min-height: 600px)";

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
  const canReadSales = hasPermission("sales.read");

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

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [pickedCustomer, setPickedCustomer] = useState<PosCustomerItem | null>(null);
  const [activeSaleId, setActiveSaleId] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [extraProductsById, setExtraProductsById] = useState<Record<string, ProductLookupItem>>({});
  const [barcodePickerState, setBarcodePickerState] = useState<{
    readonly code: string;
    readonly matches: readonly ProductLookupItem[];
  } | null>(null);
  const [parkedDrawerOpen, setParkedDrawerOpen] = useState(false);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<"cart" | "pay">("cart");
  const [expandedTenderRefs, setExpandedTenderRefs] = useState<Record<string, boolean>>({});
  const [discountOpen, setDiscountOpen] = useState(false);
  const effectiveCartSheetOpen = !isTwoPane && cartSheetOpen;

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
  const [calculatedInputKey, setCalculatedInputKey] = useState<string | null>(null);
  const [isAutoCalculating, setIsAutoCalculating] = useState(false);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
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
    queryFn: async () => {
      const firstPage = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (firstPage.error || !firstPage.data) {
        throw new Error(extractApiErrorMessage(firstPage.error, "Failed to load products."));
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
          throw new Error(extractApiErrorMessage(res.error, "Failed to load products."));
        }
        allItems.push(...res.data.data);
      }
      return allItems;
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
        return [];
      }
      const totalPages = Math.min(firstPage.data.meta.totalPages, 25);
      if (totalPages <= 1) {
        return firstPage.data.data;
      }
      const remainingPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, idx) =>
          apiClient.GET("/api/v1/inventory", {
            params: {
              query: {
                page: idx + 2,
                limit: 100,
                branchId: effectiveBranchId,
                sortOrder: "asc",
              },
            },
          }),
        ),
      );
      const allItems = [...firstPage.data.data];
      for (const res of remainingPages) {
        if (res.data) {
          allItems.push(...res.data.data);
        }
      }
      return allItems;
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
        saleId: activeSaleId,
        invoiceDiscount: normalizedDiscount,
        items: normalizedLines,
      }),
    [activeSaleId, effectiveBranchId, effectiveCustomerId, normalizedDiscount, normalizedLines],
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
          setCalculatedInputKey(sentKey);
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

  const calculateMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveCustomerId || normalizedLines.length === 0) {
        throw new Error("Branch, customer, and at least one product line are required.");
      }
      for (const line of normalizedLines) {
        if (!isValidQuantityInput(line.quantity)) {
          throw new Error("Cart line quantities may contain at most 4 decimal places.");
        }
      }
      const sentKey = calculationInputKey;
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
      return { data, sentKey };
    },
    onSuccess: ({ data, sentKey }) => {
      setPreview(data);
      setCalculatedInputKey(sentKey);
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
          saleId: activeSaleId,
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
      setApproverPassword("");
      setApproverPin("");
      setFeedbackError(null);
      const message = `Discount override authorized by ${data.approvedByName}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
    },
    onError: (err) => {
      setApproverPin("");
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
        saleId: activeSaleId,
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
          saleId: activeSaleId,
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
      const message = `Completed sale ${res.sale.saleNumber} -> Invoice ${
        res.invoice.invoiceNumber ?? res.invoice.id
      } (${formatMoneyDisplay(res.invoice.grandTotal, currencyScale, currency)}).`;
      setFeedbackError(null);
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });

      setPrintInvoiceId(res.invoice.id);

      void queryClient.invalidateQueries({ queryKey: ["parked-sales"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["pos-branch-stock"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["owner-dashboard"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      const candidate = err as Error & { creditLimitExceeded?: CreditLimitExceededDetails };
      if (candidate.creditLimitExceeded && effectiveCustomerId) {
        const custName =
          selectedCustomer?.name ??
          (customersQuery.data ?? []).find((c) => c.id === effectiveCustomerId)?.name ??
          "Customer";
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
    setActiveSaleId(null);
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

  function updateCartLine(key: string, patch: Partial<PosCartRow>): void {
    setCartLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function handleQuickPickProduct(product: (typeof products)[number] | ProductLookupItem): void {
    const { unitId: defaultUnitId, unitPrice: defaultPrice } = resolveDefaultSaleUnit(
      product,
      currencyScale,
    );

    setCartLines((prev) => {
      const emptyPlaceholderIdx = prev.findIndex((row) => !row.productId.trim());
      if (emptyPlaceholderIdx >= 0) {
        return prev.map((row, index) =>
          index === emptyPlaceholderIdx
            ? {
                ...row,
                productId: product.id,
                unitId: defaultUnitId,
                quantity: "1",
                actualUnitPrice: defaultPrice,
              }
            : row,
        );
      }

      const existingIdx = prev.findIndex(
        (row) =>
          row.productId === product.id && (row.unitId || product.baseUnitId) === defaultUnitId,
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
          unitId: defaultUnitId,
          quantity: "1",
          actualUnitPrice: defaultPrice,
        },
      ];
    });
  }

  function rememberLookupProduct(match: ProductLookupItem): void {
    setExtraProductsById((prev) => ({ ...prev, [match.id]: match }));
  }

  async function handleBarcodeLookup(rawCode: string): Promise<void> {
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
      pushToast({
        title: extractApiErrorMessage(error, `Barcode lookup failed for "${code}".`),
        variant: "warning",
      });
      return;
    }

    if (data.matches.length === 0) {
      pushToast({ title: `No product matched "${code}".`, variant: "warning" });
      return;
    }

    if (data.matches.length === 1) {
      const onlyMatch = data.matches[0]!;
      rememberLookupProduct(onlyMatch);
      handleQuickPickProduct(onlyMatch);
      setCatalogSearch("");
      pushToast({ title: `Added ${onlyMatch.sku} — ${onlyMatch.name}`, variant: "info" });
      return;
    }

    setBarcodePickerState({ code, matches: data.matches });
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
      !barcodePickerState,
    onScan: (code) => {
      void handleBarcodeLookup(code);
    },
  });

  function handleLoadParkedSale(sale: NonNullable<typeof parkedSalesQuery.data>[number]): void {
    checkoutIdempotencyRef.current = null;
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
    setCalculatedInputKey(null);
    setExpandedTenderRefs({});
    setMobileSheetTab("cart");
    setParkedDrawerOpen(false);
    if (!isTwoPane) {
      setCartSheetOpen(true);
    }
    const message = `Loaded parked cart ${sale.saleNumber}.`;
    setFeedbackSuccess(message);
    pushToast({ title: message, variant: "info" });
  }

  function handleCheckoutSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    checkoutMutation.mutate(undefined);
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
    isCalculating: calculateMutation.isPending || isAutoCalculating,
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
    t.pos.cartItemSingular,
    t.pos.cartItemsSuffix,
  );

  const goToPayStep = () => {
    setMobileSheetTab("pay");
    window.requestAnimationFrame(() => backToCartRef.current?.focus());
  };

  const goToCartStep = () => {
    setMobileSheetTab("cart");
    window.requestAnimationFrame(() => continueRef.current?.focus());
  };

  const renderGrandTotalAmount = (withStatus: boolean) =>
    totalsState === "calculated" && effectivePreview ? (
      <span className="font-mono text-lg font-bold whitespace-nowrap text-[var(--accent-interactive)] tabular-nums sm:text-xl">
        {formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, currency)}
      </span>
    ) : totalsState === "empty" ? (
      <span className="font-mono text-lg font-bold whitespace-nowrap text-[var(--text-muted)] tabular-nums sm:text-xl">
        {formatMoneyDisplay("0", currencyScale, currency)}
      </span>
    ) : (
      <span className="flex items-center gap-1.5">
        <span className="font-mono text-lg font-bold whitespace-nowrap text-[var(--text-muted)] tabular-nums opacity-70 sm:text-xl">
          {effectivePreview
            ? formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, currency)
            : "—"}
        </span>
        {withStatus ? (
          <span
            data-testid="pos-totals-status"
            className={`rounded-[var(--radius-pill)] border px-2 py-0.5 text-[10px] font-semibold ${
              totalsState === "calculating"
                ? "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
            }`}
          >
            {totalsState === "calculating"
              ? t.pos.calculating
              : totalsState === "stale"
                ? t.pos.totalsOutdated
                : t.pos.totalsNotCalculated}
          </span>
        ) : null}
      </span>
    );

  const checkoutDockForm = (
    <form
      onSubmit={handleCheckoutSubmit}
      id="pos-checkout-dock"
      className="flex h-full min-h-0 min-w-0 flex-col"
    >
      <Card
        variant="worklist"
        className={
          isTwoPane
            ? "flex h-full min-h-0 min-w-0 flex-col"
            : "flex h-full min-h-0 min-w-0 flex-col rounded-none border-0 shadow-none sm:rounded-[var(--radius-card)]"
        }
      >
        {/* Zone A — Register Header: full title & count in 2-pane mode; step controls inside PosCartSheet */}
        {isTwoPane ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                {t.pos.activeCart}
              </h2>
              <span className="erp-surface-subtle rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                {cartItemCountLabel}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 max-w-full shrink-0 gap-1 px-2.5 text-xs"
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
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t.actions.addLine}</span>
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
            {mobileSheetTab === "cart" ? (
              <>
                <span aria-hidden="true" />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 max-w-full shrink-0 gap-1 px-2.5 text-xs"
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
                  <Plus className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.actions.addLine}</span>
                </Button>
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
                  className="h-8 gap-1 px-2 text-xs font-semibold"
                >
                  <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t.pos.backToCart}</span>
                </Button>
                <span className="erp-surface-subtle shrink-0 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                  {cartItemCountLabel}
                </span>
              </>
            )}
          </div>
        )}

        {/* Zone B — Dedicated Scrollable Cart Items Region (preserved with hidden on Pay step) */}
        <div
          ref={cartScrollContainerRef}
          data-testid="pos-cart-scroll-body"
          role="region"
          aria-label={t.pos.activeCart}
          hidden={!isTwoPane && mobileSheetTab !== "cart"}
          className="pos-register-items min-w-0 space-y-1.5 p-2.5"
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

            return (
              <div
                key={row.key}
                data-testid={`pos-cart-line-${index}`}
                className="erp-surface-subtle min-w-0 scroll-my-2 space-y-1.5 rounded-[var(--radius-md)] p-2"
              >
                {isSelected && prod && bilingual ? (
                  <>
                    {/* Row 1: Complete Bilingual Product Name + SKU Meta + Line Total + Remove */}
                    <div className="flex min-w-0 items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs leading-snug font-semibold break-words text-[var(--text-primary)]">
                          {bilingual.primary}
                        </p>
                        {bilingual.secondary ? (
                          <p className="font-myanmar mt-0.5 text-[11px] leading-relaxed break-words text-[var(--text-secondary)]">
                            {bilingual.secondary}
                          </p>
                        ) : null}
                        <p className="mt-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)]">
                          {prod.sku}
                        </p>
                      </div>
                      {matchedPreviewLine ? (
                        <span className="shrink-0 font-mono text-xs font-bold whitespace-nowrap text-[var(--text-primary)] tabular-nums">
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

                    {/* Row 2: Inline Unit Selector + Selling Price Area + Tactile Quantity Stepper */}
                    <div className="grid min-w-0 grid-cols-[minmax(0,0.9fr)_minmax(0,1.05fr)_auto] items-center gap-1.5 pt-0.5 sm:flex sm:flex-wrap sm:justify-between">
                      {/* Unit Select (product base unit + configured conversions only) */}
                      <Select
                        id={`pos-unit-${row.key}`}
                        aria-label={`${t.pos.unitLabel} #${index + 1}`}
                        value={effectiveUnitId}
                        containerClassName="min-w-0 sm:min-w-[4.5rem] sm:max-w-[7.75rem] sm:flex-1 sm:shrink-0"
                        className="h-9 min-h-7 py-0.5 text-xs font-medium sm:h-7"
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
                      >
                        <option value={prod.baseUnitId}>
                          {baseUnitOption?.code ?? prod.baseUnitCode} (1x)
                        </option>
                        {(prod.unitConversions ?? []).map((conv) => (
                          <option key={conv.unitId} value={conv.unitId}>
                            {conv.unitCode} ({formatConversionFactorDisplay(conv.factorToBase)}x)
                          </option>
                        ))}
                      </Select>

                      {/* Selling Price Input Area */}
                      <div className="flex min-w-0 items-center gap-1 sm:min-w-[5.25rem] sm:max-w-[7.5rem] sm:flex-1">
                        <Input
                          id={`pos-price-${row.key}`}
                          aria-label={`${t.pos.unitPrice} #${index + 1}`}
                          inputMode="decimal"
                          value={row.actualUnitPrice}
                          onChange={(event) =>
                            updateCartLine(row.key, { actualUnitPrice: event.target.value })
                          }
                          placeholder={catalogPriceForUnit || "0"}
                          className="h-9 w-full min-w-0 px-2 text-right font-mono text-xs tabular-nums sm:h-7"
                        />
                        {negotiatedPct ? (
                          <span
                            title={`${t.pos.catalogPriceLabel}: ${formatMoneyDisplay(catalogPriceForUnit, currencyScale, currency)}`}
                            className="hidden shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-soft-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-interactive)] tabular-nums sm:inline-flex"
                          >
                            -{negotiatedPct}%
                          </span>
                        ) : null}
                      </div>

                      {/* Tactile Quantity Stepper */}
                      <div className="flex shrink-0 items-center gap-1">
                        <Label htmlFor={`pos-qty-${row.key}`} className="sr-only">
                          {t.pos.qty} #{index + 1}
                        </Label>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9 shrink-0 sm:size-7"
                          aria-label={`Decrease quantity line ${index + 1}`}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, -1) })
                          }
                        >
                          <Minus className="size-3.5 sm:size-3" aria-hidden="true" />
                        </Button>
                        <Input
                          id={`pos-qty-${row.key}`}
                          aria-label={`${t.pos.qty} #${index + 1}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) =>
                            updateCartLine(row.key, { quantity: event.target.value })
                          }
                          className="h-9 w-11 min-w-[2.75rem] px-1 text-center font-mono text-xs tabular-nums sm:h-7 sm:w-12"
                          required
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-9 shrink-0 sm:size-7"
                          aria-label={`Increase quantity line ${index + 1}`}
                          onClick={() =>
                            updateCartLine(row.key, { quantity: stepQuantity(row.quantity, 1) })
                          }
                        >
                          <Plus className="size-3.5 sm:size-3" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Unselected Line Row: Direct Product Dropdown + Stepper */}
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Label htmlFor={`pos-prod-${row.key}`} className="sr-only">
                        {t.pos.cartItemLabel} #{index + 1}
                      </Label>
                      <Select
                        id={`pos-prod-${row.key}`}
                        value=""
                        containerClassName="min-w-0 flex-1"
                        className="h-8 min-h-8 py-1 text-xs"
                        onChange={(event) => {
                          const nextProd = productMap.get(event.target.value);
                          const { unitId: defaultUnitId, unitPrice: defaultPrice } =
                            resolveDefaultSaleUnit(nextProd, currencyScale);
                          updateCartLine(row.key, {
                            productId: event.target.value,
                            unitId: defaultUnitId,
                            actualUnitPrice: defaultPrice,
                          });
                        }}
                      >
                        <option value="">{t.pos.selectProductOption}</option>
                        {products.map((p) => {
                          const defaultSale = resolveDefaultSaleUnit(p, currencyScale);
                          return (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                              {defaultSale.unitPrice} / {defaultSale.unitCode})
                            </option>
                          );
                        })}
                      </Select>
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

                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
                      <span className="min-w-0 text-[11px] text-[var(--text-muted)]">
                        {t.pos.selectProductHint}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <Label htmlFor={`pos-qty-${row.key}`} className="sr-only">
                          {t.pos.qty} #{index + 1}
                        </Label>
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
                          aria-label={`${t.pos.qty} #${index + 1}`}
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(event) =>
                            updateCartLine(row.key, { quantity: event.target.value })
                          }
                          className="h-7 w-14 min-w-[3.25rem] px-1.5 text-center font-mono text-xs tabular-nums"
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
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Sheet-Only Cart Step Footer: Grand Total + Continue to Checkout */}
        {!isTwoPane && mobileSheetTab === "cart" ? (
          <div
            data-testid="pos-cart-step-footer"
            className="pos-register-footer space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {t.pos.grandTotal}
              </span>
              {renderGrandTotalAmount(false)}
            </div>
            <Button
              type="button"
              ref={continueRef}
              data-testid="pos-continue-checkout"
              onClick={goToPayStep}
              className="min-h-[44px] w-full rounded-[var(--radius-pill)] text-sm font-semibold"
            >
              {t.pos.continueToCheckout}
            </Button>
          </div>
        ) : null}

        {/* Zone C — Checkout Summary, Discount/Notes, Stock & Payment Lines */}
        {isTwoPane || mobileSheetTab === "pay" ? (
          <div
            data-testid="pos-checkout-region"
            role="region"
            aria-label={t.pos.inspectorTitle}
            className={
              isTwoPane
                ? "pos-register-checkout min-w-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                : "pos-register-checkout pos-register-checkout--fill min-w-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
            }
          >
            {/* Quick Calculate / Hold Actions */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant={
                  totalsState === "uncalculated" || totalsState === "stale"
                    ? "default"
                    : "secondary"
                }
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

            {totalsState === "uncalculated" ? (
              <p className="text-[11px] text-[var(--status-warning-fg)]">
                {t.pos.totalsPendingHint}
              </p>
            ) : null}

            {/* Progressive Disclosure for Invoice Discount & Sale Notes */}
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

            {normalizedDiscount ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[11px] text-[var(--accent-interactive)]">
                <span className="font-medium">
                  {t.pos.invoiceDiscount}:{" "}
                  {normalizedDiscount.discountType === "PERCENTAGE"
                    ? `${normalizedDiscount.discountValue}%`
                    : formatMoneyDisplay(normalizedDiscount.discountValue, currencyScale, currency)}
                </span>
                {normalizedDiscount.reason ? (
                  <span className="opacity-80">{normalizedDiscount.reason}</span>
                ) : null}
              </div>
            ) : null}

            {effectivePreview ? (
              <div className={isTotalsFresh ? "space-y-1.5" : "space-y-1.5 opacity-70"}>
                <details className="text-[11px] text-[var(--text-secondary)]">
                  <summary className="cursor-pointer font-medium hover:text-[var(--text-primary)]">
                    {t.pos.effectiveDiscount}: {effectivePreview.effectiveDiscountPercent}% (
                    {t.pos.roleCapLabel}: {effectivePreview.callerMaxDiscountPercent}%) ·{" "}
                    {t.pos.catalogSubtotal}:{" "}
                    {formatMoneyDisplay(effectivePreview.catalogSubtotal, currencyScale, currency)}
                  </summary>
                  <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 border-t border-[var(--border-subtle)] pt-1">
                    <div className="flex justify-between">
                      <span>{t.pos.linePriceAdjustments}</span>
                      <span className="font-mono tabular-nums">
                        -
                        {formatMoneyDisplay(
                          effectivePreview.linePriceReductionTotal,
                          currencyScale,
                          currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>{t.pos.invoiceDiscount}</span>
                      <span className="font-mono tabular-nums">
                        -
                        {formatMoneyDisplay(
                          effectivePreview.discountTotal,
                          currencyScale,
                          currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>{t.pos.tax}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoneyDisplay(effectivePreview.taxTotal, currencyScale, currency)}
                      </span>
                    </div>
                  </div>
                </details>

                {effectivePreview.lines.some((l) => !l.hasSufficientStock) ? (
                  <Alert variant="destructive" className="py-1.5">
                    <AlertTitle className="text-xs">{t.pos.insufficientStockTitle}</AlertTitle>
                    <AlertDescription className="text-[11px]">
                      {t.pos.insufficientStockDesc}
                    </AlertDescription>
                  </Alert>
                ) : null}

                {effectivePreview.requiresDiscountOverride ? (
                  <div className="rounded-[var(--radius-control)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2 text-xs text-[var(--status-warning-fg)]">
                    {overrideToken && overrideHash === effectivePreview.cartPayloadHash ? (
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
                className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:gap-1"
              >
                {(["CASH", "MMQR", "KPAY", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"] as const).map(
                  (method) => {
                    const active = activeTargetMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        data-testid={`pos-chip-${method}`}
                        aria-pressed={active}
                        onClick={() => handleSelectQuickPayChip(method)}
                        className={`min-h-[38px] rounded-[var(--radius-pill)] border px-2.5 py-1 text-xs leading-snug font-semibold transition-colors sm:min-h-[28px] sm:px-2 sm:py-0.5 sm:text-[11px] ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {t.pos.quickPayChips[method]}
                      </button>
                    );
                  },
                )}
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
                className="rounded-[var(--radius-control)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
              >
                <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-interactive)]">
                  <Smartphone className="size-3 shrink-0" aria-hidden="true" />
                  <span>{t.pos.walletReceiverTitle}</span>
                </p>
                <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 font-mono font-medium">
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

            <div className="space-y-1.5">
              {tenders.map((tender, idx) => {
                const showTenderRef =
                  tender.paymentMethod !== "CASH" ||
                  Boolean(tender.referenceNo.trim()) ||
                  Boolean(expandedTenderRefs[tender.key]);
                return (
                  <div
                    key={tender.key}
                    onFocus={() => setActiveTenderKey(tender.key)}
                    className="erp-surface-subtle space-y-1 rounded-[var(--radius-control)] p-1.5"
                  >
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-12">
                      <div className="min-w-0 sm:col-span-5">
                        <Label htmlFor={`tender-method-${tender.key}`} className="sr-only">
                          {t.pos.tenderMethod} #{idx + 1}
                        </Label>
                        <Select
                          id={`tender-method-${tender.key}`}
                          aria-label={`${t.pos.tenderMethod} #${idx + 1}`}
                          value={tender.paymentMethod}
                          className="h-9 sm:h-8"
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
                          <option value="MMQR">{localizeStatus("MMQR")}</option>
                          <option value="KPAY">{localizeStatus("KPAY")}</option>
                          <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                          <option value="CARD">{localizeStatus("CARD")}</option>
                          <option value="CREDIT_NOTE">{localizeStatus("CREDIT_NOTE")}</option>
                          <option value="LOYALTY">{localizeStatus("LOYALTY")}</option>
                          <option value="OTHER">{localizeStatus("OTHER")}</option>
                        </Select>
                      </div>

                      <div className="flex min-w-0 items-center gap-1 sm:col-span-7">
                        <Label htmlFor={`tender-amount-${tender.key}`} className="sr-only">
                          {t.pos.tenderAmount} #{idx + 1}
                        </Label>
                        <Input
                          id={`tender-amount-${tender.key}`}
                          aria-label={`${t.pos.tenderAmount} #${idx + 1}`}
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
                          placeholder={
                            isTotalsFresh && effectivePreview ? effectivePreview.grandTotal : "0"
                          }
                          className="h-9 min-w-[80px] flex-1 font-mono text-xs tabular-nums sm:h-8"
                        />
                        {effectivePreview ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!isTotalsFresh}
                            data-testid={`pos-exact-tender-${idx}`}
                            onClick={() => handleFillExactTender(tender.key)}
                            className="h-9 shrink-0 px-2.5 text-xs whitespace-nowrap sm:h-8"
                          >
                            {t.actions.exactAmount}
                          </Button>
                        ) : null}
                        {!showTenderRef ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setExpandedTenderRefs((prev) => ({ ...prev, [tender.key]: true }))
                            }
                            className="h-9 shrink-0 px-2 text-[11px] text-[var(--text-secondary)] sm:h-8"
                            title={t.pos.tenderReference}
                          >
                            +Ref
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
                            className="size-9 shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] sm:size-7"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {showTenderRef ? (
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
                          className="h-8 w-full min-w-0 text-xs sm:h-7"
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
                changeDue={settlementSummary.changeDue}
                currency={currency}
                currencyScale={currencyScale}
                onSelectTenderAmount={(amount: string) =>
                  setTenders((prev) =>
                    prev.map((row) =>
                      row.key === activeTargetTenderKey ? { ...row, amount } : row,
                    ),
                  )
                }
              />
            ) : null}

            <div
              data-testid="pos-tender-settlement-summary"
              className={`space-y-0.5 rounded-[var(--radius-control)] border px-2.5 py-1 text-xs ${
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
          </div>
        ) : null}

        {/* Zone D — Pinned Grand Total & Complete Sale Footer (only rendered in 2-pane or Sheet Pay step) */}
        {isTwoPane || mobileSheetTab === "pay" ? (
          <div
            data-testid="pos-complete-footer"
            className="pos-register-footer space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))]"
          >
            <div
              data-testid="pos-grand-total-display"
              className="flex flex-wrap items-baseline justify-between gap-1.5"
            >
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {t.pos.grandTotal}
              </span>
              {renderGrandTotalAmount(true)}
            </div>
            <Button
              type="submit"
              className="min-h-[44px] w-full rounded-[var(--radius-pill)] text-sm font-semibold sm:min-h-[42px]"
              disabled={checkoutMutation.isPending}
            >
              {checkoutMutation.isPending ? t.pos.processing : t.pos.completeCheckout}
            </Button>
          </div>
        ) : null}
      </Card>
    </form>
  );

  return (
    <div
      className={
        isTwoPane ? "min-w-0 space-y-2.5" : "pos-portrait-pad min-w-0 space-y-2.5 overflow-x-hidden"
      }
    >
      <PageHeader
        compact
        title={t.pages.pos.title}
        subtitle={isTwoPane ? t.pos.activeCartDesc : undefined}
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

      {/* Compact Counter Session & Cashier Switch Bar */}
      {(() => {
        const activeCashSession = currentCashSessionQuery.data?.session ?? null;
        const pendingHandover = currentCashSessionQuery.data?.pendingHandover ?? null;
        return (
          <section
            aria-label="Counter Cashier Session"
            data-testid="pos-cash-session-banner"
            className="erp-surface-card flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] px-3 py-2 text-xs sm:px-3.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Banknote
                className="size-4 shrink-0 text-[var(--accent-interactive)]"
                aria-hidden="true"
              />
              <span className="font-semibold text-[var(--text-primary)]">
                {session?.user.fullName ?? "Cashier"}
              </span>
              {posPinActive ? <StatusBadge status="POS_PIN" label={t.counter.posPinBadge} /> : null}

              {activeCashSession ? (
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                  {activeCashSession.sessionNumber} · {activeCashSession.cashDrawerName}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning-fg)]">
                  {pendingHandover
                    ? `${t.cash.pendingHandoverTitle} (${pendingHandover.sessionNumber})`
                    : "Cash drawer closed — open session before cash sales or refunds"}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeCashSession && canOperateCashSession ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="pos-cash-movement-trigger"
                    onClick={() => setMovementCashDialog(true)}
                    className="h-8 gap-1 px-2.5 text-xs"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>{t.cash.cashMovementButton}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="pos-cash-close-trigger"
                    onClick={() => setCloseCashDialog(true)}
                    className="h-8 gap-1 px-2.5 text-xs"
                  >
                    <Clock className="size-3.5" aria-hidden="true" />
                    <span>{t.cash.closeHandoverButton}</span>
                  </Button>
                </>
              ) : canOperateCashSession ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="pos-cash-open-trigger"
                  onClick={() => setOpenCashDialog(true)}
                  className="h-8 gap-1 px-2.5 text-xs"
                >
                  <Banknote className="size-3.5" aria-hidden="true" />
                  <span>{t.cash.openSessionButton}</span>
                </Button>
              ) : null}

              {posPinActive || boundTerminal ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isSwitchingStaff}
                  data-testid="pos-switch-staff-button"
                  onClick={() => {
                    setIsSwitchingStaff(true);
                    void logout().finally(() => {
                      router.replace("/counter");
                    });
                  }}
                  className="h-8 gap-1 px-2.5 text-xs font-semibold text-[var(--accent-interactive)]"
                >
                  <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                  <span>{t.counter.switchStaffButton}</span>
                </Button>
              ) : null}
            </div>
          </section>
        );
      })()}

      {/* Unified Top Terminal Context Strip: compact 2-col on mobile when branch selector shown */}
      <section
        aria-label={t.pos.inspectorTitle}
        className="erp-surface-card flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-card)] px-3 py-2 sm:px-3.5"
      >
        <div
          className={
            showBranchSelector
              ? "grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-1 sm:flex-wrap sm:items-center sm:gap-2.5"
              : "flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1 sm:gap-2.5"
          }
        >
          {showBranchSelector ? (
            <div className="flex min-w-0 flex-col gap-0.5 sm:flex-1 sm:basis-[200px] sm:flex-row sm:items-center sm:gap-2 sm:max-w-xs">
              <Label
                htmlFor="pos-branch"
                className="shrink-0 text-[11px] text-[var(--text-secondary)] sm:text-xs"
              >
                {t.pos.branchSelector}
              </Label>
              <Select
                id="pos-branch"
                value={effectiveBranchId}
                disabled={Boolean(activeSaleId)}
                containerClassName="min-w-0 flex-1"
                className="h-8 text-xs sm:h-8"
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

          <div className="flex min-w-0 flex-col gap-0.5 sm:flex-1 sm:basis-[220px] sm:flex-row sm:items-center sm:gap-2 sm:max-w-sm">
            <Label
              htmlFor="pos-customer"
              className="shrink-0 text-[11px] text-[var(--text-secondary)] sm:text-xs"
            >
              {t.pos.customerSelector}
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
        </div>

        {selectedCustomer && !selectedCustomer.isWalkIn ? (
          <p className="erp-surface-subtle inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {posLoyaltyQuery.data?.programActive
              ? `Loyalty: ${posLoyaltyQuery.data.currentBalance} pts (max ${posLoyaltyQuery.data.maxRedeemPercent}%)`
              : "Partial / credit settlement allowed"}
          </p>
        ) : null}
      </section>

      <div
        ref={workspaceRef}
        data-testid="pos-workspace"
        className={
          isTwoPane
            ? "pos-workspace grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.58fr)_minmax(300px,1fr)] xl:grid-cols-[minmax(0,1.68fr)_minmax(340px,1fr)]"
            : "min-w-0 space-y-3"
        }
      >
        {/* Left Pane (Landscape >= 1024px) / Full-Width Catalog (Portrait & Mobile < 1024px) */}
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
              <div className="min-w-0 shrink-0 space-y-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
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

                <search aria-label={t.pos.searchProductsPlaceholder} className="block min-w-0">
                  <label htmlFor="pos-catalog-search" className="sr-only">
                    {t.pos.searchProductsPlaceholder}
                  </label>
                  <SearchInput
                    id="pos-catalog-search"
                    value={catalogSearch}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    onClear={() => setCatalogSearch("")}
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
                          handleQuickPickProduct(exactMatch);
                          setCatalogSearch("");
                          return;
                        }
                        void handleBarcodeLookup(catalogSearch.trim());
                      }
                    }}
                    placeholder={t.pos.searchProductsPlaceholder}
                  />
                </search>

                {categories.length > 0 ? (
                  <div
                    role="group"
                    aria-label={t.table.category}
                    className="flex max-w-full min-w-0 flex-nowrap gap-1.5 overflow-x-auto pb-0.5"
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

              <div
                className={isTwoPane ? "min-h-0 min-w-0 flex-1 overflow-y-auto p-3" : "min-w-0 p-3"}
              >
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
                        ? formatBaseQuantity(
                            toDecimal(stockRow.quantityOnHand).minus(
                              toDecimal(stockRow.reservedQuantity),
                            ),
                          )
                        : null;
                      const availableDisplay = availableRaw
                        ? formatQuantityDisplay(availableRaw, quantityScale)
                        : null;
                      const isOutOfStock = availableRaw
                        ? compareDecimal(availableRaw, "0") <= 0
                        : false;
                      const isLowStock = Boolean(stockRow?.isLowStock) && !isOutOfStock;
                      const defaultSale = resolveDefaultSaleUnit(prod, currencyScale);
                      const uomCodes = [
                        prod.baseUnitCode,
                        ...(prod.unitConversions ?? []).map((c) => c.unitCode),
                      ];

                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleQuickPickProduct(prod)}
                          className={`group flex min-h-[92px] max-w-full min-w-0 flex-col justify-between rounded-[var(--radius-card)] border p-2.5 text-start transition-[border-color,background-color,transform] duration-120 ease-out active:scale-[0.985] motion-reduce:transition-none sm:p-3 ${
                            isInCart
                              ? "border-[var(--accent-primary)] bg-[var(--accent-soft-bg)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)]"
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-start justify-between gap-1">
                              <span className="erp-surface-subtle inline-block max-w-full truncate rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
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
                            <p className="line-clamp-2 text-xs leading-snug font-semibold break-words text-[var(--text-primary)]">
                              {label.primary}
                            </p>
                            {label.secondary ? (
                              <p className="font-myanmar line-clamp-1 text-[11px] break-words text-[var(--text-secondary)]">
                                {label.secondary}
                              </p>
                            ) : null}
                            {uomCodes.length > 1 ? (
                              <p className="truncate font-mono text-[10px] font-medium text-[var(--text-muted)]">
                                {uomCodes.join(" · ")}
                              </p>
                            ) : null}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[var(--border-subtle)] pt-1.5">
                            <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                              {formatMoneyDisplay(defaultSale.unitPrice, currencyScale, currency)}
                              <span className="ml-1 text-[10px] font-medium text-[var(--text-muted)]">
                                / {defaultSale.unitCode}
                              </span>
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

        {isTwoPane ? checkoutDockForm : null}
      </div>

      {/* Portrait Tablet / Mobile Floating Cart Summary Bar + Full-Height Cart Sheet */}
      {!isTwoPane ? (
        <>
          {!effectiveCartSheetOpen ? (
            <div className="pos-floating-bar pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center">
              <button
                type="button"
                data-testid="pos-mobile-checkout-pill"
                onClick={() => setCartSheetOpen(true)}
                className="erp-mist-floating pointer-events-auto flex min-h-[48px] w-full max-w-md items-center justify-between gap-3 rounded-[var(--radius-pill)] px-4 py-2.5 text-xs shadow-lg active:scale-[0.99]"
              >
                <span className="flex items-center gap-2 font-semibold text-[var(--text-primary)] tabular-nums">
                  <ShoppingCart
                    className="size-4 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span>{cartItemCountLabel}</span>
                </span>
                <span className="flex items-center gap-2 font-mono font-bold text-[var(--accent-interactive)] tabular-nums">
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
                            : t.pos.calculating
                          : totalsState === "stale"
                            ? t.pos.totalsOutdated
                            : t.pos.totalsNotCalculated}
                  </span>
                  <span className="rounded-[var(--radius-pill)] bg-[var(--accent-primary)] px-3 py-1 font-sans text-[11px] font-semibold text-[var(--accent-primary-ink)]">
                    {t.pos.openCartAction}
                  </span>
                </span>
              </button>
            </div>
          ) : null}

          <PosCartSheet
            open={effectiveCartSheetOpen}
            onClose={() => {
              setCartSheetOpen(false);
              setMobileSheetTab("cart");
            }}
            title={mobileSheetTab === "pay" ? t.pos.checkoutStepTitle : t.pos.activeCart}
            itemCountLabel={cartItemCountLabel}
            closeLabel={t.pos.closeCartSheet}
          >
            {checkoutDockForm}
          </PosCartSheet>
        </>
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
        description="Provide a business reason and authorize with a Manager POS PIN or Email & Password."
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            overrideMutation.mutate();
          }}
        >
          <div
            role="group"
            aria-label="Authorization method"
            className="erp-segmented grid grid-cols-2 gap-1"
          >
            <button
              type="button"
              aria-pressed={overrideAuthMode === "PIN"}
              onClick={() => setOverrideAuthMode("PIN")}
              className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-semibold transition-colors ${
                overrideAuthMode === "PIN"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              <span>Manager PIN</span>
            </button>
            <button
              type="button"
              aria-pressed={overrideAuthMode === "PASSWORD"}
              onClick={() => setOverrideAuthMode("PASSWORD")}
              className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-semibold transition-colors ${
                overrideAuthMode === "PASSWORD"
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span>Email &amp; Password</span>
            </button>
          </div>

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

          {overrideAuthMode === "PIN" ? (
            <>
              {(discountApproversQuery.data ?? []).length === 0 &&
              !discountApproversQuery.isLoading ? (
                <Alert variant="destructive">
                  <AlertTitle>{t.cash.managerApprovalTitle}</AlertTitle>
                  <AlertDescription>{t.cash.noEligibleApproversWarning}</AlertDescription>
                </Alert>
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="override-approver-select">{t.cash.managerSelectLabel}</Label>
                <Select
                  id="override-approver-select"
                  value={
                    approverMembershipId || discountApproversQuery.data?.[0]?.membershipId || ""
                  }
                  onChange={(event) => setApproverMembershipId(event.target.value)}
                >
                  {(discountApproversQuery.data ?? []).map((approver) => (
                    <option key={approver.membershipId} value={approver.membershipId}>
                      {approver.displayName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="override-approver-pin">{t.cash.managerPinLabel}</Label>
                <Input
                  id="override-approver-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  minLength={4}
                  maxLength={8}
                  value={approverPin}
                  onChange={(event) =>
                    setApproverPin(event.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                  placeholder="4–8 digits"
                  className="font-mono"
                  required
                />
              </div>
            </>
          ) : (
            <>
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
            </>
          )}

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

      <CashSessionOpenDialog
        open={openCashDialog}
        branchId={effectiveBranchId}
        fixedDrawerId={session?.cashDrawerId ?? null}
        initialPendingHandover={currentCashSessionQuery.data?.pendingHandover ?? null}
        onClose={() => setOpenCashDialog(false)}
        onOpened={(opened) => {
          setOpenCashDialog(false);
          pushToast({
            title: `Opened cash session ${opened.sessionNumber}.`,
            variant: "success",
          });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
        }}
      />

      <CashSessionCloseDialog
        open={closeCashDialog}
        sessionId={currentCashSessionQuery.data?.session?.id ?? null}
        onClose={() => setCloseCashDialog(false)}
        onClosed={(closed) => {
          setCloseCashDialog(false);
          pushToast({
            title: `Closed cash session ${closed.sessionNumber}.`,
            variant: "success",
          });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
        }}
      />

      <CashMovementDialog
        open={movementCashDialog}
        sessionId={currentCashSessionQuery.data?.session?.id ?? null}
        branchId={effectiveBranchId}
        onClose={() => setMovementCashDialog(false)}
        onRecorded={() => {
          setMovementCashDialog(false);
          pushToast({ title: "Cash drawer movement recorded.", variant: "success" });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
          void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
        }}
      />

      <InvoicePrintDialog
        invoiceId={printInvoiceId}
        open={Boolean(printInvoiceId)}
        onClose={() => setPrintInvoiceId(null)}
      />

      <PosBarcodePickerModal
        open={Boolean(barcodePickerState)}
        queryCode={barcodePickerState?.code ?? ""}
        matches={barcodePickerState?.matches ?? []}
        currency={currency}
        currencyScale={currencyScale}
        quantityScale={quantityScale}
        onSelect={(match) => {
          rememberLookupProduct(match);
          handleQuickPickProduct(match);
          setBarcodePickerState(null);
          setCatalogSearch("");
          pushToast({ title: `Added ${match.sku} — ${match.name}`, variant: "info" });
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
        title="Manager Approval — Credit Limit Override"
        description={
          creditLimitModal
            ? `${creditLimitModal.customerName}: projected AR ${formatMoneyDisplay(creditLimitModal.projectedTotalAr, currencyScale, currency)} exceeds credit limit ${formatMoneyDisplay(creditLimitModal.creditLimit, currencyScale, currency)}. Enter Manager PIN to allow this credit sale.`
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
