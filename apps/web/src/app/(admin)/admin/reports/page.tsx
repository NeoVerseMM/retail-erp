"use client";

import type { components } from "@retail-erp/api-client";
import { toDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import {
  FilterDropdown,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  type CsvCellValue,
  downloadCsv,
  fetchAllInventoryValuationItems,
  mapInventoryValuationCsvRows,
} from "@/features/reports/report-export";
import { useI18n } from "@/i18n/i18n-provider";
import {
  apiClient,
  extractApiErrorMessage,
  formatLocalizedApiError,
  toApiClientError,
} from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { formatQuantityDisplay } from "@/lib/money";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

const ProfitLossTab = dynamic(
  () => import("@/features/reports/report-tabs").then((mod) => mod.ProfitLossTab),
  { ssr: false },
);
const PurchasesReportTab = dynamic(
  () => import("@/features/reports/report-tabs").then((mod) => mod.PurchasesReportTab),
  { ssr: false },
);
const CashFlowTab = dynamic(
  () => import("@/features/reports/report-tabs").then((mod) => mod.CashFlowTab),
  { ssr: false },
);
const StockMovementsTab = dynamic(
  () => import("@/features/reports/report-tabs").then((mod) => mod.StockMovementsTab),
  { ssr: false },
);

type AgingBucketsDto = components["schemas"]["AgingBucketsDto"];
type ReportTabId =
  | "sales"
  | "pnl"
  | "purchases"
  | "cashflow"
  | "inventory"
  | "movements"
  | "ar"
  | "ap"
  | "expenses"
  | "loyalty";
type ReportRangePreset = "Today" | "7D" | "MTD" | "30D" | "90D";

const VALID_REPORT_TABS: ReadonlySet<ReportTabId> = new Set([
  "sales",
  "pnl",
  "purchases",
  "cashflow",
  "inventory",
  "movements",
  "ar",
  "ap",
  "expenses",
  "loyalty",
]);

function formatDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function defaultMonthRange(): { readonly from: string; readonly to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return { from: `${y}-${m}-01`, to: formatDateYmd(now) };
}

function resolveRangePreset(preset: ReportRangePreset): {
  readonly from: string;
  readonly to: string;
} {
  const now = new Date();
  const to = formatDateYmd(now);
  if (preset === "Today") {
    return { from: to, to };
  }
  if (preset === "MTD") {
    return defaultMonthRange();
  }
  const days = preset === "7D" ? 6 : preset === "30D" ? 29 : 89;
  const start = new Date(now);
  start.setDate(now.getDate() - days);
  return { from: formatDateYmd(start), to };
}

function computeBarPercent(value: string, maxValue: ReturnType<typeof toDecimal>): number {
  try {
    if (!maxValue.gt(0)) {
      return 0;
    }
    const dec = toDecimal(value);
    if (!dec.gt(0)) {
      return 0;
    }
    const pct = dec.div(maxValue).mul(100);
    if (pct.gte(100)) {
      return 100;
    }
    return Math.max(4, pct.toDecimalPlaces(1).toNumber());
  } catch {
    return 0;
  }
}

function findMaxDecimal(values: readonly string[]): ReturnType<typeof toDecimal> {
  let max = toDecimal("0");
  for (const val of values) {
    try {
      const dec = toDecimal(val);
      if (dec.gt(max)) {
        max = dec;
      }
    } catch {
      // Ignore malformed decimal strings.
    }
  }
  return max;
}

function AgingSummaryCards({
  summary,
  currency,
  scale,
}: {
  readonly summary: AgingBucketsDto;
  readonly currency: string;
  readonly scale: number;
}) {
  const { t } = useI18n();
  return (
    <MetricStrip
      ariaLabel={t("reports.agingSummaryAria")}
      columnsClassName="grid-cols-2 sm:grid-cols-3 wide:grid-cols-6"
      items={[
        {
          id: "aging-total",
          label: t("reports.agingTotalOutstanding"),
          value: formatMoneyDisplay(summary.totalOutstanding, scale, currency),
          tone: "accent",
        },
        {
          id: "aging-current",
          label: t("reports.agingCurrent"),
          value: formatMoneyDisplay(summary.current, scale, currency),
        },
        {
          id: "aging-1-30",
          label: t("reports.aging1To30"),
          value: formatMoneyDisplay(summary.days1To30, scale, currency),
        },
        {
          id: "aging-31-60",
          label: t("reports.aging31To60"),
          value: formatMoneyDisplay(summary.days31To60, scale, currency),
        },
        {
          id: "aging-61-90",
          label: t("reports.aging61To90"),
          value: formatMoneyDisplay(summary.days61To90, scale, currency),
          tone: "warning",
        },
        {
          id: "aging-90-plus",
          label: t("reports.aging90Plus"),
          value: formatMoneyDisplay(summary.days90Plus, scale, currency),
          tone: "danger",
        },
      ]}
    />
  );
}

export default function AdminReportsPage() {
  const { session, hasPermission } = useAuth();
  const { locale, t, localizeStatus } = useI18n();
  const { pushToast } = useToast();
  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const quantityScale = useTenantQuantityScale();
  const { getMethodLabel } = useTenantPaymentMethods();

  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const isExportingRef = useRef(false);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    };
  }, []);

  const reportTabs: ReadonlyArray<{ readonly id: ReportTabId; readonly label: string }> = [
    { id: "sales", label: t("reports.tabSales") },
    { id: "pnl", label: t("reports.tabPnl") },
    { id: "purchases", label: t("reports.tabPurchases") },
    { id: "cashflow", label: t("reports.tabCashFlow") },
    { id: "inventory", label: t("reports.tabInventory") },
    { id: "movements", label: t("reports.tabMovements") },
    { id: "ar", label: t("reports.tabAr") },
    { id: "ap", label: t("reports.tabAp") },
    { id: "expenses", label: t("table.expenses") },
    { id: "loyalty", label: t("reports.tabLoyalty") },
  ];

  const defaultRange = defaultMonthRange();

  const [activeTab, setActiveTab] = useState<ReportTabId>("sales");

  // Shared filters
  const [rangePreset, setRangePreset] = useState<ReportRangePreset | "CUSTOM">("MTD");
  const [branchId, setBranchId] = useState("");
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);
  const [asOfDate, setAsOfDate] = useState(defaultRange.to);

  function applyQuickRange(preset: ReportRangePreset): void {
    const resolved = resolveRangePreset(preset);
    setRangePreset(preset);
    setFromDate(resolved.from);
    setToDate(resolved.to);
  }

  // Inventory valuation filters
  const [invCategoryId, setInvCategoryId] = useState("");
  const [invLowStockOnly, setInvLowStockOnly] = useState(false);
  const [invSearch, setInvSearch] = useState("");
  const debouncedInvSearch = useDebouncedValue(invSearch, 250);
  const [invPage, setInvPage] = useState(1);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const searchParam = params.get("search") ?? "";
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      if (tabParam && VALID_REPORT_TABS.has(tabParam as ReportTabId)) {
        setActiveTab(tabParam as ReportTabId);
      }
      if (searchParam) {
        setInvSearch(searchParam);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const syncedReportUrlRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const params = new URLSearchParams();
    if (activeTab !== "sales") {
      params.set("tab", activeTab);
    }
    if (debouncedInvSearch.trim()) {
      params.set("search", debouncedInvSearch.trim());
    }
    const qs = params.toString();
    const nextUrl = qs ? `/admin/reports?${qs}` : "/admin/reports";
    if (syncedReportUrlRef.current === null) {
      syncedReportUrlRef.current = `${window.location.pathname}${window.location.search}`;
    }
    if (syncedReportUrlRef.current !== nextUrl) {
      syncedReportUrlRef.current = nextUrl;
      window.history.replaceState(null, "", nextUrl);
    }
  }, [activeTab, debouncedInvSearch]);

  // AR aging & Expenses specific filters
  const [includeHistoricalAr, setIncludeHistoricalAr] = useState(true);
  const [expCategoryId, setExpCategoryId] = useState("");

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canReadReports && canReadBranches,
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

  const productCategoriesQuery = useQuery({
    queryKey: ["reports-product-categories"],
    enabled:
      canReadReports && canReadProducts && (activeTab === "inventory" || activeTab === "movements"),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories", {
        params: { query: { includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("reports.loadProductCategoriesError")));
      }
      return data;
    },
  });

  const expenseCategoriesQuery = useQuery({
    queryKey: ["reports-expense-categories"],
    enabled: canReadReports && activeTab === "expenses",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expense-categories", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: true } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadExpenseCategories")));
      }
      return data.data;
    },
  });

  const salesQuery = useQuery({
    queryKey: ["report-sales-summary", { branchId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "sales",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/sales-summary", {
        params: {
          query: {
            branchId: branchId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadSalesError"), response.status);
      }
      return data;
    },
  });

  const inventoryQuery = useQuery({
    queryKey: [
      "report-inventory-valuation",
      { branchId, invCategoryId, invLowStockOnly, invSearch: debouncedInvSearch, invPage },
    ],
    enabled: canReadReports && activeTab === "inventory",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/inventory-valuation", {
        params: {
          query: {
            page: invPage,
            limit: 20,
            sortOrder: "asc",
            branchId: branchId || undefined,
            categoryId: invCategoryId || undefined,
            lowStockOnly: invLowStockOnly,
            search: debouncedInvSearch.trim() || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadInventoryError"), response.status);
      }
      return data;
    },
  });

  const arQuery = useQuery({
    queryKey: ["report-ar-aging", { branchId, asOfDate, includeHistoricalAr }],
    enabled: canReadReports && activeTab === "ar",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/ar-aging", {
        params: {
          query: {
            branchId: branchId || undefined,
            asOfDate: asOfDate || undefined,
            includeHistorical: includeHistoricalAr,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadArError"), response.status);
      }
      return data;
    },
  });

  const apQuery = useQuery({
    queryKey: ["report-ap-aging", { branchId, asOfDate }],
    enabled: canReadReports && activeTab === "ap",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/ap-aging", {
        params: {
          query: {
            branchId: branchId || undefined,
            asOfDate: asOfDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadApError"), response.status);
      }
      return data;
    },
  });

  const expensesQuery = useQuery({
    queryKey: ["report-expenses", { branchId, expCategoryId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "expenses",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/expenses", {
        params: {
          query: {
            branchId: branchId || undefined,
            categoryId: expCategoryId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadExpensesError"), response.status);
      }
      return data;
    },
  });

  const loyaltyQuery = useQuery({
    queryKey: ["report-loyalty", { fromDate, toDate }],
    enabled: canReadReports && activeTab === "loyalty",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/loyalty", {
        params: {
          query: {
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadLoyaltyError"), response.status);
      }
      return data;
    },
  });

  const profitLossQuery = useQuery({
    queryKey: ["report-profit-loss", { branchId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "pnl",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/profit-loss", {
        params: {
          query: {
            branchId: branchId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadPnlError"), response.status);
      }
      return data;
    },
  });

  const purchasesQuery = useQuery({
    queryKey: ["report-purchases-summary", { branchId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "purchases",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/purchases-summary", {
        params: {
          query: {
            branchId: branchId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadPurchasesError"), response.status);
      }
      return data;
    },
  });

  const cashFlowQuery = useQuery({
    queryKey: ["report-cash-flow", { branchId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "cashflow",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/cash-flow", {
        params: {
          query: {
            branchId: branchId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadCashFlowError"), response.status);
      }
      return data;
    },
  });

  const stockMovementsQuery = useQuery({
    queryKey: ["report-stock-movements", { branchId, invCategoryId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "movements",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/stock-movements", {
        params: {
          query: {
            branchId: branchId || undefined,
            categoryId: invCategoryId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("reports.loadMovementsError"), response.status);
      }
      return data;
    },
  });

  if (!canReadReports) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          title={t("pages.reports.title")}
          subtitle={t("pages.reports.subtitle")}
        />
        <PermissionDeniedAlert permission="reports.read" />
      </div>
    );
  }

  const branches = filterActiveBranches(branchesQuery.data);

  function handleTabKeyDown(index: number, key: string): void {
    if (key === "ArrowRight") {
      const next = reportTabs[(index + 1) % reportTabs.length];
      if (next) setActiveTab(next.id);
    } else if (key === "ArrowLeft") {
      const prev = reportTabs[(index - 1 + reportTabs.length) % reportTabs.length];
      if (prev) setActiveTab(prev.id);
    }
  }

  const showDateRange =
    activeTab === "sales" ||
    activeTab === "pnl" ||
    activeTab === "purchases" ||
    activeTab === "cashflow" ||
    activeTab === "movements" ||
    activeTab === "expenses" ||
    activeTab === "loyalty";
  const showAsOfDate = activeTab === "ar" || activeTab === "ap";
  const showBranch = activeTab !== "loyalty" && branches.length > 1;
  const showProductCategory = activeTab === "inventory" || activeTab === "movements";

  const activeTabLabel =
    reportTabs.find((tab) => tab.id === activeTab)?.label ?? t("reports.tabSales");
  const selectedBranch = branches.find((b) => b.id === branchId);
  const selectedBranchLabel = selectedBranch
    ? `${selectedBranch.code} — ${selectedBranch.name}`
    : t("filters.allBranches");

  const activeCsvPayload: {
    readonly filename: string;
    readonly headers: readonly string[];
    readonly rows: ReadonlyArray<ReadonlyArray<CsvCellValue>>;
  } | null = (() => {
    const dateTag = showAsOfDate ? asOfDate : `${fromDate}_to_${toDate}`;
    switch (activeTab) {
      case "sales":
        return salesQuery.data
          ? {
              filename: `report-sales-${dateTag}.csv`,
              headers: [
                t("table.date"),
                t("reports.colInvoices"),
                t("reports.colGrossSales"),
                t("reports.colReturns"),
                t("table.netSales"),
              ],
              rows: salesQuery.data.dailySeries.map((day) => [
                day.date,
                day.invoiceCount,
                day.salesTotal,
                day.returnsTotal,
                day.netSalesTotal,
              ]),
            }
          : null;
      case "pnl":
        return profitLossQuery.data
          ? profitLossQuery.data.monthlySeries.length > 0
            ? {
                filename: `report-profit-loss-${dateTag}.csv`,
                headers: [
                  t("reports.colMonth"),
                  t("reports.colNetRevenue"),
                  t("reports.colNetCogs"),
                  t("table.grossProfit"),
                  t("table.operatingExpenses"),
                  t("reports.colNetProfit"),
                  t("reports.colNetMargin"),
                ],
                rows: profitLossQuery.data.monthlySeries.map((row) => [
                  row.month,
                  row.netRevenueExTax,
                  row.netCogs,
                  row.grossProfit,
                  row.operatingExpenses,
                  row.netOperatingProfit,
                  `${row.netMarginPercent}%`,
                ]),
              }
            : {
                filename: `report-profit-loss-${dateTag}.csv`,
                headers: [t("reports.pnlStatementTitle"), t("table.amount")],
                rows: [
                  [t("reports.pnlLineGrossSales"), profitLossQuery.data.summary.grossSalesTotal],
                  [t("reports.pnlLineDiscounts"), profitLossQuery.data.summary.discountTotal],
                  [t("reports.pnlLineReturns"), profitLossQuery.data.summary.returnsTotal],
                  [t("reports.pnlLineNetSales"), profitLossQuery.data.summary.netSalesTotal],
                  [t("reports.pnlLineNetTax"), profitLossQuery.data.summary.netTaxTotal],
                  [t("reports.netRevenueExTax"), profitLossQuery.data.summary.netRevenueExTax],
                  [t("reports.pnlLineNetCogs"), profitLossQuery.data.summary.netCogs],
                  [t("table.grossProfit"), profitLossQuery.data.summary.grossProfit],
                  [
                    t("reports.pnlLineOperatingExpenses"),
                    profitLossQuery.data.summary.operatingExpensesTotal,
                  ],
                  [
                    t("reports.netOperatingProfit"),
                    profitLossQuery.data.summary.netOperatingProfit,
                  ],
                ],
              }
          : null;
      case "purchases":
        return purchasesQuery.data
          ? {
              filename: `report-purchases-${dateTag}.csv`,
              headers: [
                t("table.code"),
                t("table.supplier"),
                t("reports.colPos"),
                t("reports.colGrns"),
                t("reports.colGrossPurchases"),
                t("reports.colReturns"),
                t("table.netPurchases"),
                t("reports.colPaidInPeriod"),
                t("reports.colOpenAp"),
              ],
              rows: purchasesQuery.data.bySupplier.map((sup) => [
                sup.supplierCode,
                sup.supplierName,
                sup.purchaseCount,
                sup.grnCount,
                sup.grossPurchasesTotal,
                sup.returnsTotal,
                sup.netPurchasesTotal,
                sup.paidInPeriodTotal,
                sup.currentOutstandingAp,
              ]),
            }
          : null;
      case "cashflow":
        return cashFlowQuery.data
          ? {
              filename: `report-cash-flow-${dateTag}.csv`,
              headers: [
                t("table.businessDate"),
                t("table.code"),
                t("table.branch"),
                t("table.drawer"),
                t("table.cashier"),
                t("table.status"),
                t("table.openingFloat"),
                t("table.expected"),
                t("table.actual"),
                t("table.variance"),
              ],
              rows: cashFlowQuery.data.sessions.map((sess) => [
                sess.businessDate,
                sess.sessionNumber,
                sess.branchName,
                `${sess.drawerCode} — ${sess.drawerName}`,
                sess.cashierName,
                sess.status,
                sess.openingFloat,
                sess.expectedClosingCash ?? "",
                sess.actualClosingCash ?? "",
                sess.cashVariance ?? "",
              ]),
            }
          : null;
      case "inventory":
        return inventoryQuery.data
          ? {
              filename: `report-inventory-${formatDateYmd(new Date())}.csv`,
              headers: [
                t("table.branch"),
                t("table.sku"),
                t("table.product"),
                t("table.category"),
                t("table.onHand"),
                t("reports.colAvailable"),
                t("table.unit"),
                t("reports.colWac"),
                t("table.stockValue"),
                t("table.reorder"),
              ],
              rows: mapInventoryValuationCsvRows(inventoryQuery.data.data),
            }
          : null;
      case "movements":
        return stockMovementsQuery.data
          ? stockMovementsQuery.data.topMovedProducts.length > 0
            ? {
                filename: `report-stock-movements-${dateTag}.csv`,
                headers: [
                  t("table.sku"),
                  t("table.product"),
                  t("table.unit"),
                  t("reports.colUnitsIn"),
                  t("reports.colUnitsOut"),
                  t("reports.colNetDelta"),
                  t("table.onHand"),
                ],
                rows: stockMovementsQuery.data.topMovedProducts.map((prod) => [
                  prod.sku,
                  prod.productName,
                  prod.baseUnitCode,
                  prod.quantityIn,
                  prod.quantityOut,
                  prod.netQuantityDelta,
                  prod.currentOnHand,
                ]),
              }
            : {
                filename: `report-stock-movements-${dateTag}.csv`,
                headers: [
                  t("table.movementType"),
                  t("reports.colCount"),
                  t("reports.colUnitsIn"),
                  t("reports.colUnitsOut"),
                  t("reports.colNetDelta"),
                  t("reports.colInCost"),
                  t("reports.colOutCost"),
                ],
                rows: stockMovementsQuery.data.byMovementType.map((row) => [
                  row.movementType,
                  row.movementCount,
                  row.quantityIn,
                  row.quantityOut,
                  row.netQuantityDelta,
                  row.inCostValue,
                  row.outCostValue,
                ]),
              }
          : null;
      case "ar":
        return arQuery.data
          ? {
              filename: `report-ar-aging-${dateTag}.csv`,
              headers: [
                t("table.code"),
                t("table.customer"),
                t("reports.colOpenInv"),
                t("reports.agingCurrent"),
                t("reports.colDays1To30"),
                t("reports.colDays31To60"),
                t("reports.colDays61To90"),
                t("reports.colDays90Plus"),
                t("table.total"),
              ],
              rows: arQuery.data.customers.map((c) => [
                c.customerCode,
                c.customerName,
                c.openInvoiceCount,
                c.current,
                c.days1To30,
                c.days31To60,
                c.days61To90,
                c.days90Plus,
                c.totalOutstanding,
              ]),
            }
          : null;
      case "ap":
        return apQuery.data
          ? {
              filename: `report-ap-aging-${dateTag}.csv`,
              headers: [
                t("table.code"),
                t("table.supplier"),
                t("table.terms"),
                t("reports.colOpenPos"),
                t("reports.agingCurrent"),
                t("reports.colDays1To30"),
                t("reports.colDays31To60"),
                t("reports.colDays61To90"),
                t("reports.colDays90Plus"),
                t("table.total"),
              ],
              rows: apQuery.data.suppliers.map((s) => [
                s.supplierCode,
                s.supplierName,
                s.paymentTermsDays,
                s.openPurchaseCount,
                s.current,
                s.days1To30,
                s.days31To60,
                s.days61To90,
                s.days90Plus,
                s.totalOutstanding,
              ]),
            }
          : null;
      case "expenses":
        return expensesQuery.data
          ? {
              filename: `report-expenses-${dateTag}.csv`,
              headers: [
                t("table.category"),
                t("reports.colCount"),
                t("table.total"),
                t("table.share"),
              ],
              rows: expensesQuery.data.byCategory.map((c) => [
                c.categoryName,
                c.expenseCount,
                c.totalAmount,
                `${c.sharePercent}%`,
              ]),
            }
          : null;
      case "loyalty":
        return loyaltyQuery.data
          ? {
              filename: `report-loyalty-${dateTag}.csv`,
              headers: [
                t("table.code"),
                t("table.customer"),
                t("table.currentBalance"),
                t("reports.colLifetimeEarned"),
                t("reports.colLifetimeRedeemed"),
              ],
              rows: loyaltyQuery.data.topAccounts.map((acc) => [
                acc.customerCode,
                acc.customerName,
                acc.currentBalance,
                acc.lifetimeEarned,
                acc.lifetimeRedeemed,
              ]),
            }
          : null;
    }
  })();

  const paymentMethodMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.paymentsByMethod.map((pm) => pm.totalAmount))
    : toDecimal("0");
  const topProductMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.topProducts.map((tp) => tp.netSalesAmount))
    : toDecimal("0");

  async function handleExportCsv(): Promise<void> {
    if (isExportingRef.current || isExportingCsv || !activeCsvPayload) {
      return;
    }

    if (activeTab !== "inventory") {
      downloadCsv(activeCsvPayload.filename, activeCsvPayload.headers, activeCsvPayload.rows);
      pushToast({
        title: t("reports.exportCsvSuccessToast", { count: activeCsvPayload.rows.length }),
        variant: "success",
      });
      return;
    }

    isExportingRef.current = true;
    setIsExportingCsv(true);
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    const exportFilename = activeCsvPayload.filename;
    const exportHeaders = activeCsvPayload.headers;

    try {
      const result = await fetchAllInventoryValuationItems({
        filters: {
          branchId: branchId || undefined,
          categoryId: invCategoryId || undefined,
          lowStockOnly: invLowStockOnly,
          search: invSearch.trim() || undefined,
          sortOrder: "asc",
        },
        initialPageData: inventoryQuery.data,
        signal: controller.signal,
        fetchPage: async (req) => {
          const { data, error, response } = await apiClient.GET(
            "/api/v1/reports/inventory-valuation",
            {
              params: {
                query: {
                  page: req.page,
                  limit: req.limit,
                  sortOrder: req.sortOrder,
                  branchId: req.branchId,
                  categoryId: req.categoryId,
                  lowStockOnly: req.lowStockOnly,
                  search: req.search,
                },
              },
              signal: req.signal,
            },
          );
          if (error || !data) {
            throw toApiClientError(error, t("reports.loadInventoryError"), response.status);
          }
          return data;
        },
      });

      if (controller.signal.aborted) {
        return;
      }

      const rows = mapInventoryValuationCsvRows(result.items);
      downloadCsv(exportFilename, exportHeaders, rows);

      if (result.truncated) {
        pushToast({
          title: t("reports.exportCsvTruncatedToast", {
            count: result.items.length,
            total: result.totalItems,
          }),
          variant: "warning",
        });
      } else {
        pushToast({
          title: t("reports.exportCsvSuccessToast", { count: result.items.length }),
          variant: "success",
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      pushToast({
        title: t("reports.exportCsvErrorTitle"),
        description: formatLocalizedApiError(err, t, t("reports.loadInventoryError")),
        variant: "error",
      });
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      isExportingRef.current = false;
      if (!controller.signal.aborted) {
        setIsExportingCsv(false);
      }
    }
  }

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        title={t("pages.reports.title")}
        subtitle={t("pages.reports.subtitle")}
        actions={
          <div className="print-hidden flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={isExportingCsv}
              disabled={!activeCsvPayload || isExportingCsv}
              onClick={() => void handleExportCsv()}
            >
              {!isExportingCsv ? <Download className="me-1.5 size-3.5" aria-hidden="true" /> : null}
              {isExportingCsv ? t("actions.exportingCsv") : t("actions.exportCsv")}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
              <Printer className="me-1.5 size-3.5" aria-hidden="true" />
              {t("actions.print")}
            </Button>
          </div>
        }
      />

      {/* Unified Tab + Filter Workspace Control Bar */}
      <section aria-label={t("reports.controlsAria")} className="print-hidden space-y-2.5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t("reports.tabsAria")}
            className="erp-tablist erp-tablist--wrap w-full max-w-full min-w-0 gap-y-1.5 xl:w-auto xl:flex-1"
          >
            {reportTabs.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-report-${tab.id}`}
                aria-selected={activeTab === tab.id}
                className="erp-tab"
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(idx, e.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {showDateRange ? (
            <SegmentedControl<ReportRangePreset | "CUSTOM">
              ariaLabel={t("reports.quickRangeAria")}
              size="sm"
              value={rangePreset}
              onChange={(preset) => {
                if (preset !== "CUSTOM") {
                  applyQuickRange(preset);
                }
              }}
              options={[
                { value: "Today", label: t("common.today") },
                { value: "7D", label: t("common.range7d") },
                { value: "MTD", label: t("common.rangeMtd") },
                { value: "30D", label: t("common.range30d") },
                { value: "90D", label: t("common.range90d") },
              ]}
            />
          ) : null}
        </div>

        <div className="erp-surface-subtle flex flex-wrap items-end gap-3 rounded-[var(--radius-card)] p-3">
          {showBranch ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-shared-branch">{t("table.branch")}</Label>
              <FilterDropdown
                id="rep-shared-branch"
                ariaLabel={t("table.branch")}
                testId="rep-shared-branch-filter"
                value={branchId}
                options={[
                  { value: "", label: t("filters.allBranches") },
                  ...branches.map((b) => ({
                    value: b.id,
                    label: `${b.code} — ${b.name}`,
                  })),
                ]}
                onChange={(nextBranchId) => {
                  setBranchId(nextBranchId);
                  setInvPage(1);
                }}
              />
            </div>
          ) : null}

          {showDateRange ? (
            <>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-shared-from">{t("filters.fromDate")}</Label>
                <Input
                  id="rep-shared-from"
                  type="date"
                  className="w-36"
                  value={fromDate}
                  onChange={(e) => {
                    setRangePreset("CUSTOM");
                    setFromDate(e.target.value);
                  }}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-shared-to">{t("filters.toDate")}</Label>
                <Input
                  id="rep-shared-to"
                  type="date"
                  className="w-36"
                  value={toDate}
                  onChange={(e) => {
                    setRangePreset("CUSTOM");
                    setToDate(e.target.value);
                  }}
                />
              </div>
            </>
          ) : null}

          {showAsOfDate ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-shared-asof">{t("reports.asOfDateLabel")}</Label>
              <Input
                id="rep-shared-asof"
                type="date"
                className="w-36"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </div>
          ) : null}

          {showProductCategory ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-inv-category">{t("reports.productCategoryLabel")}</Label>
              <FilterDropdown
                id="rep-inv-category"
                ariaLabel={t("reports.productCategoryLabel")}
                testId="rep-inv-category-filter"
                value={invCategoryId}
                options={[
                  { value: "", label: t("filters.allCategories") },
                  ...(productCategoriesQuery.data ?? []).map((c) => ({
                    value: c.id,
                    label: c.name,
                  })),
                ]}
                onChange={(nextCatId) => {
                  setInvCategoryId(nextCatId);
                  setInvPage(1);
                }}
              />
            </div>
          ) : null}

          {activeTab === "inventory" ? (
            <>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-inv-search">{t("reports.searchSkuNameLabel")}</Label>
                <SearchInput
                  id="rep-inv-search"
                  placeholder={t("reports.searchSkuPlaceholder")}
                  value={invSearch}
                  onChange={(e) => {
                    setInvSearch(e.target.value);
                    setInvPage(1);
                  }}
                  onClear={() => {
                    setInvSearch("");
                    setInvPage(1);
                  }}
                  clearLabel={t("reports.clearInventorySearchAria")}
                />
              </div>
              <label
                htmlFor="rep-inv-low"
                className="erp-type-label flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] px-3 text-[var(--text-secondary)]"
              >
                <Checkbox
                  id="rep-inv-low"
                  checked={invLowStockOnly}
                  onChange={(e) => {
                    setInvLowStockOnly(e.target.checked);
                    setInvPage(1);
                  }}
                />
                <span>{t("filters.lowStockOnly")}</span>
              </label>
            </>
          ) : null}

          {activeTab === "ar" ? (
            <label
              htmlFor="rep-ar-hist"
              className="erp-type-label flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] px-3 text-[var(--text-secondary)]"
            >
              <Checkbox
                id="rep-ar-hist"
                checked={includeHistoricalAr}
                onChange={(e) => setIncludeHistoricalAr(e.target.checked)}
              />
              <span>{t("reports.includeMigratedLabel")}</span>
            </label>
          ) : null}

          {activeTab === "expenses" ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-exp-cat">{t("table.category")}</Label>
              <FilterDropdown
                id="rep-exp-cat"
                ariaLabel={t("table.category")}
                testId="rep-exp-category-filter"
                value={expCategoryId}
                options={[
                  { value: "", label: t("filters.allCategories") },
                  ...(expenseCategoriesQuery.data ?? []).map((c) => ({
                    value: c.id,
                    label: c.name,
                  })),
                ]}
                onChange={setExpCategoryId}
              />
            </div>
          ) : null}
        </div>
      </section>

      {/* Print-only report metadata header */}
      <div className="print-only mb-4 border-b border-[var(--border-subtle)] pb-2">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="erp-type-page-title font-bold text-black">
              {t("pages.reports.title")} — {activeTabLabel}
            </h1>
            <p className="erp-type-caption text-neutral-600">
              {showAsOfDate
                ? `${t("reports.printAsOfDateLabel")}: ${formatDisplayDate(asOfDate, locale)}`
                : showDateRange
                  ? `${t("table.period")}: ${formatDisplayDate(fromDate, locale)} – ${formatDisplayDate(toDate, locale)}`
                  : t("reports.printReportSubtitle")}{" "}
              · {t("table.branch")}: {selectedBranchLabel}
            </p>
          </div>
          <span className="erp-type-caption text-neutral-600">
            {t("reports.printGeneratedLabel")}:{" "}
            {formatDisplayDate(formatDateYmd(new Date()), locale)}
          </span>
        </div>
      </div>

      {/* SALES & MARGIN TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-sales"
        hidden={activeTab !== "sales"}
        className="space-y-4"
      >
        {salesQuery.isError ? (
          <QueryErrorState
            error={salesQuery.error}
            title={t("reports.salesErrorTitle")}
            fallbackMessage={t("reports.loadSalesError")}
            isRetrying={salesQuery.isFetching}
            onRetry={() => salesQuery.refetch()}
            testId="report-sales-error"
          />
        ) : null}

        {salesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={t("reports.salesSummaryAria")}
              items={[
                {
                  id: "rep-net-sales",
                  label: t("reports.netSalesTotal"),
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netSalesTotal,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: t("reports.netSalesDetail", {
                    invoices: salesQuery.data.summary.invoiceCount,
                    returns: salesQuery.data.summary.returnCount,
                  }),
                  tone: "accent",
                },
                {
                  id: "rep-net-revenue",
                  label: t("reports.netRevenueExTax"),
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netRevenueExTax,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: t("reports.discountsDetail", {
                    amount: formatMoneyDisplay(
                      salesQuery.data.summary.discountTotal,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  }),
                },
                {
                  id: "rep-net-cogs",
                  label: t("reports.netCogsWac"),
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netCogs,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: t("reports.returnedCogsDetail", {
                    amount: formatMoneyDisplay(
                      salesQuery.data.summary.returnedCogs,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  }),
                },
                {
                  id: "rep-gross-profit",
                  label: t("table.grossProfit"),
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.grossProfit,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: t("reports.marginDetail", {
                    percent: salesQuery.data.summary.grossMarginPercent,
                  }),
                  tone: "success",
                },
              ]}
            />

            {salesQuery.data.historicalMigrated.invoiceCount > 0 ? (
              <Alert>
                <AlertTitle>{t("reports.historicalAlertTitle")}</AlertTitle>
                <AlertDescription>
                  {t("reports.historicalAlertDesc", {
                    count: salesQuery.data.historicalMigrated.invoiceCount,
                    grandTotal: formatMoneyDisplay(
                      salesQuery.data.historicalMigrated.grandTotal,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                    outstanding: formatMoneyDisplay(
                      salesQuery.data.historicalMigrated.outstandingAmount,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  })}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <Card variant="worklist">
                <CardHeader className="py-2.5">
                  <CardTitle id="sales-payments-heading">
                    {t("reports.paymentsByMethodTitle")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-payments-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t("table.method")}</th>
                          <th className="text-end">{t("reports.colCount")}</th>
                          <th className="text-end">{t("table.total")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.paymentsByMethod.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {t("reports.noPaymentsInPeriod")}
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.paymentsByMethod.map((pm) => {
                            const widthPct = computeBarPercent(pm.totalAmount, paymentMethodMax);
                            return (
                              <tr key={pm.paymentMethod}>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {getMethodLabel(pm.paymentMethod)}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[10rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-teal)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {pm.count}
                                </td>
                                <td className="text-end font-sans font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    pm.totalAmount,
                                    salesQuery.data.currencyScale,
                                    salesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card variant="worklist">
                <CardHeader className="py-2.5">
                  <CardTitle id="sales-top-products-heading">
                    {t("reports.topProductsTitle")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-top-products-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t("table.sku")}</th>
                          <th>{t("table.product")}</th>
                          <th className="text-end">{t("reports.colNetQty")}</th>
                          <th className="text-end">{t("table.netSales")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.topProducts.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {t("reports.noProductSalesInPeriod")}
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.topProducts.map((tp) => {
                            const widthPct = computeBarPercent(tp.netSalesAmount, topProductMax);
                            return (
                              <tr key={tp.productId}>
                                <td className="font-mono font-semibold whitespace-nowrap">
                                  {tp.sku}
                                </td>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {tp.productName}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[11rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end font-sans whitespace-nowrap tabular-nums">
                                  <QuantityDisplay
                                    value={tp.netBaseQuantity}
                                    scale={quantityScale}
                                  />
                                </td>
                                <td className="text-end font-sans font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    tp.netSalesAmount,
                                    salesQuery.data.currencyScale,
                                    salesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            </div>

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="sales-daily-heading">{t("reports.dailySalesTrendTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="sales-daily-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t("table.date")}</th>
                        <th className="text-end">{t("reports.colInvoices")}</th>
                        <th className="text-end">{t("reports.colGrossSales")}</th>
                        <th className="text-end">{t("reports.colReturns")}</th>
                        <th className="text-end">{t("table.netSales")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesQuery.data.dailySeries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {t("reports.noDailyActivity")}
                          </td>
                        </tr>
                      ) : (
                        salesQuery.data.dailySeries.map((day) => (
                          <tr key={day.date}>
                            <td className="font-sans font-medium whitespace-nowrap tabular-nums">
                              {formatDisplayDate(day.date, locale)}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {day.invoiceCount}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.salesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                              {formatMoneyDisplay(
                                day.returnsTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.netSalesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : salesQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={5} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* INVENTORY VALUATION TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-inventory"
        hidden={activeTab !== "inventory"}
        className="space-y-4"
      >
        {inventoryQuery.isError ? (
          <QueryErrorState
            error={inventoryQuery.error}
            title={t("reports.inventoryErrorTitle")}
            fallbackMessage={t("reports.loadInventoryError")}
            isRetrying={inventoryQuery.isFetching}
            onRetry={() => inventoryQuery.refetch()}
            testId="report-inventory-error"
          />
        ) : null}

        {inventoryQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={t("reports.inventorySummaryAria")}
              items={[
                {
                  id: "rep-inv-skus",
                  label: t("reports.totalStockRows"),
                  value: String(inventoryQuery.data.summary.totalSkus),
                },
                {
                  id: "rep-inv-qty",
                  label: t("reports.totalOnHandQty"),
                  value: formatQuantityDisplay(
                    inventoryQuery.data.summary.totalQuantityOnHand,
                    quantityScale,
                  ),
                },
                {
                  id: "rep-inv-val",
                  label: t("reports.totalWacValue"),
                  value: formatMoneyDisplay(
                    inventoryQuery.data.summary.totalInventoryValue,
                    inventoryQuery.data.currencyScale,
                    inventoryQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-inv-low",
                  label: t("reports.lowStockAlerts"),
                  value: String(inventoryQuery.data.summary.lowStockCount),
                  tone: inventoryQuery.data.summary.lowStockCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-inv-table-heading">{t("reports.stockValuationTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-inv-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t("table.branch")}</th>
                        <th>{t("table.sku")}</th>
                        <th>{t("table.product")}</th>
                        <th className="text-end">{t("table.onHand")}</th>
                        <th className="text-end">{t("reports.colAvailable")}</th>
                        <th className="text-end">{t("reports.colWac")}</th>
                        <th className="text-end">{t("table.stockValue")}</th>
                        <th className="text-end">{t("table.reorder")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryQuery.data.data.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {t("reports.noInventoryMatch")}
                          </td>
                        </tr>
                      ) : (
                        inventoryQuery.data.data.map((row) => (
                          <tr key={`${row.branchId}-${row.productId}`}>
                            <td className="font-mono whitespace-nowrap">{row.branchCode}</td>
                            <td className="font-mono font-semibold whitespace-nowrap">{row.sku}</td>
                            <td>
                              <div className="font-medium text-[var(--text-primary)]">
                                {row.productName}
                              </div>
                              {row.categoryName ? (
                                <p className="erp-type-caption text-[var(--text-muted)]">
                                  {row.categoryName}
                                </p>
                              ) : null}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              <QuantityDisplay
                                value={row.quantityOnHand}
                                scale={quantityScale}
                                unitCode={row.baseUnitCode}
                              />
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              <QuantityDisplay
                                value={row.availableQuantity}
                                scale={quantityScale}
                              />
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.averageCost,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.stockValue,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {row.isLowStock ? (
                                <StatusBadge
                                  status="LOW_STOCK"
                                  label={t("reports.lowReorderBadge", {
                                    level: formatQuantityDisplay(row.reorderLevel, quantityScale),
                                  })}
                                  tone="warning"
                                />
                              ) : (
                                <span className="text-[var(--text-secondary)]">
                                  <QuantityDisplay value={row.reorderLevel} scale={quantityScale} />
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {inventoryQuery.data.meta.totalPages > 1 ? (
                  <div className="erp-type-caption flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                    <span>
                      {t("pagination.pageOfTotal", {
                        page: inventoryQuery.data.meta.page,
                        totalPages: inventoryQuery.data.meta.totalPages,
                      })}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage <= 1}
                        onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      >
                        {t("pagination.previous")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage >= inventoryQuery.data.meta.totalPages}
                        onClick={() => setInvPage((p) => p + 1)}
                      >
                        {t("pagination.next")}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </>
        ) : inventoryQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={8} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* AR AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ar"
        hidden={activeTab !== "ar"}
        className="space-y-4"
      >
        {arQuery.isError ? (
          <QueryErrorState
            error={arQuery.error}
            title={t("reports.arErrorTitle")}
            fallbackMessage={t("reports.loadArError")}
            isRetrying={arQuery.isFetching}
            onRetry={() => arQuery.refetch()}
            testId="report-ar-error"
          />
        ) : null}

        {arQuery.data ? (
          <>
            <AgingSummaryCards
              summary={arQuery.data.summary}
              currency={arQuery.data.currency}
              scale={arQuery.data.currencyScale}
            />
            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-ar-table-heading">{t("reports.arTableTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ar-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t("table.customer")}</th>
                        <th className="text-end">{t("reports.colOpenInv")}</th>
                        <th className="text-end">{t("reports.agingCurrent")}</th>
                        <th className="text-end">{t("reports.colDays1To30")}</th>
                        <th className="text-end">{t("reports.colDays31To60")}</th>
                        <th className="text-end">{t("reports.colDays61To90")}</th>
                        <th className="text-end">{t("reports.colDays90Plus")}</th>
                        <th className="text-end">{t("table.total")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arQuery.data.customers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {t("reports.noOpenAr", {
                              date: formatDisplayDate(arQuery.data.asOfDate, locale),
                            })}
                          </td>
                        </tr>
                      ) : (
                        arQuery.data.customers.map((c) => (
                          <tr key={c.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono">{c.customerCode}</span> — {c.customerName}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {c.openInvoiceCount}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.current,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days1To30,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days31To60,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days61To90,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days90Plus,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.totalOutstanding,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : arQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={8} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* AP AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ap"
        hidden={activeTab !== "ap"}
        className="space-y-4"
      >
        {apQuery.isError ? (
          <QueryErrorState
            error={apQuery.error}
            title={t("reports.apErrorTitle")}
            fallbackMessage={t("reports.loadApError")}
            isRetrying={apQuery.isFetching}
            onRetry={() => apQuery.refetch()}
            testId="report-ap-error"
          />
        ) : null}

        {apQuery.data ? (
          <>
            <AgingSummaryCards
              summary={apQuery.data.summary}
              currency={apQuery.data.currency}
              scale={apQuery.data.currencyScale}
            />
            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-ap-table-heading">{t("reports.apTableTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ap-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t("table.supplier")}</th>
                        <th className="text-end">{t("table.terms")}</th>
                        <th className="text-end">{t("reports.colOpenPos")}</th>
                        <th className="text-end">{t("reports.agingCurrent")}</th>
                        <th className="text-end">{t("reports.colDays1To30")}</th>
                        <th className="text-end">{t("reports.colDays31To60")}</th>
                        <th className="text-end">{t("reports.colDays61To90")}</th>
                        <th className="text-end">{t("reports.colDays90Plus")}</th>
                        <th className="text-end">{t("table.total")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apQuery.data.suppliers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {t("reports.noOpenAp", {
                              date: formatDisplayDate(apQuery.data.asOfDate, locale),
                            })}
                          </td>
                        </tr>
                      ) : (
                        apQuery.data.suppliers.map((s) => (
                          <tr key={s.supplierId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono">{s.supplierCode}</span> — {s.supplierName}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {t("common.daysShort", { days: s.paymentTermsDays })}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {s.openPurchaseCount}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.current,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days1To30,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days31To60,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days61To90,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days90Plus,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.totalOutstanding,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : apQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={9} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* EXPENSES REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-expenses"
        hidden={activeTab !== "expenses"}
        className="space-y-4"
      >
        {expensesQuery.isError ? (
          <QueryErrorState
            error={expensesQuery.error}
            title={t("reports.expensesErrorTitle")}
            fallbackMessage={t("reports.loadExpensesError")}
            isRetrying={expensesQuery.isFetching}
            onRetry={() => expensesQuery.refetch()}
            testId="report-expenses-error"
          />
        ) : null}

        {expensesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={t("reports.expensesSummaryAria")}
              items={[
                {
                  id: "rep-exp-posted",
                  label: t("reports.postedExpensesLabel"),
                  value: String(expensesQuery.data.summary.postedCount),
                  tone: "success",
                },
                {
                  id: "rep-exp-total",
                  label: t("reports.totalOperatingSpend"),
                  value: formatMoneyDisplay(
                    expensesQuery.data.summary.totalAmount,
                    expensesQuery.data.currencyScale,
                    expensesQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-exp-voided-count",
                  label: t("reports.voidedEntriesLabel"),
                  value: String(expensesQuery.data.summary.voidedCount),
                },
                {
                  id: "rep-exp-voided-total",
                  label: t("reports.voidedAmountLabel"),
                  value: formatMoneyDisplay(
                    expensesQuery.data.summary.voidedTotal,
                    expensesQuery.data.currencyScale,
                    expensesQuery.data.currency,
                  ),
                },
              ]}
            />

            <div className="grid gap-4 lg:grid-cols-12">
              <Card variant="worklist" className="lg:col-span-6">
                <CardHeader className="py-2.5">
                  <CardTitle id="rep-exp-cat-heading">{t("reports.byCategoryTitle")}</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="rep-exp-cat-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t("table.category")}</th>
                          <th className="text-end">{t("reports.colCount")}</th>
                          <th className="text-end">{t("table.total")}</th>
                          <th className="text-end">{t("table.share")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expensesQuery.data.byCategory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {t("reports.noPostedExpenses")}
                            </td>
                          </tr>
                        ) : (
                          expensesQuery.data.byCategory.map((c) => {
                            const widthPct = computeBarPercent(c.sharePercent, toDecimal("100"));
                            return (
                              <tr key={c.categoryId}>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {c.categoryName}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[10rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {c.expenseCount}
                                </td>
                                <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    c.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                                <td className="text-end font-sans whitespace-nowrap tabular-nums">
                                  {c.sharePercent}%
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:col-span-6">
                <Card variant="worklist">
                  <CardHeader className="py-2.5">
                    <CardTitle id="rep-exp-branch-heading">{t("reports.byBranchTitle")}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-branch-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>{t("table.branch")}</th>
                            <th className="text-end">{t("reports.colCount")}</th>
                            <th className="text-end">{t("table.total")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byBranch.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                {t("reports.noBranchExpenses")}
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byBranch.map((b) => (
                              <tr key={b.branchId}>
                                <td className="font-medium text-[var(--text-primary)]">
                                  <span className="font-mono">{b.branchCode}</span> — {b.branchName}
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {b.expenseCount}
                                </td>
                                <td className="text-end font-sans font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    b.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  </CardContent>
                </Card>

                <Card variant="worklist">
                  <CardHeader className="py-2.5">
                    <CardTitle id="rep-exp-month-heading">
                      {t("reports.monthlySpendTitle")}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-month-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>{t("reports.colMonth")}</th>
                            <th className="text-end">{t("reports.colCount")}</th>
                            <th className="text-end">{t("table.total")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byMonth.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                {t("reports.noMonthlySpend")}
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byMonth.map((m) => (
                              <tr key={m.month}>
                                <td className="font-sans font-medium whitespace-nowrap tabular-nums">
                                  {m.month}
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {m.expenseCount}
                                </td>
                                <td className="text-end font-sans font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    m.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        ) : expensesQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={4} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* LOYALTY REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-loyalty"
        hidden={activeTab !== "loyalty"}
        className="space-y-4"
      >
        {loyaltyQuery.isError ? (
          <QueryErrorState
            error={loyaltyQuery.error}
            title={t("reports.loyaltyErrorTitle")}
            fallbackMessage={t("reports.loadLoyaltyError")}
            isRetrying={loyaltyQuery.isFetching}
            onRetry={() => loyaltyQuery.refetch()}
            testId="report-loyalty-error"
          />
        ) : null}

        {loyaltyQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={t("reports.loyaltySummaryAria")}
              items={[
                {
                  id: "rep-loy-accounts",
                  label: t("reports.loyaltyAccountsLabel"),
                  value: String(loyaltyQuery.data.summary.totalAccounts),
                  detail: loyaltyQuery.data.activeProgram
                    ? t("reports.programDetail", {
                        name: loyaltyQuery.data.activeProgram.name,
                      })
                    : t("reports.noActiveProgram"),
                },
                {
                  id: "rep-loy-pos-pts",
                  label: t("reports.positivePtsLabel"),
                  value: loyaltyQuery.data.summary.totalPositivePoints,
                  detail: t("reports.negativePtsDetail", {
                    points: loyaltyQuery.data.summary.totalNegativePoints,
                  }),
                },
                {
                  id: "rep-loy-liability",
                  label: t("reports.estimatedLiabilityLabel"),
                  value: formatMoneyDisplay(
                    loyaltyQuery.data.summary.estimatedNetLiabilityAmount,
                    loyaltyQuery.data.currencyScale,
                    loyaltyQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-loy-expiring",
                  label: t("reports.expiringSoonLabel"),
                  value: t("reports.expiringSoonValue", {
                    count: loyaltyQuery.data.summary.expiringSoonLotCount,
                    points: loyaltyQuery.data.summary.expiringSoonPoints,
                  }),
                  detail: t("reports.earnedRedeemedDetail", {
                    earned: loyaltyQuery.data.summary.earnedInPeriod,
                    redeemed: loyaltyQuery.data.summary.redeemedInPeriod,
                  }),
                  tone: loyaltyQuery.data.summary.expiringSoonLotCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-loy-top-heading">{t("reports.topLoyaltyTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-loy-top-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t("table.customer")}</th>
                        <th className="text-end">{t("table.currentBalance")}</th>
                        <th className="text-end">{t("reports.colLifetimeEarned")}</th>
                        <th className="text-end">{t("reports.colLifetimeRedeemed")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loyaltyQuery.data.topAccounts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {t("reports.noLoyaltyAccounts")}
                          </td>
                        </tr>
                      ) : (
                        loyaltyQuery.data.topAccounts.map((acc) => (
                          <tr key={acc.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono">{acc.customerCode}</span> —{" "}
                              {acc.customerName}
                            </td>
                            <td className="text-end font-sans font-semibold whitespace-nowrap tabular-nums">
                              {t("common.pointsValue", { points: acc.currentBalance })}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {acc.lifetimeEarned}
                            </td>
                            <td className="text-end font-sans whitespace-nowrap tabular-nums">
                              {acc.lifetimeRedeemed}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : loyaltyQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={4} label={t("actions.loading")} />
          </Card>
        ) : null}
      </div>

      {/* PROFIT & LOSS TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-pnl"
        hidden={activeTab !== "pnl"}
        className="space-y-4"
      >
        <ProfitLossTab
          data={profitLossQuery.data}
          isLoading={profitLossQuery.isLoading}
          isRetrying={profitLossQuery.isFetching}
          onRetry={() => profitLossQuery.refetch()}
          error={profitLossQuery.error}
          t={t}
          loadingLabel={t("actions.loading")}
        />
      </div>

      {/* PURCHASES & DUES TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-purchases"
        hidden={activeTab !== "purchases"}
        className="space-y-4"
      >
        <PurchasesReportTab
          data={purchasesQuery.data}
          isLoading={purchasesQuery.isLoading}
          isRetrying={purchasesQuery.isFetching}
          onRetry={() => purchasesQuery.refetch()}
          error={purchasesQuery.error}
          locale={locale}
          quantityScale={quantityScale}
          localizeStatus={localizeStatus}
          resolvePaymentMethodLabel={getMethodLabel}
          t={t}
          loadingLabel={t("actions.loading")}
        />
      </div>

      {/* CASH FLOW & SHIFTS TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-cashflow"
        hidden={activeTab !== "cashflow"}
        className="space-y-4"
      >
        <CashFlowTab
          data={cashFlowQuery.data}
          isLoading={cashFlowQuery.isLoading}
          isRetrying={cashFlowQuery.isFetching}
          onRetry={() => cashFlowQuery.refetch()}
          error={cashFlowQuery.error}
          locale={locale}
          localizeStatus={localizeStatus}
          resolvePaymentMethodLabel={getMethodLabel}
          t={t}
          loadingLabel={t("actions.loading")}
        />
      </div>

      {/* STOCK MOVEMENTS TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-movements"
        hidden={activeTab !== "movements"}
        className="space-y-4"
      >
        <StockMovementsTab
          data={stockMovementsQuery.data}
          isLoading={stockMovementsQuery.isLoading}
          isRetrying={stockMovementsQuery.isFetching}
          onRetry={() => stockMovementsQuery.refetch()}
          error={stockMovementsQuery.error}
          locale={locale}
          quantityScale={quantityScale}
          localizeStatus={localizeStatus}
          t={t}
          loadingLabel={t("actions.loading")}
        />
      </div>
    </div>
  );
}
