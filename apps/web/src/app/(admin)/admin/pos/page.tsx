"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMoney,
  buildMyanmarSearchVariants,
  compareDecimal,
  generateSafeUuid,
  normalizeMyanmarDigits,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock,
  KeyRound,
  LayoutGrid,
  List,
  PauseCircle,
  Plus,
  Printer,
  RefreshCw,
  ShoppingCart,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { usePageHeaderSlot } from "@/components/erp-shell/page-header-context";
import { EmptyState, PosCatalogSkeleton, QueryErrorState, StatusBadge } from "@/components/erp-ui";
import { GlassSelect, GlassSurface } from "@/components/liquid-glass";
import type { BarcodeScanOutcome } from "@/components/barcode-scanner-modal";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AppleBarcodeFillIcon } from "@/components/ui/apple-fill-icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { PosCartSheet } from "@/components/ui/pos-cart-sheet";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import {
  getCurrentBusinessDateInTimezone,
  resolveCounterDrawerOccupancy,
  validatePosPinInput,
} from "@/features/cash/cash-helpers";
import type { ProductLookupItem } from "@/features/pos/pos-barcode-picker-modal";
import { PosCartLineItem } from "@/features/pos/pos-cart-line-item";
import { PosCatalogGrid, type PosCatalogViewMode } from "@/features/pos/pos-catalog-grid";
import { PosChangePad } from "@/features/pos/pos-change-pad";
import { PosConfirmSaleModal } from "@/features/pos/pos-confirm-sale-modal";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { PosCustomerPicker, type PosCustomerItem } from "@/features/pos/pos-customer-picker";
import {
  buildPosCartStorageKey,
  computeMaxPosLineIndex,
  discardHeldPosCart,
  getPosCartStoreServerSnapshot,
  holdPosCartDraft,
  readPosCartStore,
  resumeHeldPosCart,
  saveActivePosDraft,
  subscribePosCartStore,
  type ActivePosDraftSnapshot,
} from "@/features/pos/pos-held-carts";
import { formatDisplayDateTime } from "@/lib/date-format";
import {
  deriveCartTotalsState,
  evaluateCartStockIssues,
  evaluatePosDrawerSaleGate,
  fetchRemainingPagesInChunks,
  formatCartItemCountLabel,
  isStockZeroOrLess,
  nextCheckoutIdempotencyKey,
  resolveDefaultSaleUnit,
  resolveProductAvailableStock,
  stepQuantity,
} from "@/features/pos/pos-helpers";
import { useBarcodeScanner } from "@/features/pos/use-barcode-scanner";
import {
  extractCreditLimitExceededDetails,
  type CreditLimitExceededDetails,
} from "@/features/purchases/credit-helpers";
import {
  filterEnabledPaymentMethods,
  isTenantPaymentMethodEnabled,
  normalizePaymentMethodsList,
  resolveTenantPaymentMethodLabel,
} from "@/features/settings/payment-methods-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import {
  apiClient,
  extractApiErrorMessage,
  formatLocalizedApiError,
  isExplicitAbortError,
  toApiClientError,
} from "@/lib/api";
import { hasMultipleBranches } from "@/lib/branch-helpers";
import {
  computeTenderSettlement,
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  formatMoneyDisplay,
  formatQuantityDisplay,
  isValidQuantityInput,
} from "@/lib/money";
import {
  getBoundTerminalServerSnapshot,
  isBoundTerminalForTenant,
  readBoundTerminal,
  subscribeBoundTerminal,
} from "@/lib/pos-terminal-storage";
import { queryKeys } from "@/lib/query-keys";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useAuth } from "@/providers/auth-provider";
import { isPosPinSession } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";

const BarcodeScannerModal = dynamic(
  () => import("@/components/barcode-scanner-modal").then((mod) => mod.BarcodeScannerModal),
  { ssr: false },
);
const InvoicePrintDialog = dynamic(
  () => import("@/components/invoice-print-dialog").then((mod) => mod.InvoicePrintDialog),
  { ssr: false },
);
const CashSessionOpenDialog = dynamic(
  () => import("@/features/cash/cash-session-open-dialog").then((mod) => mod.CashSessionOpenDialog),
  { ssr: false },
);
const CashSessionCloseDialog = dynamic(
  () =>
    import("@/features/cash/cash-session-close-dialog").then((mod) => mod.CashSessionCloseDialog),
  { ssr: false },
);
const CashMovementDialog = dynamic(
  () => import("@/features/cash/cash-movement-dialog").then((mod) => mod.CashMovementDialog),
  { ssr: false },
);
const ManagerApprovalModal = dynamic(
  () => import("@/features/cash/manager-approval-modal").then((mod) => mod.ManagerApprovalModal),
  { ssr: false },
);
const PosBarcodePickerModal = dynamic(
  () => import("@/features/pos/pos-barcode-picker-modal").then((mod) => mod.PosBarcodePickerModal),
  { ssr: false },
);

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
  readonly discountType?: "" | "FIXED" | "PERCENTAGE";
  readonly discountValue?: string;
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
  const headerSlot = usePageHeaderSlot();
  const { session, hasPermission, logout } = useAuth();
  const { locale, t, localizeStatus, formatBilingualName } = useI18n();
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

  const initialCartScopeKey = buildPosCartStorageKey(
    session?.tenant?.id,
    session?.branchId,
    session?.user?.id,
  );
  const initialDraft = readPosCartStore(initialCartScopeKey).activeDraft;

  const [hydratedCartScopeKey, setHydratedCartScopeKey] = useState<string | null>(
    () => initialCartScopeKey,
  );
  const [heldCartsOpen, setHeldCartsOpen] = useState(false);

  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState(() => initialDraft?.customerId ?? "");
  const [pickedCustomer, setPickedCustomer] = useState<PosCustomerItem | null>(
    () => initialDraft?.pickedCustomer ?? null,
  );
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [catalogViewMode, setCatalogViewMode] = useState<PosCatalogViewMode>("grid");
  const [editingLineKey, setEditingLineKey] = useState<string | null>(null);
  const [swipedLineKey, setSwipedLineKey] = useState<string | null>(null);
  const [confirmSaleOpen, setConfirmSaleOpen] = useState(false);
  const [printReceiptOnConfirm, setPrintReceiptOnConfirm] = useState(true);
  const printReceiptRef = useRef(true);
  const [extraProductsById, setExtraProductsById] = useState<Record<string, ProductLookupItem>>(
    () => (initialDraft?.extraProductsById ? { ...initialDraft.extraProductsById } : {}),
  );
  const [barcodePickerState, setBarcodePickerState] = useState<{
    readonly code: string;
    readonly matches: readonly ProductLookupItem[];
  } | null>(null);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<"cart" | "pay">("cart");
  const [expandedTenderRefs, setExpandedTenderRefs] = useState<Record<string, boolean>>({});
  const [discountOpen, setDiscountOpen] = useState(() => Boolean(initialDraft?.discountType));
  const effectiveCartSheetOpen = !isTwoPane && cartSheetOpen;
  const mobileCheckoutPillRef = useRef<HTMLButtonElement>(null);
  const restoreMobilePillFocusRef = useRef(false);

  useEffect(() => {
    if (!effectiveCartSheetOpen && restoreMobilePillFocusRef.current) {
      restoreMobilePillFocusRef.current = false;
      mobileCheckoutPillRef.current?.focus();
    }
  }, [effectiveCartSheetOpen]);

  const [cartLines, setCartLines] = useState<PosCartRow[]>(() =>
    initialDraft ? [...initialDraft.cartLines] : [],
  );
  const cartLinesRef = useRef<PosCartRow[]>(cartLines);
  useEffect(() => {
    cartLinesRef.current = cartLines;
    lineCounterRef.current = Math.max(lineCounterRef.current, computeMaxPosLineIndex(cartLines));
  }, [cartLines]);
  const [discountType, setDiscountType] = useState<"" | "FIXED" | "PERCENTAGE">(
    () => initialDraft?.discountType ?? "",
  );
  const [discountValue, setDiscountValue] = useState(() => initialDraft?.discountValue ?? "");
  const [discountReason, setDiscountReason] = useState(() => initialDraft?.discountReason ?? "");
  const [saleNotes, setSaleNotes] = useState(() => initialDraft?.saleNotes ?? "");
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
  const [creditLimitModal, setCreditLimitModal] = useState<
    | (CreditLimitExceededDetails & {
        readonly customerId: string;
        readonly customerName: string;
      })
    | null
  >(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const checkoutSubmitLock = useSubmitLock();

  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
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
        throw toApiClientError(
          firstPage.error,
          t("errors.loadProducts"),
          firstPage.response.status,
        );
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
            throw toApiClientError(res.error, t("errors.loadProducts"), res.response.status);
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
    queryKey: queryKeys.shopProfile(session?.tenant?.id),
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

  const cartStorageKey = buildPosCartStorageKey(
    session?.tenant?.id,
    effectiveBranchId,
    session?.user?.id,
  );
  const getCartStoreSnapshot = useCallback(
    () => readPosCartStore(cartStorageKey),
    [cartStorageKey],
  );
  const persistedCartStore = useSyncExternalStore(
    subscribePosCartStore,
    getCartStoreSnapshot,
    getPosCartStoreServerSnapshot,
  );
  const heldCarts = persistedCartStore.heldCarts;

  if (cartStorageKey && cartStorageKey !== hydratedCartScopeKey) {
    const isInitialBranchResolution = hydratedCartScopeKey === null;
    const nextDraft = readPosCartStore(cartStorageKey).activeDraft;
    setHydratedCartScopeKey(cartStorageKey);
    if (!isInitialBranchResolution || cartLines.length === 0) {
      setCartLines(nextDraft ? [...nextDraft.cartLines] : []);
      setCustomerId(nextDraft?.customerId ?? "");
      setPickedCustomer(nextDraft?.pickedCustomer ?? null);
      setDiscountType(nextDraft?.discountType ?? "");
      setDiscountValue(nextDraft?.discountValue ?? "");
      setDiscountReason(nextDraft?.discountReason ?? "");
      setSaleNotes(nextDraft?.saleNotes ?? "");
      setDiscountOpen(Boolean(nextDraft?.discountType));
      if (nextDraft?.extraProductsById) {
        setExtraProductsById((prev) => ({ ...prev, ...nextDraft.extraProductsById }));
      }
      setPreview(null);
      setCalculatedInputKey(null);
      setMobileSheetTab("cart");
    }
  }

  useEffect(() => {
    if (!cartStorageKey || hydratedCartScopeKey !== cartStorageKey) {
      return;
    }
    const activeLines = cartLines.filter((row) => Boolean(row.productId.trim()));
    const relevantExtras: Record<string, ProductLookupItem> = {};
    let hasExtras = false;
    for (const line of activeLines) {
      const extra = extraProductsById[line.productId];
      if (extra) {
        relevantExtras[line.productId] = extra;
        hasExtras = true;
      }
    }
    const hasMeaningfulDraft =
      activeLines.length > 0 ||
      Boolean(discountType) ||
      Boolean(discountValue.trim()) ||
      Boolean(saleNotes.trim()) ||
      Boolean(pickedCustomer && !pickedCustomer.isWalkIn);

    saveActivePosDraft(
      cartStorageKey,
      hasMeaningfulDraft
        ? {
            cartLines: activeLines,
            customerId,
            pickedCustomer,
            discountType,
            discountValue,
            discountReason,
            saleNotes,
            ...(hasExtras ? { extraProductsById: relevantExtras } : {}),
            updatedAt: new Date().toISOString(),
          }
        : null,
    );
  }, [
    cartLines,
    cartStorageKey,
    customerId,
    discountReason,
    discountType,
    discountValue,
    extraProductsById,
    hydratedCartScopeKey,
    pickedCustomer,
    saleNotes,
  ]);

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

  const showBranchSelector = hasMultipleBranches(branches);
  const canPortalShiftBar = Boolean(
    headerSlot?.badgeHost &&
    headerSlot?.actionsHost &&
    headerSlot.matchesBreakpoint(showBranchSelector ? "wide" : "xl"),
  );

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

  const categoryCounts = useMemo(() => {
    const byCategory = new Map<string, number>();
    for (const prod of products) {
      if (prod.categoryId) {
        byCategory.set(prod.categoryId, (byCategory.get(prod.categoryId) ?? 0) + 1);
      }
    }
    return { total: products.length, byCategory };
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
          const rawLineDiscountVal = (line.discountValue ?? "").trim();
          const hasLineDiscount =
            (line.discountType === "FIXED" || line.discountType === "PERCENTAGE") &&
            rawLineDiscountVal.length > 0;
          return {
            productId: pid,
            ...(uid ? { unitId: uid } : {}),
            quantity: line.quantity.trim(),
            ...(line.actualUnitPrice.trim()
              ? { actualUnitPrice: line.actualUnitPrice.trim() }
              : {}),
            ...(hasLineDiscount
              ? {
                  discountType: line.discountType,
                  discountValue: rawLineDiscountVal,
                }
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
          setFeedbackError(null);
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
        .catch((err: unknown) => {
          if (seq !== autoCalcSeqRef.current || isExplicitAbortError(err)) {
            return;
          }
          setFeedbackError(formatLocalizedApiError(err, t));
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
    t,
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
  }, [isTwoPane, canPortalShiftBar]);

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

      const livePaymentMethods =
        shopProfileQuery.data && shopProfileQuery.data.tenantId === session?.tenant?.id
          ? normalizePaymentMethodsList(shopProfileQuery.data.paymentMethods)
          : normalizePaymentMethodsList(null);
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
          paymentMethod: isTenantPaymentMethodEnabled(livePaymentMethods, item.paymentMethod)
            ? item.paymentMethod
            : ("CASH" as PayMethod),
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
      setConfirmSaleOpen(false);
      setCreditLimitModal(null);
      setCartSheetOpen(false);
      resetCartState();
      const message = t("pos.completedSaleSuccess", {
        saleNumber: res.sale.saleNumber,
        invoiceNumber: res.invoice.invoiceNumber ?? res.invoice.id,
        total: formatMoneyDisplay(res.invoice.grandTotal, currencyScale, currency),
      });
      setFeedbackError(null);
      pushToast({ title: message, variant: "success" });

      if (printReceiptRef.current) {
        setPrintInvoiceId(res.invoice.id);
      }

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
      setConfirmSaleOpen(false);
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
    setCustomerId("");
    setPickedCustomer(null);
    setDiscountOpen(false);
    setDiscountType("");
    setDiscountValue("");
    setDiscountReason("");
    setSaleNotes("");
    setExpandedTenderRefs({});
    setEditingLineKey(null);
    setSwipedLineKey(null);
    setMobileSheetTab("cart");
    cartLinesRef.current = [];
    setCartLines([]);
    saveActivePosDraft(cartStorageKey, null);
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

  function buildCurrentDraftHoldPayload(): {
    readonly id: string;
    readonly customerNameSnapshot: string;
    readonly previewSkus: readonly string[];
    readonly heldAt: string;
    readonly draft: ActivePosDraftSnapshot;
  } {
    const activeLines = cartLines.filter((row) => Boolean(row.productId.trim()));
    const relevantExtras: Record<string, ProductLookupItem> = {};
    let hasExtras = false;
    const previewSkus: string[] = [];
    for (const line of activeLines) {
      const prod = productMap.get(line.productId);
      if (prod && previewSkus.length < 5) {
        previewSkus.push(`${prod.sku} ×${line.quantity}`);
      }
      const extra = extraProductsById[line.productId];
      if (extra) {
        relevantExtras[line.productId] = extra;
        hasExtras = true;
      }
    }
    const customerNameSnapshot =
      selectedCustomer && !selectedCustomer.isWalkIn
        ? selectedCustomer.name
        : t("pos.walkInCustomer");
    const nowIso = new Date().toISOString();

    return {
      id: generateSafeUuid(),
      customerNameSnapshot,
      previewSkus,
      heldAt: nowIso,
      draft: {
        cartLines: activeLines,
        customerId,
        pickedCustomer,
        discountType,
        discountValue,
        discountReason,
        saleNotes,
        ...(hasExtras ? { extraProductsById: relevantExtras } : {}),
        updatedAt: nowIso,
      },
    };
  }

  function handleHoldCurrentCart(): void {
    if (!cartStorageKey || cartLines.every((row) => !row.productId.trim())) {
      return;
    }
    const held = holdPosCartDraft(cartStorageKey, buildCurrentDraftHoldPayload());
    if (!held) {
      return;
    }
    resetCartState();
    setFeedbackError(null);
    pushToast({
      title: t("pos.parkedSaleSuccess", { saleNumber: held.label }),
      variant: "info",
    });
  }

  function handleResumeHeldCart(heldId: string): void {
    if (!cartStorageKey) {
      return;
    }
    const hasCurrentActiveItems = cartLines.some((row) => Boolean(row.productId.trim()));
    const { resumed } = resumeHeldPosCart(
      cartStorageKey,
      heldId,
      hasCurrentActiveItems ? buildCurrentDraftHoldPayload() : null,
    );
    if (!resumed) {
      return;
    }
    checkoutIdempotencyRef.current = null;
    tenderAutoFilledRef.current = false;
    setOverrideToken(null);
    setOverrideHash(null);
    setOverrideApprovedBy(null);
    setPreview(null);
    setCalculatedInputKey(null);
    setExpandedTenderRefs({});
    setEditingLineKey(null);
    setSwipedLineKey(null);
    setMobileSheetTab("cart");

    const restoredLines = [...resumed.draft.cartLines];
    cartLinesRef.current = restoredLines;
    lineCounterRef.current = Math.max(
      lineCounterRef.current,
      computeMaxPosLineIndex(restoredLines),
    );
    setCartLines(restoredLines);
    setCustomerId(resumed.draft.customerId);
    setPickedCustomer(resumed.draft.pickedCustomer);
    setDiscountType(resumed.draft.discountType);
    setDiscountValue(resumed.draft.discountValue);
    setDiscountReason(resumed.draft.discountReason);
    setSaleNotes(resumed.draft.saleNotes);
    setDiscountOpen(Boolean(resumed.draft.discountType));
    if (resumed.draft.extraProductsById) {
      setExtraProductsById((prev) => ({ ...prev, ...resumed.draft.extraProductsById }));
    }

    tenderCounterRef.current += 1;
    const resetTenderKey = `tender-resume-${tenderCounterRef.current}`;
    setTenders([
      {
        key: resetTenderKey,
        paymentMethod: "CASH",
        amount: "",
        referenceNo: "",
      },
    ]);
    setActiveTenderKey(resetTenderKey);
    setHeldCartsOpen(false);
    setFeedbackError(null);
    pushToast({
      title: t("pos.loadedParkedSuccess", { saleNumber: resumed.label }),
      variant: "success",
    });
  }

  const shopProfile = shopProfileQuery.data;
  const configuredPaymentMethods = useMemo(
    () =>
      shopProfile && shopProfile.tenantId === session?.tenant?.id
        ? normalizePaymentMethodsList(shopProfile.paymentMethods)
        : normalizePaymentMethodsList(null),
    [session?.tenant?.id, shopProfile],
  );
  const resolveEffectiveTenderMethod = (method: PayMethod): PayMethod =>
    isTenantPaymentMethodEnabled(configuredPaymentMethods, method) ? method : "CASH";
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
    const productName = prod.name.trim().normalize("NFC");
    const stockUnitCode = branchStockMap.get(prod.id)?.baseUnitCode ?? prod.baseUnitCode;
    pushToast({
      title: t("pos.outOfStockBlockedToast", {
        sku: prod.sku,
        name: productName,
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

  const updateCartLine = useCallback((key: string, patch: Partial<PosCartRow>): void => {
    setCartLines((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }, []);

  const handleToggleEditLine = useCallback((key: string): void => {
    setSwipedLineKey(null);
    setEditingLineKey((prev) => (prev === key ? null : key));
  }, []);

  const handleRemoveCartLine = useCallback(
    (key: string): void => {
      const current = cartLinesRef.current;
      const removedIndex = current.findIndex((item) => item.key === key);
      if (removedIndex < 0) {
        return;
      }
      const removedRow = current[removedIndex]!;
      const nextLines = current.filter((item) => item.key !== key);
      cartLinesRef.current = nextLines;
      setCartLines(nextLines);
      setEditingLineKey((prev) => (prev === key ? null : prev));
      setSwipedLineKey((prev) => (prev === key ? null : prev));

      const removedProduct = removedRow.productId
        ? productMap.get(removedRow.productId)
        : undefined;
      if (removedProduct) {
        const displayName = removedProduct.name.trim().normalize("NFC");
        pushToast({
          title: t("pos.removedItemToast", { name: displayName }),
          variant: "info",
          action: {
            label: t("actions.undo"),
            onClick: () => {
              setCartLines((prev) => {
                if (prev.some((item) => item.key === removedRow.key)) {
                  return prev;
                }
                const restored = [...prev];
                restored.splice(Math.min(removedIndex, restored.length), 0, removedRow);
                cartLinesRef.current = restored;
                return restored;
              });
            },
          },
        });
      }
    },
    [productMap, pushToast, t],
  );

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

  const quickPickHandlerRef = useRef(handleQuickPickProduct);
  useLayoutEffect(() => {
    quickPickHandlerRef.current = handleQuickPickProduct;
  });

  const handleTilePick = useCallback((prod: (typeof products)[number]) => {
    quickPickHandlerRef.current(prod);
  }, []);

  const formatShowMoreLabel = useCallback(
    (shown: number, total: number) => t("pos.showMoreProducts", { shown, total }),
    [t],
  );

  const catalogFilterSignature = `${selectedCategoryId}::${catalogSearch.trim()}`;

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
      !heldCartsOpen &&
      !overrideModalOpen &&
      !openCashDialog &&
      !closeCashDialog &&
      !movementCashDialog &&
      !confirmSaleOpen &&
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

    if (normalizedLines.length === 0) {
      return;
    }

    setConfirmSaleOpen(true);
  }

  function handleConfirmAndPostSale(): void {
    printReceiptRef.current = printReceiptOnConfirm;
    triggerLockedMutation(checkoutSubmitLock, checkoutMutation.isPending, (release) => {
      checkoutMutation.mutate(undefined, { onSettled: release });
    });
  }

  if (!canCreateSale) {
    return <PermissionDeniedAlert permission="sales.create" />;
  }
  const hasWalletTender = tenders.some((row) => {
    const effMethod = resolveEffectiveTenderMethod(row.paymentMethod);
    return effMethod === "BANK_TRANSFER" || effMethod === "MMQR" || effMethod === "KPAY";
  });
  const activeTargetTenderKey =
    tenders.find((row) => row.key === activeTenderKey)?.key ??
    tenders[tenders.length - 1]?.key ??
    "";
  const activeTargetMethod = resolveEffectiveTenderMethod(
    tenders.find((row) => row.key === activeTargetTenderKey)?.paymentMethod ?? "CASH",
  );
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
    window.requestAnimationFrame(() => {
      const scrollNode = cartScrollContainerRef.current;
      if (scrollNode) {
        scrollNode.classList.remove("erp-step-back");
        void scrollNode.offsetWidth;
        scrollNode.classList.add("erp-step-back");
        scrollNode.addEventListener(
          "animationend",
          () => scrollNode.classList.remove("erp-step-back"),
          { once: true },
        );
      }
      continueRef.current?.focus();
    });
  };

  const renderGrandTotalAmount = (withStatus: boolean) =>
    totalsState === "calculated" && effectivePreview ? (
      <span className="inline-flex items-baseline font-sans whitespace-nowrap tabular-nums">
        <span className="erp-type-financial-amount text-[var(--text-primary)]">
          {formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, "")}
        </span>{" "}
        <span className="erp-type-caption ml-1 font-medium text-[var(--text-muted)]">
          {currency}
        </span>
      </span>
    ) : totalsState === "empty" ? (
      <span className="inline-flex items-baseline font-sans whitespace-nowrap tabular-nums">
        <span className="erp-type-financial-amount text-[var(--text-muted)]">
          {formatMoneyDisplay("0", currencyScale, "")}
        </span>{" "}
        <span className="erp-type-caption ml-1 font-medium text-[var(--text-muted)]">
          {currency}
        </span>
      </span>
    ) : (
      <span className="flex items-center gap-1.5">
        <span className="inline-flex items-baseline font-sans whitespace-nowrap text-[var(--text-muted)] tabular-nums">
          {effectivePreview ? (
            <>
              <span className="erp-type-financial-amount text-inherit">
                {formatMoneyDisplay(effectivePreview.grandTotal, currencyScale, "")}
              </span>{" "}
              <span className="erp-type-caption ml-1 font-medium text-inherit">{currency}</span>
            </>
          ) : (
            <span className="erp-type-financial-amount text-inherit">—</span>
          )}
        </span>
        {withStatus ? (
          <StatusBadge
            data-testid="pos-totals-status"
            tone={totalsState === "calculating" ? "neutral" : "warning"}
            label={
              totalsState === "calculating"
                ? t("pos.calculating")
                : totalsState === "stale"
                  ? t("pos.totalsOutdated")
                  : t("pos.totalsNotCalculated")
            }
          />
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
        {/* Zone A — Register Header + Customer Picker anchored to Active Order */}
        <div
          className={`flex shrink-0 flex-col gap-2 border-b border-[var(--border-subtle)] px-2.5 @[365px]/cart:px-3.5 ${
            isTwoPane ? "py-2.5" : "py-2"
          }`}
        >
          <div
            className={`flex min-w-0 items-center gap-2 ${
              mobileSheetTab === "cart" && !isTwoPane ? "justify-end" : "justify-between"
            }`}
          >
            {mobileSheetTab === "cart" ? (
              <>
                {isTwoPane ? (
                  <div className="flex min-w-0 items-baseline gap-2">
                    <h2 className="erp-type-subsection-title truncate text-[var(--text-primary)]">
                      {t("pos.activeCart")}
                    </h2>
                    <span className="erp-type-caption shrink-0 font-medium text-[var(--text-muted)] tabular-nums">
                      {cartItemCountLabel}
                    </span>
                  </div>
                ) : null}
                <div className="flex shrink-0 items-center gap-1">
                  {heldCarts.length > 0 ? (
                    <button
                      type="button"
                      data-testid="pos-held-carts-button"
                      aria-label={`${t("pos.parkedCarts")} (${heldCarts.length})`}
                      title={`${t("pos.parkedCarts")} (${heldCarts.length})`}
                      onClick={() => setHeldCartsOpen(true)}
                      className="erp-compact-hit erp-type-label inline-flex min-h-[max(1.75rem,var(--target-size))] shrink-0 items-center justify-center gap-1 rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 font-semibold text-[var(--accent-interactive)] transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] hover:bg-[var(--accent-soft-bg)]/80 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                      <span
                        className={
                          isTwoPane
                            ? "hidden @[420px]/cart:inline [html[data-locale=MY]_&]:hidden @[540px]/cart:[html[data-locale=MY]_&]:inline"
                            : undefined
                        }
                      >
                        {t("pos.parkedCarts")}
                      </span>
                      <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--accent-interactive)] px-1.5 py-0.5 text-white tabular-nums">
                        {heldCarts.length}
                      </span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="pos-hold-cart-button"
                    disabled={activeCartItemCount === 0}
                    aria-label={t("actions.parkCart")}
                    title={t("actions.parkCart")}
                    className={`erp-compact-hit erp-type-label inline-flex min-h-[max(1.75rem,var(--target-size))] max-w-full shrink-0 items-center justify-center gap-1 rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] py-1 font-semibold text-[var(--accent-interactive)] transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] hover:bg-[var(--accent-soft-bg)]/80 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-45 ${
                      isTwoPane
                        ? "w-7 px-0 @[380px]/cart:w-auto @[380px]/cart:px-2.5 [@media(pointer:coarse)]:w-[30px] @[380px]/cart:[@media(pointer:coarse)]:w-auto [html[data-locale=MY]_&]:w-7 [html[data-locale=MY]_&]:px-0 @[500px]/cart:[html[data-locale=MY]_&]:w-auto @[500px]/cart:[html[data-locale=MY]_&]:px-2.5"
                        : "px-2.5"
                    }`}
                    onClick={handleHoldCurrentCart}
                  >
                    <PauseCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span
                      className={
                        isTwoPane
                          ? "hidden @[380px]/cart:inline [html[data-locale=MY]_&]:hidden @[500px]/cart:[html[data-locale=MY]_&]:inline"
                          : undefined
                      }
                    >
                      {t("actions.parkCart")}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="pos-clear-cart-button"
                    disabled={activeCartItemCount === 0 && !hasDiscountOrNotes && !pickedCustomer}
                    aria-label={t("actions.clearCart")}
                    title={t("actions.clearCart")}
                    className={`erp-compact-hit erp-type-label inline-flex min-h-[max(1.75rem,var(--target-size))] shrink-0 items-center justify-center gap-1 rounded-[var(--radius-pill)] border border-transparent bg-transparent py-1 font-medium text-[var(--text-secondary)] transition-[background-color,color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] hover:bg-[var(--status-danger-bg)]/80 hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:pointer-events-none disabled:opacity-45 ${
                      isTwoPane
                        ? "w-7 px-0 @[380px]/cart:w-auto @[380px]/cart:px-2.5 [@media(pointer:coarse)]:w-[30px] @[380px]/cart:[@media(pointer:coarse)]:w-auto [html[data-locale=MY]_&]:w-7 [html[data-locale=MY]_&]:px-0 @[500px]/cart:[html[data-locale=MY]_&]:w-auto @[500px]/cart:[html[data-locale=MY]_&]:px-2.5"
                        : "px-2.5"
                    }`}
                    onClick={() => {
                      resetCartState();
                      setFeedbackError(null);
                    }}
                  >
                    <Trash2
                      className="size-3.5 shrink-0 text-[var(--icon-signal-danger)]"
                      aria-hidden="true"
                    />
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
                  className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1"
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

          <div className="min-w-0">
            <Label htmlFor="pos-customer" className="sr-only">
              {t("table.customer")}
            </Label>
            <PosCustomerPicker
              selectedCustomerId={effectiveCustomerId}
              selectedCustomer={selectedCustomer}
              initialCustomers={customers}
              currency={currency}
              currencyScale={currencyScale}
              metaLabel={
                selectedCustomer && !selectedCustomer.isWalkIn
                  ? posLoyaltyQuery.data?.programActive
                    ? t("pos.loyaltyBalanceCue", {
                        points: formatQuantityDisplay(
                          posLoyaltyQuery.data.currentBalance,
                          quantityScale,
                        ).replace(/\.0+$/, ""),
                        maxPercent: String(posLoyaltyQuery.data.maxRedeemPercent).replace(
                          /\.0+$/,
                          "",
                        ),
                      })
                    : t("pos.partialCreditAllowed")
                  : t("pos.assignCustomer")
              }
              onSelect={(cust) => {
                setCustomerId(cust.id);
                setPickedCustomer(cust);
              }}
            />
          </div>
        </div>

        {/* Zone B — Dedicated Scrollable Vela Cart Cards Region (preserved with hidden on Pay step) */}
        <div
          ref={cartScrollContainerRef}
          data-testid="pos-cart-scroll-body"
          role="region"
          aria-label={t("pos.activeCart")}
          hidden={mobileSheetTab !== "cart"}
          className="@container/cart-body min-h-[150px] min-w-0 flex-1 space-y-1.5 overflow-x-hidden overflow-y-auto overscroll-contain bg-[var(--bg-canvas)]/70 p-2 @[365px]/cart:p-2.5"
        >
          {cartLines.length === 0 ? (
            <div
              data-testid="pos-empty-cart-state"
              className="flex h-full min-h-[160px] flex-col items-center justify-center gap-1.5 px-4 py-6 text-center"
            >
              <div className="inline-flex size-9 items-center justify-center rounded-[var(--radius-circle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
                <ShoppingCart className="size-4 shrink-0" aria-hidden="true" />
              </div>
              <p className="erp-type-body-strong text-[var(--text-primary)]">
                {t("pos.emptyCartTitle")}
              </p>
              <p className="erp-type-helper-text max-w-[240px] text-[var(--text-muted)]">
                {t("pos.emptyCartDesc")}
              </p>
            </div>
          ) : (
            <>
              {(() => {
                let normalizedIdx = 0;
                return cartLines.map((row, index) => {
                  const prodId = row.productId.trim();
                  const prod = prodId ? productMap.get(prodId) : undefined;
                  const baseUnitOption = prod ? unitMap.get(prod.baseUnitId) : undefined;
                  const isActiveNormalized = Boolean(prodId && row.quantity.trim());
                  const matchedPreviewLine =
                    isTotalsFresh && effectivePreview && isActiveNormalized
                      ? effectivePreview.lines[normalizedIdx]
                      : undefined;
                  if (isActiveNormalized) {
                    normalizedIdx += 1;
                  }
                  const lineStockIssue = prodId
                    ? cartStockEvaluation.issuesByProductId.get(prodId)
                    : undefined;

                  return (
                    <PosCartLineItem
                      key={row.key}
                      row={row}
                      index={index}
                      product={prod}
                      baseUnitOption={baseUnitOption}
                      matchedPreviewLine={matchedPreviewLine}
                      lineStockIssue={lineStockIssue}
                      currency={currency}
                      currencyScale={currencyScale}
                      quantityScale={quantityScale}
                      isEditing={editingLineKey === row.key}
                      isSwipedOpen={swipedLineKey === row.key}
                      labels={{
                        deleteAction: t("actions.delete"),
                        doneAction: t("actions.done"),
                        loadingAction: t("actions.loading"),
                        quantityCol: t("table.quantity"),
                        unitCol: t("table.unit"),
                        unitPriceLabel: t("pos.unitPrice"),
                        catalogPriceLabel: t("pos.catalogPriceLabel"),
                        editLineDetails: t("pos.editLineDetails"),
                        itemDiscountLabel: t("pos.itemDiscountLabel"),
                        itemDiscountAmountShort: t("pos.itemDiscountAmountShort"),
                        itemDiscountPercentShort: t("pos.itemDiscountPercentShort"),
                        clearItemDiscount: t("pos.clearItemDiscount"),
                        removeLineLabel: t("pos.removeLineLabel", { n: index + 1 }),
                        decreaseQtyLabel: t("pos.decreaseQtyLabel", { n: index + 1 }),
                        increaseQtyLabel: t("pos.increaseQtyLabel", { n: index + 1 }),
                        outOfStockCue: t("pos.cartLineOutOfStockCue", {
                          unit: lineStockIssue?.baseUnitCode ?? "",
                        }),
                        insufficientStockCue: t("pos.cartLineInsufficientStockCue"),
                      }}
                      onToggleEdit={handleToggleEditLine}
                      onSwipeOpenChange={setSwipedLineKey}
                      onUpdateLine={updateCartLine}
                      onRemoveLine={handleRemoveCartLine}
                    />
                  );
                });
              })()}
            </>
          )}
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
                className="erp-type-helper-text flex min-w-0 flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-1.5 font-medium text-[var(--status-warning-fg)]"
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
                    className="min-h-[max(1.75rem,var(--target-size))] shrink-0 px-2 py-1"
                  >
                    {drawerGateCopy.actionLabel}
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-1 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)]/75 px-2.5 py-1.5">
              {isTotalsFresh && effectivePreview ? (
                <>
                  <div className="erp-type-caption hidden min-w-0 items-baseline justify-between gap-2 text-[var(--text-secondary)] tabular-nums [@media(min-height:800px)]:flex">
                    <span className="truncate">{t("table.subtotal")}</span>
                    <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                      {formatMoneyDisplay(effectivePreview.subtotal, currencyScale, currency)}
                    </span>
                  </div>
                  {compareDecimal(effectivePreview.lineDiscountTotal, "0") > 0 ? (
                    <div className="erp-type-caption flex min-w-0 items-baseline justify-between gap-2 text-[var(--text-secondary)] tabular-nums">
                      <span className="truncate">{t("pos.itemDiscountsTotal")}</span>
                      <span className="shrink-0 font-semibold text-[var(--status-warning-fg)]">
                        -
                        {formatMoneyDisplay(
                          effectivePreview.lineDiscountTotal,
                          currencyScale,
                          currency,
                        )}
                      </span>
                    </div>
                  ) : null}
                  {compareDecimal(effectivePreview.invoiceDiscountAmount, "0") > 0 ? (
                    <div className="erp-type-caption flex min-w-0 items-baseline justify-between gap-2 text-[var(--text-secondary)] tabular-nums">
                      <span className="truncate">{t("pos.billDiscountLabel")}</span>
                      <span className="shrink-0 font-semibold text-[var(--status-warning-fg)]">
                        -
                        {formatMoneyDisplay(
                          effectivePreview.invoiceDiscountAmount,
                          currencyScale,
                          currency,
                        )}
                      </span>
                    </div>
                  ) : null}
                  {compareDecimal(effectivePreview.taxTotal, "0") > 0 ? (
                    <div className="erp-type-caption flex min-w-0 items-baseline justify-between gap-2 text-[var(--text-secondary)] tabular-nums">
                      <span className="truncate">{t("table.tax")}</span>
                      <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                        {formatMoneyDisplay(effectivePreview.taxTotal, currencyScale, currency)}
                      </span>
                    </div>
                  ) : null}
                  <div className="hidden border-t border-[var(--border-subtle)] pt-1 [@media(min-height:800px)]:block" />
                </>
              ) : null}
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                <span className="erp-type-body-strong font-semibold text-[var(--text-primary)]">
                  {t("table.grandTotal")}
                </span>
                {renderGrandTotalAmount(false)}
              </div>
            </div>
            <Button
              type="button"
              size="lg"
              ref={continueRef}
              data-testid="pos-continue-checkout"
              onClick={goToPayStep}
              className="erp-touch-primary w-full rounded-[var(--radius-pill)]"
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
            className="erp-step-forward pos-register-checkout pos-register-checkout--fill min-w-0 space-y-2.5 scroll-pb-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 pt-2 pb-2.5 @[365px]/cart:px-3.5 @[365px]/cart:pt-2.5 @[365px]/cart:pb-3"
          >
            {/* 1. Payment Method Header + Vela Pill Group */}
            <div className="space-y-2">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="erp-type-label min-w-0 truncate font-semibold text-[var(--text-secondary)]">
                  {t("table.paymentMethod")}
                </span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="xs"
                  aria-label={t("actions.addTender")}
                  title={t("actions.addTender")}
                  className="erp-compact-hit erp-type-label min-h-[max(1.75rem,var(--target-size))] shrink-0 px-2 py-1 font-medium"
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
                  <span>+ {t("pos.splitPaymentShort")}</span>
                </Button>
              </div>

              <div
                role="group"
                aria-label={t("pos.quickPayLabel")}
                data-testid="pos-payment-method-chips"
                className="flex flex-wrap items-center gap-2"
              >
                {filterEnabledPaymentMethods(
                  posLoyaltyQuery.data?.programActive
                    ? ([
                        "CASH",
                        "MMQR",
                        "KPAY",
                        "BANK_TRANSFER",
                        "CARD",
                        "CREDIT_NOTE",
                        "LOYALTY",
                      ] as const)
                    : (["CASH", "MMQR", "KPAY", "BANK_TRANSFER", "CARD", "CREDIT_NOTE"] as const),
                  configuredPaymentMethods,
                ).map((method) => {
                  const active = activeTargetMethod === method;
                  const defaultChipLabel =
                    method === "LOYALTY"
                      ? localizeStatus("LOYALTY")
                      : t(QUICK_PAY_CHIP_KEYS[method]);
                  const chipLabel = resolveTenantPaymentMethodLabel(
                    configuredPaymentMethods,
                    method,
                    defaultChipLabel,
                  );
                  const myanmarClass = myanmarScriptClassName(chipLabel);
                  return (
                    <button
                      key={method}
                      type="button"
                      data-testid={`pos-chip-${method}`}
                      aria-pressed={active}
                      title={chipLabel}
                      onClick={() => handleSelectQuickPayChip(method)}
                      className={`pos-pay-pill max-w-full focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] ${myanmarClass ?? ""}`}
                    >
                      <span className="min-w-0 break-words">{chipLabel}</span>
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
                const effectiveTenderMethod = resolveEffectiveTenderMethod(tender.paymentMethod);
                const showTenderRef =
                  effectiveTenderMethod !== "CASH" ||
                  Boolean(tender.referenceNo.trim()) ||
                  Boolean(expandedTenderRefs[tender.key]);
                const isSplitMode = tenders.length > 1;
                const isActiveSplitLine = isSplitMode && activeTargetTenderKey === tender.key;
                return (
                  <div
                    key={tender.key}
                    onFocus={() => setActiveTenderKey(tender.key)}
                    className={`group/tender border transition-colors focus-within:border-[var(--accent-interactive)] focus-within:bg-[var(--bg-surface)] focus-within:ring-2 focus-within:ring-[var(--focus-ring)]/20 ${
                      showTenderRef
                        ? "rounded-[var(--radius-card)]"
                        : isSplitMode
                          ? "rounded-[var(--radius-card)] @[376px]/cart:rounded-[var(--radius-pill)]"
                          : "rounded-[var(--radius-pill)]"
                    } ${
                      isActiveSplitLine
                        ? "border-[var(--accent-interactive)]/45 bg-[var(--bg-surface)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-input)] hover:border-[var(--border-default)]"
                    }`}
                  >
                    <div
                      className={
                        isSplitMode
                          ? "flex min-h-[var(--control-height-md)] min-w-0 flex-wrap items-center gap-x-1 gap-y-1 px-2 py-1 @[376px]/cart:flex-nowrap @[376px]/cart:gap-y-0 @[376px]/cart:px-1.5 @[376px]/cart:py-0.5"
                          : "flex min-h-[var(--control-height-md)] min-w-0 items-center gap-1 px-1.5 py-0.5"
                      }
                    >
                      {isSplitMode ? (
                        <>
                          <div className="order-1 flex min-w-0 flex-1 items-center @[376px]/cart:flex-none">
                            <Label htmlFor={`tender-method-${tender.key}`} className="sr-only">
                              {t("table.method")} #{idx + 1}
                            </Label>
                            <GlassSelect
                              id={`tender-method-${tender.key}`}
                              ariaLabel={`${t("table.method")} #${idx + 1}`}
                              variant="pill"
                              value={effectiveTenderMethod}
                              options={filterEnabledPaymentMethods(
                                posLoyaltyQuery.data?.programActive
                                  ? ([
                                      "CASH",
                                      "MMQR",
                                      "KPAY",
                                      "BANK_TRANSFER",
                                      "CARD",
                                      "CREDIT_NOTE",
                                      "LOYALTY",
                                      "OTHER",
                                    ] as const)
                                  : ([
                                      "CASH",
                                      "MMQR",
                                      "KPAY",
                                      "BANK_TRANSFER",
                                      "CARD",
                                      "CREDIT_NOTE",
                                      "OTHER",
                                    ] as const),
                                configuredPaymentMethods,
                              ).map((method) => ({
                                value: method,
                                label: resolveTenantPaymentMethodLabel(
                                  configuredPaymentMethods,
                                  method,
                                  localizeStatus(method),
                                ),
                              }))}
                              onValueChange={(nextMethod) => {
                                setActiveTenderKey(tender.key);
                                setTenders((prev) =>
                                  prev.map((row) =>
                                    row.key === tender.key
                                      ? { ...row, paymentMethod: nextMethod as PayMethod }
                                      : row,
                                  ),
                                );
                              }}
                              className="w-full @[376px]/cart:w-[7.25rem]"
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
                                  ? { ...row, amount: normalizeMyanmarDigits(event.target.value) }
                                  : row,
                              ),
                            );
                          }}
                          placeholder="0"
                          className="pos-inline-bare-input erp-type-body min-h-[max(2rem,var(--target-size))] min-w-0 flex-1 rounded-[var(--radius-pill)] border-0 bg-transparent px-1.5 py-1 text-right font-semibold text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)] focus:outline-none"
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
                            className={`erp-compact-hit erp-type-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] shrink-0 items-center justify-center rounded-[var(--radius-button)] px-2 py-1 font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-45 ${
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
                            className="erp-compact-hit erp-type-label inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] shrink-0 items-center justify-center rounded-[var(--radius-button)] px-1.5 py-1 font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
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
                            className="erp-compact-hit inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)]/70 transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] [@media(pointer:coarse)]:size-[26px]"
                          >
                            <X className="size-3.5 shrink-0" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {showTenderRef ? (
                      <div className="flex min-w-0 items-center gap-2 border-t border-[var(--border-subtle)]/70 px-3 py-1">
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
                          className="pos-inline-bare-input erp-type-table-cell min-h-[max(2rem,var(--target-size))] w-full min-w-0 rounded-[var(--radius-pill)] border-0 bg-transparent px-1 py-1 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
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

            {/* 3. Balanced, Optical-Aligned Change Due / Settlement Chamber */}
            <div
              data-testid="pos-tender-settlement-summary"
              className={`pos-change-chamber border px-3 py-2 ${
                settlementSummary.changeDue || settlementSummary.isSettledExact
                  ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                  : settlementSummary.balanceDue
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
              }`}
            >
              {(() => {
                const isSuccess = Boolean(
                  settlementSummary.changeDue || settlementSummary.isSettledExact,
                );
                const isWarning = Boolean(settlementSummary.balanceDue && !isSuccess);
                const primaryLabel = settlementSummary.changeDue
                  ? t("pos.changeDue")
                  : settlementSummary.isSettledExact
                    ? t("pos.settledExact")
                    : settlementSummary.balanceDue
                      ? t("pos.balanceDue")
                      : t("pos.paidTotal");
                const primaryAmount =
                  settlementSummary.changeDue ??
                  settlementSummary.balanceDue ??
                  settlementSummary.paidTotal;

                return (
                  <div className="space-y-1.5">
                    <div className="grid min-h-[30px] min-w-0 items-center gap-x-2.5 gap-y-1 [grid-template-columns:auto_minmax(0,1fr)_auto]">
                      <span
                        aria-hidden="true"
                        className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${
                          isSuccess
                            ? "bg-[var(--status-success-fg)] text-[var(--bg-surface)]"
                            : isWarning
                              ? "bg-[var(--status-warning-fg)] text-[var(--bg-surface)]"
                              : "bg-[var(--text-muted)]/20 text-[var(--text-secondary)]"
                        }`}
                      >
                        {isWarning ? (
                          <AlertTriangle className="size-3.5 shrink-0" />
                        ) : (
                          <Check className="size-3.5 shrink-0" strokeWidth={2.25} />
                        )}
                      </span>
                      <span
                        data-testid="pos-settlement-label"
                        className="erp-type-navigation-label min-w-0 break-words font-semibold text-current"
                      >
                        {primaryLabel}
                      </span>

                      <div
                        data-testid="pos-settlement-amount"
                        className="inline-flex shrink-0 items-baseline gap-1 font-sans whitespace-nowrap tabular-nums @max-[300px]/cart:col-span-2 @max-[300px]/cart:col-start-2 @max-[300px]/cart:justify-self-end"
                      >
                        <span className="pos-change-amount font-bold tracking-[-0.025em]">
                          {formatMoneyDisplay(primaryAmount, currencyScale, "")}
                        </span>{" "}
                        <span className="erp-type-label text-current opacity-80">{currency}</span>
                      </div>
                    </div>

                    {settlementSummary.changeDue || settlementSummary.balanceDue ? (
                      <div className="erp-type-caption flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-current/15 pt-1 text-current/80 tabular-nums">
                        <span className="min-w-0 break-words">{t("pos.paidTotal")}</span>
                        <span className="shrink-0 font-semibold">
                          {formatMoneyDisplay(settlementSummary.paidTotal, currencyScale, currency)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })()}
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
              overrideToken && overrideHash === effectivePreview.cartPayloadHash ? (
                <Alert
                  variant="success"
                  className="py-2"
                  data-testid="pos-discount-override-approved-alert"
                >
                  <AlertDescription className="erp-type-helper-text font-medium text-[var(--text-primary)]">
                    {t("pos.overrideAuthorizedBy", {
                      name: overrideApprovedBy ?? t("pos.managerFallback"),
                    })}
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert
                  variant="warning"
                  className="py-2"
                  data-testid="pos-discount-override-required-alert"
                  action={
                    <Button
                      type="button"
                      size="xs"
                      variant="floating"
                      data-testid="pos-request-override-btn"
                      onClick={() => setOverrideModalOpen(true)}
                    >
                      <KeyRound
                        className="size-3 shrink-0 text-[var(--icon-signal-warning)]"
                        aria-hidden="true"
                      />
                      <span>{t("pos.requestManagerOverride")}</span>
                    </Button>
                  }
                >
                  <AlertDescription className="erp-type-helper-text text-[var(--text-primary)]">
                    {t("pos.discountExceedsCap")}
                  </AlertDescription>
                </Alert>
              )
            ) : null}

            {/* 4. Discount & Sale Notes Disclosure (collapsed by default) */}
            <details
              className="erp-disclosure"
              open={discountOpen}
              onToggle={(event) => setDiscountOpen(event.currentTarget.open)}
            >
              <summary className="px-3 py-1.5">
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
              <div className="space-y-2 p-2">
                <div className="grid gap-2 sm:grid-cols-3 sm:items-end">
                  <div className="space-y-1">
                    <Label htmlFor="pos-disc-type">{t("pos.invoiceDiscountTypeLabel")}</Label>
                    <Select
                      id="pos-disc-type"
                      value={discountType}
                      className="min-h-[max(var(--control-height-md),var(--target-size))]"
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
                      className="erp-type-table-cell min-h-[max(var(--control-height-md),var(--target-size))] py-1 tabular-nums"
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
                      className="erp-type-table-cell min-h-[max(var(--control-height-md),var(--target-size))] py-1"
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
                    className="erp-type-table-cell min-h-[max(var(--control-height-md),var(--target-size))] py-1"
                  />
                </div>

                {normalizedDiscount ? (
                  <div className="erp-type-helper-text flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control-web)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-1 text-[var(--accent-interactive)]">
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
                      <span className="text-[var(--text-secondary)]">
                        {normalizedDiscount.reason}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {effectivePreview ? (
                  <div
                    className={`erp-type-helper-text space-y-1 border-t border-[var(--border-subtle)] pt-1.5 ${
                      isTotalsFresh ? "text-[var(--text-secondary)]" : "text-[var(--text-muted)]"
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
                      <div className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate">{t("pos.linePriceAdjustments")}</span>
                        <span className="shrink-0 font-sans tabular-nums">
                          -
                          {formatMoneyDisplay(
                            effectivePreview.linePriceReductionTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate">{t("pos.itemDiscountsTotal")}</span>
                        <span className="shrink-0 font-sans tabular-nums">
                          -
                          {formatMoneyDisplay(
                            effectivePreview.lineDiscountTotal,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate">{t("pos.billDiscountLabel")}</span>
                        <span className="shrink-0 font-sans tabular-nums">
                          -
                          {formatMoneyDisplay(
                            effectivePreview.invoiceDiscountAmount,
                            currencyScale,
                            currency,
                          )}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate">{t("table.tax")}</span>
                        <span className="shrink-0 font-sans tabular-nums">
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
            className="pos-register-footer space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] @[365px]/cart:px-3.5 [@media(min-height:760px)]:pt-2.5 [@media(min-height:760px)]:pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
          >
            {drawerSaleGate.blocked && drawerGateCopy ? (
              <div
                data-testid="pos-checkout-drawer-blocked"
                role="alert"
                className="erp-type-helper-text min-w-0 space-y-1.5 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[var(--status-danger-fg)] [@media(max-height:759px)]:flex [@media(max-height:759px)]:flex-wrap [@media(max-height:759px)]:items-center [@media(max-height:759px)]:justify-between [@media(max-height:759px)]:gap-1.5 [@media(max-height:759px)]:space-y-0 [@media(min-height:760px)]:py-2"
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
                    className="erp-type-label min-h-[max(1.75rem,var(--target-size))] shrink-0 gap-1 border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--text-primary)]"
                  >
                    <Banknote
                      className="size-3.5 shrink-0 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>{drawerGateCopy.actionLabel}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div
              data-testid="pos-grand-total-display"
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 tabular-nums"
            >
              <span className="erp-type-body shrink-0 font-medium text-[var(--text-secondary)]">
                {t("table.grandTotal")}
              </span>
              {renderGrandTotalAmount(true)}
            </div>
            <Button
              type="submit"
              size="lg"
              data-testid="pos-complete-checkout-btn"
              className="erp-touch-primary w-full gap-1.5 rounded-[var(--radius-pill)]"
              disabled={isCheckoutDisabled}
            >
              <Printer className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">
                {checkoutMutation.isPending ? t("pos.processing") : t("pos.completeCheckout")}
              </span>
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

      {/* Unified Compact Counter Session, Customer & Actions Context Bar (Portaled into AdminUtilityBar on Desktop xl+) */}
      {(() => {
        const activeCashSession = occupancy.ownSession;
        const pendingHandover = occupancy.pendingHandover;
        const primaryOther = occupancy.primaryOtherSession;

        const shiftStatusBadge = activeCashSession ? (
          <StatusBadge
            tone="success"
            label={`${activeCashSession.sessionNumber} · ${activeCashSession.cashDrawerName}`}
            title={`${activeCashSession.sessionNumber} · ${activeCashSession.cashDrawerName}`}
            className="max-w-[16rem] min-w-0 wide:max-w-[22rem] [&>span:last-child]:min-w-0 [&>span:last-child]:truncate"
          />
        ) : occupancy.state === "OCCUPIED_NO_FREE_DRAWER" && primaryOther ? (
          <StatusBadge
            data-testid="pos-drawer-occupied-badge"
            tone="danger"
            title={t("pos.askCashierToHandover", {
              cashierName: primaryOther.cashierName,
            })}
            label={`${primaryOther.cashDrawerCode} ${t("pos.drawerOpenBy", {
              cashierName: primaryOther.cashierName,
            })} (${primaryOther.sessionNumber})`}
            className="max-w-[16rem] min-w-0 wide:max-w-[22rem] [&>span:last-child]:min-w-0 [&>span:last-child]:truncate"
          />
        ) : occupancy.state === "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER" && primaryOther ? (
          <StatusBadge
            data-testid="pos-drawer-partial-badge"
            tone="info"
            title={`${primaryOther.cashDrawerCode} ${t("pos.drawerOpenBy", { cashierName: primaryOther.cashierName })}`}
            label={`${primaryOther.cashDrawerCode} · ${t(
              occupancy.freeDrawerCount === 1 ? "pos.freeDrawerSingular" : "pos.freeDrawerPlural",
              { count: occupancy.freeDrawerCount },
            )}`}
            className="max-w-[16rem] min-w-0 wide:max-w-[22rem] [&>span:last-child]:min-w-0 [&>span:last-child]:truncate"
          />
        ) : (
          <StatusBadge
            tone="warning"
            title={
              pendingHandover
                ? `${t("cash.pendingHandoverTitle")} (${pendingHandover.sessionNumber} · ${pendingHandover.cashierName})`
                : t("cash.drawerClosedBanner")
            }
            label={pendingHandover ? t("cash.pendingHandoverTitle") : t("pos.drawerClosedShort")}
          />
        );

        const shiftActionButtons =
          activeCashSession && canOperateCashSession ? (
            <>
              <Button
                type="button"
                size="xs"
                variant="outline"
                data-testid="pos-cash-movement-trigger"
                aria-label={t("cash.cashMovementButton")}
                title={t("cash.cashMovementButton")}
                onClick={() => setMovementCashDialog(true)}
                className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1"
              >
                <Plus className="size-3 shrink-0" aria-hidden="true" />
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
                className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1"
              >
                <Clock className="size-3 shrink-0" aria-hidden="true" />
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
                className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1"
              >
                <Banknote className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("cash.manageOpenSessionsButton")}</span>
              </Button>
            ) : canOperateCashSession ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                data-testid="pos-view-drawer-status-trigger"
                onClick={() => router.push("/admin/cash")}
                className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1"
              >
                <Banknote className="size-3.5 shrink-0" aria-hidden="true" />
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
              className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2.5 py-1"
            >
              <Banknote
                className="size-3.5 shrink-0 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <span>{t("pos.openSessionShort")}</span>
            </Button>
          ) : null;

        const branchSelectControl = showBranchSelector ? (
          <div className="flex min-w-[120px] max-w-[180px] items-center">
            <Label htmlFor="pos-branch" className="sr-only">
              {t("table.branch")}
            </Label>
            <Select
              id="pos-branch"
              value={effectiveBranchId}
              containerClassName="min-w-0 flex-1"
              className="erp-type-table-cell min-h-[max(1.75rem,var(--target-size))] py-1"
              onChange={(event) => setBranchId(event.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                </option>
              ))}
            </Select>
          </div>
        ) : null;

        if (canPortalShiftBar && headerSlot?.badgeHost && headerSlot?.actionsHost) {
          return (
            <>
              {createPortal(
                <span
                  data-testid="pos-cash-session-banner"
                  aria-label={t("pos.counterSessionLabel")}
                  className="inline-flex min-w-0 items-center gap-1.5"
                >
                  {shiftStatusBadge}
                </span>,
                headerSlot.badgeHost,
              )}
              {createPortal(
                <>
                  {branchSelectControl}
                  {shiftActionButtons}
                </>,
                headerSlot.actionsHost,
              )}
            </>
          );
        }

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

              {shiftStatusBadge}
              {shiftActionButtons}
            </div>

            {/* Right: Branch (if multi-branch) + Staff Switch (Customer Picker now anchored inside Active Cart) */}
            {showBranchSelector ||
            posPinActive ||
            isBoundTerminalForTenant(boundTerminal, session?.tenant?.domainCode) ? (
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                {branchSelectControl}

                {posPinActive ||
                isBoundTerminalForTenant(boundTerminal, session?.tenant?.domainCode) ? (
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
                    className="min-h-[max(1.75rem,var(--target-size))] gap-1 px-2 py-1 text-[var(--accent-interactive)]"
                  >
                    <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t("counter.switchStaffButton")}</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      })()}

      {drawerSaleGate.blocked && drawerGateCopy ? (
        <Alert
          variant="destructive"
          role="alert"
          data-testid="pos-drawer-closed-alert"
          className="py-2"
          action={
            drawerGateCopy.actionLabel && drawerGateCopy.onAction ? (
              <Button
                type="button"
                size="sm"
                variant="floating"
                data-testid="pos-drawer-closed-alert-action"
                onClick={drawerGateCopy.onAction}
              >
                <Banknote
                  className="size-3.5 shrink-0 text-[var(--icon-signal-danger)]"
                  aria-hidden="true"
                />
                <span>{drawerGateCopy.actionLabel}</span>
              </Button>
            ) : undefined
          }
        >
          <AlertTitle className="erp-type-body-strong">
            <span>{drawerGateCopy.title}</span>
          </AlertTitle>
          <AlertDescription className="erp-type-helper-text">
            {drawerGateCopy.description}
          </AlertDescription>
        </Alert>
      ) : null}

      {canReadInventory && branchStockQuery.isError ? (
        <Alert
          variant="destructive"
          role="alert"
          data-testid="pos-stock-error-alert"
          className="py-2"
          action={
            <Button
              type="button"
              size="sm"
              variant="floating"
              data-testid="pos-stock-retry-btn"
              disabled={branchStockQuery.isFetching}
              onClick={() => void branchStockQuery.refetch()}
            >
              <RefreshCw
                className="size-3.5 shrink-0 text-[var(--icon-signal-danger)]"
                aria-hidden="true"
              />
              <span>{t("actions.retry")}</span>
            </Button>
          }
        >
          <AlertTitle className="erp-type-body-strong">
            <span>{t("pos.stockLoadErrorTitle")}</span>
          </AlertTitle>
          <AlertDescription className="erp-type-helper-text">
            {t("pos.stockLoadErrorDesc")}
          </AlertDescription>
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
                      className="min-h-[max(2.25rem,var(--target-size))]"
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
                    className="erp-surface-subtle erp-type-caption hidden min-h-[1.75rem] shrink-0 items-center rounded-[var(--radius-pill)] px-2.5 py-1 font-medium text-[var(--text-secondary)] tabular-nums @[460px]:inline-flex"
                  >
                    {filteredCatalog.length}
                  </span>
                  <Button
                    type="button"
                    variant="floating"
                    size="sm"
                    aria-label={t("pos.scanBarcodeButton")}
                    title={t("pos.scanBarcodeButton")}
                    onClick={() => {
                      setBarcodeScannerOpen(true);
                    }}
                    className="min-h-[max(2.25rem,var(--target-size))] shrink-0 gap-1.5 px-2.5 @[430px]:px-3"
                    data-testid="pos-scan-barcode-btn"
                  >
                    <AppleBarcodeFillIcon className="size-3.5 shrink-0 text-[var(--icon-signal-success)]" />
                    <span className="hidden @[430px]:inline">{t("actions.scan")}</span>
                  </Button>

                  <div
                    role="group"
                    aria-label={t("pos.catalogLayoutLabel")}
                    data-mode={catalogViewMode}
                    data-testid="pos-view-toggle"
                    className="pos-view-lens"
                  >
                    <span className="pos-view-lens-thumb" aria-hidden="true" />
                    <button
                      type="button"
                      data-testid="pos-view-grid"
                      aria-label={t("pos.gridViewLabel")}
                      title={t("pos.gridViewLabel")}
                      aria-pressed={catalogViewMode === "grid"}
                      onClick={() => setCatalogViewMode("grid")}
                      className={`relative z-10 inline-flex items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] ${
                        catalogViewMode === "grid"
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="pos-view-list"
                      aria-label={t("pos.listViewLabel")}
                      title={t("pos.listViewLabel")}
                      aria-pressed={catalogViewMode === "list"}
                      onClick={() => setCatalogViewMode("list")}
                      className={`relative z-10 inline-flex items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] ${
                        catalogViewMode === "list"
                          ? "text-[var(--text-primary)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <List className="size-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </search>

                {categories.length > 0 ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <GlassSelect
                      testId="pos-category-dropdown"
                      ariaLabel={t("common.categories")}
                      placeholder={t("common.categories")}
                      variant="pill"
                      active={selectedCategoryId !== "ALL"}
                      value={selectedCategoryId === "ALL" ? "" : selectedCategoryId}
                      options={[
                        { value: "ALL", label: t("pos.allCategories") },
                        ...categories.map((cat) => ({
                          value: cat.id,
                          label: cat.name,
                        })),
                      ]}
                      onValueChange={(nextId) => setSelectedCategoryId(nextId || "ALL")}
                      className="max-w-[10.5rem] shrink-0 sm:max-w-[12rem]"
                    />
                    <div role="group" aria-label={t("table.category")} className="pos-cat-rail">
                      <button
                        type="button"
                        aria-pressed={selectedCategoryId === "ALL"}
                        onClick={() => setSelectedCategoryId("ALL")}
                        className="erp-chip inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>{t("pos.allCategories")}</span>
                        <span className="erp-type-caption text-current opacity-75 tabular-nums">
                          {categoryCounts.total}
                        </span>
                      </button>
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={selectedCategoryId === cat.id}
                          onClick={() => setSelectedCategoryId(cat.id)}
                          className={`erp-chip inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap ${
                            myanmarScriptClassName(cat.name) ?? ""
                          }`.trim()}
                        >
                          <span>{cat.name}</span>
                          <span className="erp-type-caption text-current opacity-75 tabular-nums">
                            {categoryCounts.byCategory.get(cat.id) ?? 0}
                          </span>
                        </button>
                      ))}
                    </div>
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
                {productsQuery.isLoading ? (
                  <PosCatalogSkeleton label={t("actions.loading")} />
                ) : productsQuery.isError ? (
                  <QueryErrorState
                    error={productsQuery.error}
                    title={t("errors.loadProducts")}
                    fallbackMessage={t("errors.loadProducts")}
                    isRetrying={productsQuery.isFetching}
                    onRetry={() => productsQuery.refetch()}
                    testId="pos-products-error"
                  />
                ) : filteredCatalog.length === 0 ? (
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    description={t("emptyStates.tryDifferentFilter")}
                  />
                ) : (
                  <PosCatalogGrid
                    products={filteredCatalog}
                    viewMode={catalogViewMode}
                    filterSignature={catalogFilterSignature}
                    inCartQtyMap={inCartQtyMap}
                    branchStockMap={branchStockMap}
                    stockReady={stockReady}
                    currency={currency}
                    currencyScale={currencyScale}
                    quantityScale={quantityScale}
                    outOfStockLowerLabel={t("common.outOfStockLower")}
                    inCartBadgeLabel={t("pos.inCartBadge")}
                    stockOutCueLabel={t("pos.stockOutCue")}
                    stockLowCueLabel={t("pos.stockLowCue")}
                    addShortLabel={t("pos.addToCartShort")}
                    productColumnLabel={t("table.product")}
                    stockColumnLabel={t("table.stock")}
                    priceColumnLabel={t("table.price")}
                    formatShowMoreLabel={formatShowMoreLabel}
                    onPickProduct={handleTilePick}
                  />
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
                className="erp-enter-subtle erp-mist-floating erp-lg-host erp-type-table-cell pointer-events-auto relative flex min-h-[52px] w-full max-w-md items-center justify-between gap-2.5 overflow-hidden rounded-[var(--radius-pill)] px-3.5 py-1.5 transition-[transform,scale,opacity] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[var(--motion-scale-press)] sm:px-4"
              >
                <GlassSurface kind="frosted" trackScroll />
                <span className="flex min-w-0 flex-1 items-center gap-2.5 text-left tabular-nums">
                  <ShoppingCart
                    className="size-4.5 shrink-0 text-[var(--accent-interactive)]"
                    aria-hidden="true"
                  />
                  <span className="flex min-w-0 flex-col items-start leading-snug">
                    <span className="erp-type-caption max-w-full truncate whitespace-nowrap font-medium text-[var(--text-secondary)]">
                      {cartItemCountLabel}
                    </span>
                    <span className="erp-type-body-strong max-w-full truncate whitespace-nowrap font-bold text-[var(--text-primary)]">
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
                  </span>
                </span>
                <span className="erp-btn-primary erp-type-button-label shrink-0 whitespace-nowrap rounded-[var(--radius-pill)] border px-3.5 py-1.5 font-semibold text-[var(--accent-primary-ink)]">
                  {t("pos.openCartAction")}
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
              <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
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

      {openCashDialog ? (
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
      ) : null}

      {closeCashDialog ? (
        <CashSessionCloseDialog
          open={closeCashDialog}
          sessionId={currentCashSessionQuery.data?.session?.id ?? null}
          defaultCloseReason={
            currentCashSessionQuery.data?.cashPolicy?.defaultCloseReason ?? "END_OF_DAY"
          }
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
      ) : null}

      {movementCashDialog ? (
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
      ) : null}

      <PosConfirmSaleModal
        open={confirmSaleOpen}
        isPending={checkoutMutation.isPending}
        subtotal={effectivePreview?.subtotal ?? "0"}
        lineDiscountTotal={effectivePreview?.lineDiscountTotal ?? "0"}
        invoiceDiscountAmount={effectivePreview?.invoiceDiscountAmount ?? "0"}
        discountTotal={effectivePreview?.discountTotal ?? "0"}
        taxTotal={effectivePreview?.taxTotal ?? "0"}
        grandTotal={effectivePreview?.grandTotal ?? "0"}
        currency={currency}
        currencyScale={currencyScale}
        quantityScale={quantityScale}
        customerName={
          selectedCustomer
            ? selectedCustomer.isWalkIn
              ? t("pos.walkInCustomer")
              : formatBilingualName(selectedCustomer.name, selectedCustomer.nameSecondary).primary
            : t("pos.walkInCustomer")
        }
        customerCode={selectedCustomer?.code ?? null}
        items={(effectivePreview?.lines ?? []).map((line, idx) => {
          const prod = productMap.get(line.productId);
          return {
            key: `${line.productId}-${line.unitId}-${idx}`,
            name: prod ? prod.name.trim().normalize("NFC") : line.descriptionSnapshot,
            quantity: line.quantity,
            unitCode: line.unitCode,
            unitPrice: line.actualUnitPrice,
            discountType: line.discountType ?? null,
            discountValue: line.discountValue ?? null,
            itemDiscountAmount: line.itemDiscountAmount,
            lineTotal: line.lineTotal,
          };
        })}
        itemsSummary={(() => {
          let totalQty = toDecimal("0");
          for (const line of normalizedLines) {
            try {
              totalQty = totalQty.plus(toDecimal(line.quantity));
            } catch {
              // Ignore partial entry
            }
          }
          const qtyFormatted = formatQuantityDisplay(totalQty.toString(), quantityScale).replace(
            /\.0+$/,
            "",
          );
          return t("pos.confirmSaleItemsSummary", {
            qty: `${qtyFormatted} ${totalQty.eq(1) ? t("pos.cartItemSingular") : t("pos.cartItemsSuffix")}`,
            lines: normalizedLines.length,
          });
        })()}
        paymentMethodSummary={(() => {
          const positiveTenders = tenders.filter((item) => parseSafePositiveAmount(item.amount));
          const displayTenders = positiveTenders.length > 0 ? positiveTenders : tenders;
          const uniqueLabels = Array.from(
            new Set(
              displayTenders.map((row) => {
                const eff = resolveEffectiveTenderMethod(row.paymentMethod);
                return resolveTenantPaymentMethodLabel(
                  configuredPaymentMethods,
                  eff,
                  localizeStatus(eff),
                );
              }),
            ),
          );
          return uniqueLabels.join(" + ");
        })()}
        saleNotes={saleNotes}
        paidTotal={settlementSummary.paidTotal}
        changeDue={settlementSummary.changeDue}
        balanceDue={settlementSummary.balanceDue}
        isSettledExact={settlementSummary.isSettledExact}
        printReceipt={printReceiptOnConfirm}
        onPrintReceiptChange={setPrintReceiptOnConfirm}
        onClose={() => setConfirmSaleOpen(false)}
        onConfirm={handleConfirmAndPostSale}
      />

      {printInvoiceId ? (
        <InvoicePrintDialog
          invoiceId={printInvoiceId}
          open={Boolean(printInvoiceId)}
          onClose={() => setPrintInvoiceId(null)}
        />
      ) : null}

      {/* Held Carts Modal */}
      <ModalDialog
        open={heldCartsOpen}
        onClose={() => setHeldCartsOpen(false)}
        title={t("pos.parkedCarts")}
        description={t("pos.parkedDrawerDesc")}
        testId="pos-held-carts-dialog"
      >
        {heldCarts.length === 0 ? (
          <EmptyState title={t("pos.parkedCarts")} description={t("pos.parkedDrawerEmptyDesc")} />
        ) : (
          <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
            {heldCarts.map((held, index) => {
              const itemCountText = formatCartItemCountLabel(
                held.itemCount,
                t("pos.cartItemSingular"),
                t("pos.cartItemsSuffix"),
              );
              return (
                <div
                  key={held.id}
                  data-testid={`pos-held-cart-item-${index}`}
                  className="erp-surface-subtle flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3"
                >
                  <div className="min-w-0 basis-52 flex-1 space-y-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <StatusBadge status="PARKED" label={held.label} />
                      <span className="erp-type-body-strong min-w-0 truncate text-[var(--text-primary)]">
                        {held.customerNameSnapshot}
                      </span>
                      <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                        · {itemCountText}
                      </span>
                    </div>
                    {held.previewSkus.length > 0 ? (
                      <p className="erp-type-helper-text truncate text-[var(--text-secondary)]">
                        {held.previewSkus.join(" · ")}
                      </p>
                    ) : null}
                    {held.draft.saleNotes.trim() ? (
                      <p className="erp-type-helper-text truncate text-[var(--text-muted)]">
                        {held.draft.saleNotes}
                      </p>
                    ) : null}
                    <p className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                      {formatDisplayDateTime(held.heldAt, locale, tenantTimezone)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      data-testid={`pos-held-cart-discard-${index}`}
                      onClick={() => {
                        discardHeldPosCart(cartStorageKey, held.id);
                        pushToast({
                          title: t("pos.discardedParkedSuccess", { saleNumber: held.label }),
                          variant: "info",
                        });
                      }}
                      className="min-h-[max(1.75rem,var(--target-size))] text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                    >
                      {t("actions.remove")}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      data-testid={`pos-held-cart-resume-${index}`}
                      onClick={() => handleResumeHeldCart(held.id)}
                      className="min-h-[max(1.75rem,var(--target-size))]"
                    >
                      {t("pos.resumeParked")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ModalDialog>

      {barcodeScannerOpen ? (
        <BarcodeScannerModal
          open={barcodeScannerOpen}
          onClose={() => {
            setBarcodeScannerOpen(false);
          }}
          mode="pos"
          onScan={(code) => handleBarcodeLookup(code)}
        />
      ) : null}

      {barcodePickerState ? (
        <PosBarcodePickerModal
          open={Boolean(barcodePickerState)}
          queryCode={barcodePickerState.code}
          matches={barcodePickerState.matches}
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
      ) : null}

      {creditLimitModal ? (
        <ManagerApprovalModal
          open={Boolean(creditLimitModal)}
          onClose={() => setCreditLimitModal(null)}
          action="CREDIT_LIMIT_OVERRIDE"
          branchId={effectiveBranchId}
          binding={{
            customerId: creditLimitModal.customerId,
            projectedTotalAr: creditLimitModal.projectedTotalAr,
          }}
          title={t("pos.creditLimitModalTitle")}
          description={t("pos.creditLimitModalDesc", {
            customerName: creditLimitModal.customerName,
            projectedAr: formatMoneyDisplay(
              creditLimitModal.projectedTotalAr,
              currencyScale,
              currency,
            ),
            creditLimit: formatMoneyDisplay(creditLimitModal.creditLimit, currencyScale, currency),
          })}
          onApproved={(approval) => {
            setCreditLimitModal(null);
            checkoutMutation.mutate(approval.approvalToken);
          }}
        />
      ) : null}
    </div>
  );
}
