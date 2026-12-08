"use client";

import { useQuery } from "@tanstack/react-query";
import { compareDecimal, sumMoney } from "@retail-erp/shared-utils";
import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  ContextRail,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useAuth } from "@/providers/auth-provider";

type InvoiceStatusFilter = "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";
type InvoiceSourceTypeFilter = "" | "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
type InvoiceBalanceFilter = "" | "UNPAID";

function parseStatusFilter(raw: string | null): InvoiceStatusFilter {
  if (raw === "DRAFT" || raw === "FINALIZED" || raw === "MIGRATED" || raw === "VOIDED") {
    return raw;
  }
  return "";
}

function parseSourceTypeFilter(raw: string | null): InvoiceSourceTypeFilter {
  if (raw === "LIVE_SALE" || raw === "HISTORICAL_MANUAL" || raw === "HISTORICAL_IMPORT") {
    return raw;
  }
  return "";
}

function parseIsoDateParam(raw: string | null): string {
  if (!raw) {
    return "";
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : "";
}

function parsePositivePage(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function InvoicesLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />;
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<InvoicesLoadingFallback />}>
      <InvoicesPageContent />
    </Suspense>
  );
}

function InvoicesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();

  const statusOptions: readonly {
    readonly value: InvoiceStatusFilter;
    readonly label: string;
  }[] = [
    { value: "", label: t("filters.allStatuses") },
    { value: "DRAFT", label: localizeStatus("DRAFT") },
    { value: "FINALIZED", label: localizeStatus("FINALIZED") },
    { value: "MIGRATED", label: t("invoices.statusMigrated") },
    { value: "VOIDED", label: localizeStatus("VOIDED") },
  ];

  const sourceTypeOptions: readonly {
    readonly value: InvoiceSourceTypeFilter;
    readonly label: string;
  }[] = [
    { value: "", label: t("filters.allInvoiceTypes") },
    { value: "LIVE_SALE", label: localizeStatus("LIVE_SALE") },
    { value: "HISTORICAL_MANUAL", label: localizeStatus("HISTORICAL_MANUAL") },
    { value: "HISTORICAL_IMPORT", label: localizeStatus("HISTORICAL_IMPORT") },
  ];

  const balanceOptions: readonly {
    readonly value: InvoiceBalanceFilter;
    readonly label: string;
  }[] = [
    { value: "", label: t("filters.allBalances") },
    { value: "UNPAID", label: t("invoices.filterUnpaidArOnly") },
  ];

  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const urlSearch = searchParams.get("search") ?? "";
  const statusFilter = parseStatusFilter(searchParams.get("status"));
  const sourceTypeFilter = parseSourceTypeFilter(searchParams.get("type"));
  const branchFilter = searchParams.get("branchId") ?? "";
  const unpaidOnly = searchParams.get("unpaid") === "1";
  const fromDate = parseIsoDateParam(searchParams.get("fromDate"));
  const toDate = parseIsoDateParam(searchParams.get("toDate"));
  const page = parsePositivePage(searchParams.get("page"));

  const [searchOverride, setSearchOverride] = useState<{
    readonly param: string;
    readonly value: string;
  } | null>(null);
  const searchTerm =
    searchOverride && searchOverride.param === urlSearch ? searchOverride.value : urlSearch;
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 250);
  const effectivePage = debouncedSearchTerm !== urlSearch ? 1 : page;

  function buildUrlParams(overrides: {
    readonly search?: string;
    readonly status?: InvoiceStatusFilter;
    readonly type?: InvoiceSourceTypeFilter;
    readonly branchId?: string;
    readonly unpaid?: boolean;
    readonly fromDate?: string;
    readonly toDate?: string;
    readonly page?: number;
  }): URLSearchParams {
    const nextSearch = overrides.search !== undefined ? overrides.search : debouncedSearchTerm;
    const nextStatus = overrides.status !== undefined ? overrides.status : statusFilter;
    const nextType = overrides.type !== undefined ? overrides.type : sourceTypeFilter;
    const nextBranchId = overrides.branchId !== undefined ? overrides.branchId : branchFilter;
    const nextUnpaid = overrides.unpaid !== undefined ? overrides.unpaid : unpaidOnly;
    const nextFromDate = overrides.fromDate !== undefined ? overrides.fromDate : fromDate;
    const nextToDate = overrides.toDate !== undefined ? overrides.toDate : toDate;
    const nextPage = overrides.page !== undefined ? overrides.page : effectivePage;

    const params = new URLSearchParams();
    if (nextSearch.trim()) {
      params.set("search", nextSearch.trim());
    }
    if (nextStatus) {
      params.set("status", nextStatus);
    }
    if (nextType) {
      params.set("type", nextType);
    }
    if (nextBranchId) {
      params.set("branchId", nextBranchId);
    }
    if (nextUnpaid) {
      params.set("unpaid", "1");
    }
    if (nextFromDate) {
      params.set("fromDate", nextFromDate);
    }
    if (nextToDate) {
      params.set("toDate", nextToDate);
    }
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    return params;
  }

  function syncUrl(overrides: {
    readonly search?: string;
    readonly status?: InvoiceStatusFilter;
    readonly type?: InvoiceSourceTypeFilter;
    readonly branchId?: string;
    readonly unpaid?: boolean;
    readonly fromDate?: string;
    readonly toDate?: string;
    readonly page?: number;
  }): void {
    const next = buildReturnTo("/admin/invoices", buildUrlParams(overrides));
    router.replace(next, { scroll: false });
  }

  useEffect(() => {
    if (debouncedSearchTerm === urlSearch) {
      return;
    }
    const params = new URLSearchParams();
    if (debouncedSearchTerm.trim()) {
      params.set("search", debouncedSearchTerm.trim());
    }
    if (statusFilter) {
      params.set("status", statusFilter);
    }
    if (sourceTypeFilter) {
      params.set("type", sourceTypeFilter);
    }
    if (branchFilter) {
      params.set("branchId", branchFilter);
    }
    if (unpaidOnly) {
      params.set("unpaid", "1");
    }
    if (fromDate) {
      params.set("fromDate", fromDate);
    }
    if (toDate) {
      params.set("toDate", toDate);
    }
    router.replace(buildReturnTo("/admin/invoices", params), { scroll: false });
  }, [
    branchFilter,
    debouncedSearchTerm,
    fromDate,
    router,
    sourceTypeFilter,
    statusFilter,
    toDate,
    unpaidOnly,
    urlSearch,
  ]);

  const currentReturnTo = buildReturnTo("/admin/invoices", buildUrlParams({}));
  const newInvoiceHref = appendReturnTo("/admin/invoices/new", currentReturnTo);

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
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

  const customersQuery = useQuery({
    queryKey: ["customers-invoice-options"],
    enabled: canRead && canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data.data;
    },
  });

  const invoicesQuery = useQuery({
    queryKey: [
      "invoices",
      debouncedSearchTerm,
      statusFilter,
      sourceTypeFilter,
      branchFilter,
      unpaidOnly,
      fromDate,
      toDate,
      effectivePage,
    ],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: effectivePage,
            limit: 25,
            sortOrder: "desc",
            unpaidOnly,
            ...(debouncedSearchTerm.trim() ? { search: debouncedSearchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(sourceTypeFilter ? { sourceType: sourceTypeFilter } : {}),
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("invoices.loadInvoicesError"), response.status);
      }
      return data;
    },
  });

  if (!canRead) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("pages.invoices.title")}
          subtitle={t("pages.invoices.subtitle")}
        />
        <PermissionDeniedAlert permission="invoices.read" />
      </div>
    );
  }

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchFilter = branches.length > 1;
  const customers = customersQuery.data ?? [];
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const invoices = invoicesQuery.data?.data ?? [];
  const invoicesMeta = invoicesQuery.data?.meta;

  const postedInvoices = invoices.filter(
    (inv) => inv.status === "FINALIZED" || inv.status === "MIGRATED",
  );
  const openArTotal = sumMoney(
    postedInvoices.map((inv) => inv.outstandingAmount),
    currencyScale,
  );
  const unpaidCount = postedInvoices.filter((inv) => {
    try {
      return compareDecimal(inv.outstandingAmount, "0") > 0;
    } catch {
      return false;
    }
  }).length;
  const draftCount = invoices.filter((inv) => inv.status === "DRAFT").length;
  const activeVolumeTotal = sumMoney(
    postedInvoices.map((inv) => inv.grandTotal),
    currencyScale,
  );

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.invoices.title")}
        actions={
          canCreateSale ? (
            <Button
              asChild
              size="sm"
              data-testid="invoices-new-draft-button"
              className="min-h-[max(1.75rem,var(--target-size))] gap-1.5"
            >
              <Link href={newInvoiceHref}>
                <FilePlus2 className="size-3.5" aria-hidden="true" />
                <span>{t("invoices.newDraftButton")}</span>
              </Link>
            </Button>
          ) : null
        }
      />

      <ContextRail
        ariaLabel={t("invoices.summaryAria")}
        items={[
          {
            id: "inv-open-ar",
            label: t("invoices.kpiOpenAr"),
            value: formatMoneyDisplay(openArTotal, currencyScale, currency),
            hint: t("invoices.kpiOpenArDetail", { count: unpaidCount }),
            tone: unpaidCount > 0 ? "warning" : "neutral",
            active: unpaidOnly,
            onClick: () => syncUrl({ unpaid: !unpaidOnly, page: 1 }),
          },
          {
            id: "inv-billed-volume",
            label: t("invoices.kpiBilledVolume"),
            value: formatMoneyDisplay(activeVolumeTotal, currencyScale, currency),
          },
        ]}
        trailing={
          draftCount > 0 ? (
            <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
              {t("invoices.kpiDraftInvoices")}: {draftCount}
            </span>
          ) : undefined
        }
      />

      <Card variant="worklist">
        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={(val) => {
            setSearchOverride({ param: urlSearch, value: val });
          }}
          searchInputId="inv-search-input"
          searchLabel={t("invoices.searchLabel")}
          searchPlaceholder={t("invoices.searchPlaceholder")}
          summaryText={t("common.invoicesCount", {
            count: invoicesMeta?.totalItems ?? invoices.length,
          })}
          filters={
            <div className="flex flex-wrap items-center gap-1.5">
              <FilterDropdown<InvoiceSourceTypeFilter>
                ariaLabel={t("filters.invoiceType")}
                testId="invoices-source-type-filter"
                value={sourceTypeFilter}
                options={sourceTypeOptions}
                onChange={(nextType) => syncUrl({ type: nextType, page: 1 })}
              />

              <FilterDropdown<InvoiceStatusFilter>
                ariaLabel={t("table.status")}
                testId="invoices-status-filter"
                value={statusFilter}
                options={statusOptions}
                onChange={(nextStatus) => syncUrl({ status: nextStatus, page: 1 })}
              />

              <FilterDropdown<InvoiceBalanceFilter>
                ariaLabel={t("table.balance")}
                testId="invoices-balance-filter"
                value={unpaidOnly ? "UNPAID" : ""}
                options={balanceOptions}
                onChange={(nextBalance) => syncUrl({ unpaid: nextBalance === "UNPAID", page: 1 })}
              />

              {showBranchFilter ? (
                <FilterDropdown
                  ariaLabel={t("table.branch")}
                  testId="invoices-branch-filter"
                  value={branchFilter}
                  options={[
                    { value: "", label: t("filters.allBranches") },
                    ...branches.map((b) => ({
                      value: b.id,
                      label: `${b.code} — ${b.name}`,
                    })),
                  ]}
                  onChange={(nextBranchId) => syncUrl({ branchId: nextBranchId, page: 1 })}
                />
              ) : null}

              <Input
                type="date"
                aria-label={t("filters.fromDate")}
                title={t("filters.fromDate")}
                data-testid="invoices-from-date"
                value={fromDate}
                onChange={(event) => syncUrl({ fromDate: event.target.value, page: 1 })}
                className="h-8 min-h-[max(2rem,var(--target-size))] w-36 tabular-nums"
              />

              <Input
                type="date"
                aria-label={t("filters.toDate")}
                title={t("filters.toDate")}
                data-testid="invoices-to-date"
                value={toDate}
                onChange={(event) => syncUrl({ toDate: event.target.value, page: 1 })}
                className="h-8 min-h-[max(2rem,var(--target-size))] w-36 tabular-nums"
              />

              {statusFilter ||
              sourceTypeFilter ||
              unpaidOnly ||
              branchFilter ||
              fromDate ||
              toDate ||
              searchTerm.trim() ? (
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  data-testid="invoices-reset-filters"
                  onClick={() => {
                    setSearchOverride(null);
                    router.replace("/admin/invoices", { scroll: false });
                  }}
                >
                  {t("actions.reset")}
                </Button>
              ) : null}
            </div>
          }
        />

        <CardContent className="p-0">
          <h2 id="invoices-list-heading" className="sr-only">
            {t("invoices.ledgerHeading")}
          </h2>
          {invoicesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />
            </div>
          ) : invoicesQuery.isError ? (
            <div className="p-4">
              <QueryErrorState
                error={invoicesQuery.error}
                title={t("invoices.errorAlertTitle")}
                fallbackMessage={t("invoices.loadInvoicesError")}
                isRetrying={invoicesQuery.isFetching}
                onRetry={() => invoicesQuery.refetch()}
                testId="invoices-query-error"
              />
            </div>
          ) : invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
                actionLabel={canCreateSale ? t("invoices.newDraftButton") : undefined}
                onAction={canCreateSale ? () => router.push(newInvoiceHref) : undefined}
              />
            </div>
          ) : (
            <>
              <ResponsiveTableWrapper
                headingId="invoices-list-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.invoiceNumber")}</th>
                      <th className="min-w-[100px]">{t("table.customer")}</th>
                      <th>{t("table.date")}</th>
                      <th>{t("filters.invoiceType")}</th>
                      <th>{t("table.status")}</th>
                      <th className="text-end">{t("table.total")}</th>
                      <th className="text-end">{t("table.balance")}</th>
                      <th className="w-8 text-end">
                        <span className="sr-only">{t("actions.viewDetails")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => {
                      const detailHref = appendReturnTo(
                        `/admin/invoices/${inv.id}`,
                        currentReturnTo,
                      );
                      const matchedCust = customerMap.get(inv.customerId);
                      const custLabel = formatBilingualName(
                        inv.customerName,
                        matchedCust?.nameSecondary ?? null,
                      );
                      const hasBalance = (() => {
                        try {
                          return compareDecimal(inv.outstandingAmount, "0") > 0;
                        } catch {
                          return false;
                        }
                      })();

                      return (
                        <tr
                          key={inv.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (isInteractiveRowTarget(event.target)) return;
                            router.push(detailHref);
                          }}
                        >
                          <td
                            data-label={t("table.invoiceNumber")}
                            data-stack-primary
                            className="font-mono font-medium whitespace-nowrap"
                          >
                            <Link
                              href={detailHref}
                              className="text-[var(--accent-interactive)] hover:underline focus-visible:rounded-[var(--radius-xs)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                            >
                              {inv.invoiceNumber ?? t("invoices.draftMarker")}
                            </Link>
                          </td>
                          <td
                            data-label={t("table.customer")}
                            className="min-w-[100px] max-w-[240px]"
                          >
                            <div className="min-w-0">
                              <div
                                className={`erp-type-body-strong erp-cell-clamp text-[var(--text-primary)] ${
                                  myanmarScriptClassName(custLabel.primary) ?? ""
                                }`.trim()}
                                title={custLabel.primary}
                              >
                                {custLabel.primary}
                              </div>
                              {custLabel.secondary ? (
                                <div
                                  className="font-myanmar erp-cell-clamp erp-type-caption"
                                  title={custLabel.secondary}
                                >
                                  {custLabel.secondary}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.date")}
                            className="whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            {inv.issuedAt
                              ? formatDisplayDate(inv.issuedAt, locale)
                              : localizeStatus("DRAFT")}
                          </td>
                          <td data-label={t("filters.invoiceType")}>
                            <StatusBadge status={inv.sourceType} />
                          </td>
                          <td data-label={t("table.status")}>
                            <StatusBadge status={inv.status} />
                          </td>
                          <td
                            data-label={t("table.total")}
                            className="text-end whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("table.balance")}
                            className={`text-end whitespace-nowrap tabular-nums ${
                              inv.status === "DRAFT"
                                ? "text-[var(--text-muted)]"
                                : hasBalance
                                  ? "font-semibold text-[var(--status-danger-fg)]"
                                  : "text-[var(--text-muted)]"
                            }`}
                          >
                            {inv.status === "DRAFT"
                              ? "—"
                              : formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                          </td>
                          <RowChevronCell
                            label={`${t("actions.inspect")}: ${inv.invoiceNumber ?? t("invoices.draftMarker")}`}
                            dataLabel={t("actions.viewDetails")}
                            href={detailHref}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {invoicesMeta && invoicesMeta.totalPages > 1 ? (
                <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-secondary)]">
                  <span className="tabular-nums">
                    {t("invoices.paginationSummary", {
                      page: invoicesMeta.page,
                      totalPages: invoicesMeta.totalPages,
                      totalItems: invoicesMeta.totalItems,
                    })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasPreviousPage}
                      onClick={() => syncUrl({ page: Math.max(1, page - 1) })}
                      className="min-h-[max(1.75rem,var(--target-size))]"
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!invoicesMeta.hasNextPage}
                      onClick={() => syncUrl({ page: page + 1 })}
                      className="min-h-[max(1.75rem,var(--target-size))]"
                    >
                      {t("pagination.next")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
