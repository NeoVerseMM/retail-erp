"use client";

import { compareDecimal, sumMoney } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Clock, HelpCircle, Plus, Truck, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  buildPurchasesListHref,
  type PoStatusFilter,
  type PurchasesTab,
} from "@/features/purchases/purchases-page-states";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";

const VALID_TABS: readonly PurchasesTab[] = ["orders", "suppliers", "payments"];
const VALID_PO_STATUSES: readonly PoStatusFilter[] = [
  "",
  "DRAFT",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

function parseTabParam(raw: string | null): PurchasesTab {
  return raw && (VALID_TABS as readonly string[]).includes(raw) ? (raw as PurchasesTab) : "orders";
}

function parsePoStatusParam(raw: string | null): PoStatusFilter {
  return raw && (VALID_PO_STATUSES as readonly string[]).includes(raw)
    ? (raw as PoStatusFilter)
    : "";
}

export default function PurchasesPage() {
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <PurchasesPageContent />
    </Suspense>
  );
}

function PurchasesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus, formatBilingualName } = useI18n();

  const poStatusChips: readonly { readonly value: PoStatusFilter; readonly label: string }[] = [
    { value: "", label: t("filters.allStatuses") },
    { value: "DRAFT", label: t("status.DRAFT") },
    { value: "PARTIALLY_RECEIVED", label: t("purchases.statusPartial") },
    { value: "RECEIVED", label: t("status.RECEIVED") },
    { value: "CANCELLED", label: t("status.CANCELLED") },
  ];

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canPaySupplier = hasPermission("suppliers.payments.write");
  const canReadReports = hasPermission("reports.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  // URL-synced navigation & filter state
  const activeTab = parseTabParam(searchParams.get("tab"));
  const statusFilter = parsePoStatusParam(searchParams.get("status"));
  const suppliersApOnly = searchParams.get("apOnly") === "1";
  const urlSearchTerm = searchParams.get("q") ?? "";
  const urlSupplierSearch = searchParams.get("supplierQ") ?? "";

  const [showFlowGuide, setShowFlowGuide] = useState(false);
  const [searchDraft, setSearchDraft] = useState<{
    readonly base: string;
    readonly value: string;
  } | null>(null);
  const [supplierSearchDraft, setSupplierSearchDraft] = useState<{
    readonly base: string;
    readonly value: string;
  } | null>(null);

  const searchTerm =
    searchDraft && searchDraft.base === urlSearchTerm ? searchDraft.value : urlSearchTerm;
  const supplierSearch =
    supplierSearchDraft && supplierSearchDraft.base === urlSupplierSearch
      ? supplierSearchDraft.value
      : urlSupplierSearch;

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supplierSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
      if (supplierSearchTimerRef.current) {
        clearTimeout(supplierSearchTimerRef.current);
      }
    };
  }, []);

  function replaceUrlParams(patch: {
    readonly tab?: PurchasesTab;
    readonly q?: string;
    readonly status?: PoStatusFilter;
    readonly supplierQ?: string;
    readonly apOnly?: boolean;
  }): void {
    const nextHref = buildPurchasesListHref({
      tab: patch.tab ?? activeTab,
      q: patch.q !== undefined ? patch.q : searchTerm,
      status: patch.status !== undefined ? patch.status : statusFilter,
      supplierQ: patch.supplierQ !== undefined ? patch.supplierQ : supplierSearch,
      apOnly: patch.apOnly !== undefined ? patch.apOnly : suppliersApOnly,
    });
    router.replace(nextHref, { scroll: false });
  }

  function handleSearchChange(nextValue: string): void {
    setSearchDraft({ base: urlSearchTerm, value: nextValue });
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
    }
    searchTimerRef.current = setTimeout(() => {
      replaceUrlParams({ q: nextValue });
    }, 200);
  }

  function handleSupplierSearchChange(nextValue: string): void {
    setSupplierSearchDraft({ base: urlSupplierSearch, value: nextValue });
    if (supplierSearchTimerRef.current) {
      clearTimeout(supplierSearchTimerRef.current);
    }
    supplierSearchTimerRef.current = setTimeout(() => {
      replaceUrlParams({ supplierQ: nextValue });
    }, 200);
  }

  const liveSearchParams = new URLSearchParams();
  if (activeTab !== "orders") {
    liveSearchParams.set("tab", activeTab);
  }
  if (searchTerm.trim()) {
    liveSearchParams.set("q", searchTerm.trim());
  }
  if (statusFilter) {
    liveSearchParams.set("status", statusFilter);
  }
  if (supplierSearch.trim()) {
    liveSearchParams.set("supplierQ", supplierSearch.trim());
  }
  if (suppliersApOnly) {
    liveSearchParams.set("apOnly", "1");
  }
  const currentReturnTo = buildReturnTo("/admin/purchases", liveSearchParams);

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

  const newPoHref = appendReturnTo("/admin/purchases/new", currentReturnTo);
  const newSupplierHref = appendReturnTo("/admin/purchases/suppliers/new", currentReturnTo);
  const newPaymentHref = appendReturnTo("/admin/purchases/payments/new", currentReturnTo);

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
              onChange={(nextTab) => replaceUrlParams({ tab: nextTab })}
              options={[
                { value: "orders", label: t("purchases.ordersTitle") },
                { value: "suppliers", label: t("purchases.tabSuppliers") },
                { value: "payments", label: t("purchases.supplierPaymentsTitle") },
              ]}
            />

            {activeTab === "payments" ? (
              canPaySupplier ? (
                <Button asChild size="sm" className="gap-1.5">
                  <Link
                    href={newPaymentHref}
                    data-testid="purchases-record-supplier-payment-button"
                  >
                    <Wallet className="size-4" aria-hidden="true" />
                    <span>{t("purchases.paySupplierButton")}</span>
                  </Link>
                </Button>
              ) : null
            ) : canWrite ? (
              activeTab === "orders" ? (
                <Button asChild size="sm" className="gap-1.5">
                  <Link href={newPoHref} data-testid="purchases-new-po-button">
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("actions.createPo")}</span>
                  </Link>
                </Button>
              ) : (
                <Button asChild size="sm" className="gap-1.5">
                  <Link href={newSupplierHref} data-testid="purchases-new-supplier-button">
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("purchases.newSupplierButton")}</span>
                  </Link>
                </Button>
              )
            ) : null}
          </div>
        }
      />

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
              onClick={() => replaceUrlParams({ tab: "suppliers" })}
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
            onClick: () => replaceUrlParams({ tab: "orders", status: "" }),
          },
          {
            id: "po-awaiting-receiving",
            label: t("purchases.kpiAwaitingLabel"),
            value: awaitingReceivingCount,
            detail: t("purchases.kpiAwaitingDetail"),
            tone: awaitingReceivingCount > 0 ? "warning" : "neutral",
            icon: <Clock className="size-4" />,
            active: activeTab === "orders" && statusFilter === "DRAFT",
            onClick: () =>
              replaceUrlParams({
                tab: "orders",
                status: statusFilter === "DRAFT" ? "" : "DRAFT",
              }),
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
            onClick: () => replaceUrlParams({ tab: "suppliers" }),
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
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link href={newPaymentHref}>
                  <Wallet className="size-3.5" aria-hidden="true" />
                  <span>{t("purchases.paySupplierBillsButton")}</span>
                </Link>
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
            onSearchChange={handleSearchChange}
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
                <TableSkeleton rows={5} columns={8} label={t("actions.loading")} />
              </div>
            ) : supplierPayments.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  actionLabel={canPaySupplier ? t("purchases.paySupplierButton") : undefined}
                  onAction={canPaySupplier ? () => router.push(newPaymentHref) : undefined}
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
                    {supplierPayments.map((spay) => {
                      const paymentHref = appendReturnTo(
                        `/admin/purchases/payments/${spay.id}`,
                        currentReturnTo,
                      );
                      return (
                        <tr
                          key={spay.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              router.push(paymentHref);
                            }
                          }}
                        >
                          <td
                            data-label={t("table.paymentNumber")}
                            data-stack-primary
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            <Link
                              href={paymentHref}
                              className="text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline"
                            >
                              {spay.paymentNumber}
                            </Link>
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
                            <StatusBadge status={spay.paymentMethod} />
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
                            label={t("detailNav.openRecord", { name: spay.paymentNumber })}
                            href={paymentHref}
                            dataLabel={t("actions.viewDetails")}
                          />
                        </tr>
                      );
                    })}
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
            onSearchChange={handleSupplierSearchChange}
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
                onClick={() => replaceUrlParams({ apOnly: !suppliersApOnly })}
                className="erp-chip"
              >
                {t("purchases.openApOnlyChip")}
              </button>
            }
          />

          <CardContent className="p-0">
            {suppliersQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
              </div>
            ) : visibleSuppliers.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  actionLabel={canWrite ? t("purchases.newSupplierButton") : undefined}
                  onAction={canWrite ? () => router.push(newSupplierHref) : undefined}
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
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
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
                      const supplierHref = appendReturnTo(
                        `/admin/purchases/suppliers/${sup.id}`,
                        currentReturnTo,
                      );
                      const statementHref = appendReturnTo(
                        `/admin/purchases/suppliers/${sup.id}/statement`,
                        currentReturnTo,
                      );
                      const paySupplierHref = appendReturnTo(
                        `/admin/purchases/payments/new?supplierId=${encodeURIComponent(sup.id)}`,
                        currentReturnTo,
                      );
                      return (
                        <tr
                          key={sup.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              router.push(supplierHref);
                            }
                          }}
                        >
                          <td
                            data-label={t("table.code")}
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            <Link
                              href={supplierHref}
                              className="text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline"
                            >
                              {sup.code}
                            </Link>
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
                              <Button asChild size="sm" variant="ghost">
                                <Link href={statementHref}>{t("common.statement")}</Link>
                              </Button>
                              {canPaySupplier && hasAp ? (
                                <Button asChild size="sm" variant="outline">
                                  <Link href={paySupplierHref}>{t("actions.pay")}</Link>
                                </Button>
                              ) : null}
                            </div>
                          </td>
                          <RowChevronCell
                            label={t("detailNav.openRecord", { name: sup.code })}
                            href={supplierHref}
                            dataLabel={t("actions.viewDetails")}
                          />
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
            onSearchChange={handleSearchChange}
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
                    onClick={() => replaceUrlParams({ status: opt.value })}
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
                <TableSkeleton rows={6} columns={9} label={t("actions.loading")} />
              </div>
            ) : purchases.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  description={t("emptyStates.tryDifferentFilter")}
                  actionLabel={canWrite ? t("actions.createPo") : undefined}
                  onAction={canWrite ? () => router.push(newPoHref) : undefined}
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
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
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
                      const poHref = appendReturnTo(`/admin/purchases/${po.id}`, currentReturnTo);
                      return (
                        <tr
                          key={po.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              router.push(poHref);
                            }
                          }}
                        >
                          <td
                            data-label={t("table.poNumber")}
                            data-stack-primary
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            <Link
                              href={poHref}
                              className="text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline"
                            >
                              {po.purchaseNumber}
                            </Link>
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
                              asChild
                              size="sm"
                              variant={
                                needsApproval || needsReceiving
                                  ? "default"
                                  : po.status === "RECEIVED" && hasAp
                                    ? "outline"
                                    : "ghost"
                              }
                            >
                              <Link href={poHref}>{rowActionLabel}</Link>
                            </Button>
                          </td>
                          <RowChevronCell
                            label={t("detailNav.openRecord", { name: po.purchaseNumber })}
                            href={poHref}
                            dataLabel={t("actions.viewDetails")}
                          />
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
    </div>
  );
}
