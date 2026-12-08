"use client";

import { compareDecimal, sumMoney, toDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, toApiClientError } from "@/lib/api";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useAuth } from "@/providers/auth-provider";

type CustomerQuickFilter = "ALL" | "OPEN_AR" | "STORE_CREDIT" | "PORTAL_ACTIVE";

function parseQuickFilter(raw: string | null): CustomerQuickFilter {
  if (raw === "OPEN_AR" || raw === "STORE_CREDIT" || raw === "PORTAL_ACTIVE") {
    return raw;
  }
  return "ALL";
}

function parsePositivePage(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function computeCreditUtilization(
  openAr: string,
  creditLimit: string | null | undefined,
): string | null {
  if (!creditLimit) {
    return null;
  }
  try {
    const arDec = toDecimal(openAr);
    const limitDec = toDecimal(creditLimit);
    if (!limitDec.gt(0)) {
      return null;
    }
    const pct = arDec.div(limitDec).mul(100);
    if (pct.lte(0)) {
      return "0.0";
    }
    if (pct.gte(100)) {
      return "100.0";
    }
    return pct.toDecimalPlaces(1).toFixed(1);
  } catch {
    return null;
  }
}

function CustomersLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />;
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<CustomersLoadingFallback />}>
      <CustomersPageContent />
    </Suspense>
  );
}

function CustomersPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();

  const canRead = hasPermission("customers.read");
  const canWrite = hasPermission("customers.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const urlSearch = searchParams.get("search") ?? "";
  const quickFilter = parseQuickFilter(searchParams.get("filter"));
  const includeArchived = searchParams.get("archived") === "1";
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
    readonly filter?: CustomerQuickFilter;
    readonly archived?: boolean;
    readonly page?: number;
  }): URLSearchParams {
    const nextSearch = overrides.search !== undefined ? overrides.search : debouncedSearchTerm;
    const nextFilter = overrides.filter !== undefined ? overrides.filter : quickFilter;
    const nextArchived = overrides.archived !== undefined ? overrides.archived : includeArchived;
    const nextPage = overrides.page !== undefined ? overrides.page : effectivePage;

    const params = new URLSearchParams();
    if (nextSearch.trim()) {
      params.set("search", nextSearch.trim());
    }
    if (nextFilter !== "ALL") {
      params.set("filter", nextFilter);
    }
    if (nextArchived) {
      params.set("archived", "1");
    }
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    return params;
  }

  function syncUrl(overrides: {
    readonly search?: string;
    readonly filter?: CustomerQuickFilter;
    readonly archived?: boolean;
    readonly page?: number;
  }): void {
    const next = buildReturnTo("/admin/customers", buildUrlParams(overrides));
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
    if (quickFilter !== "ALL") {
      params.set("filter", quickFilter);
    }
    if (includeArchived) {
      params.set("archived", "1");
    }
    router.replace(buildReturnTo("/admin/customers", params), { scroll: false });
  }, [debouncedSearchTerm, includeArchived, quickFilter, router, urlSearch]);

  const currentReturnTo = buildReturnTo("/admin/customers", buildUrlParams({}));
  const newCustomerHref = appendReturnTo("/admin/customers/new", currentReturnTo);

  const customersQuery = useQuery({
    queryKey: ["customers", debouncedSearchTerm, includeArchived, effectivePage],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/customers", {
        params: {
          query: {
            page: effectivePage,
            limit: 100,
            sortOrder: "asc",
            includeArchived,
            ...(debouncedSearchTerm.trim() ? { search: debouncedSearchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadCustomers"), response.status);
      }
      return data;
    },
  });

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.crm")}
          title={t("pages.customers.title")}
          subtitle={t("pages.customers.subtitle")}
        />
        <PermissionDeniedAlert permission="customers.read" />
      </div>
    );
  }

  const customers = customersQuery.data?.data ?? [];
  const customersMeta = customersQuery.data?.meta;
  const totalOpenAr = sumMoney(
    customers.map((c) => c.outstandingArBalance),
    currencyScale,
  );
  const totalStoreCredit = sumMoney(
    customers.map((c) => c.availableCreditBalance),
    currencyScale,
  );
  const openArCount = customers.filter((c) => {
    try {
      return compareDecimal(c.outstandingArBalance, "0") > 0;
    } catch {
      return false;
    }
  }).length;
  const storeCreditCount = customers.filter((c) => {
    try {
      return compareDecimal(c.availableCreditBalance, "0") > 0;
    } catch {
      return false;
    }
  }).length;
  const portalEnabledCount = customers.filter((c) => Boolean(c.portalAccount?.isActive)).length;

  const visibleCustomers = customers.filter((c) => {
    if (quickFilter === "OPEN_AR") {
      try {
        return compareDecimal(c.outstandingArBalance, "0") > 0;
      } catch {
        return false;
      }
    }
    if (quickFilter === "STORE_CREDIT") {
      try {
        return compareDecimal(c.availableCreditBalance, "0") > 0;
      } catch {
        return false;
      }
    }
    if (quickFilter === "PORTAL_ACTIVE") {
      return Boolean(c.portalAccount?.isActive);
    }
    return true;
  });

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.customers.title")}
        actions={
          canWrite ? (
            <Button asChild size="sm" data-testid="customers-new-button" className="gap-1.5">
              <Link href={newCustomerHref}>
                <UserPlus className="size-3.5" aria-hidden="true" />
                <span>{t("actions.newCustomer")}</span>
              </Link>
            </Button>
          ) : null
        }
      />

      <ContextRail
        ariaLabel={t("customers.metricStripAria")}
        items={[
          {
            id: "cust-open-ar",
            label: t("customers.metricOpenArLabel"),
            value: formatMoneyDisplay(totalOpenAr, currencyScale, currency),
            tone: compareDecimal(totalOpenAr, "0") > 0 ? "warning" : "neutral",
            active: quickFilter === "OPEN_AR",
            onClick: () => syncUrl({ filter: quickFilter === "OPEN_AR" ? "ALL" : "OPEN_AR" }),
          },
          {
            id: "cust-store-credit",
            label: t("customers.metricStoreCreditLabel"),
            value: formatMoneyDisplay(totalStoreCredit, currencyScale, currency),
            active: quickFilter === "STORE_CREDIT",
            onClick: () =>
              syncUrl({ filter: quickFilter === "STORE_CREDIT" ? "ALL" : "STORE_CREDIT" }),
          },
        ]}
        trailing={
          <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
            {customersMeta?.totalItems ?? customers.length} {t("customers.accountsTitle")} ·{" "}
            {portalEnabledCount} {t("customers.filterPortalActive")}
          </span>
        }
      />

      <Card variant="worklist">
        <h2 id="customers-table-heading" className="sr-only">
          {t("customers.accountsTitle")}
        </h2>

        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={(val) => {
            setSearchOverride({ param: urlSearch, value: val });
          }}
          searchInputId="cust-search"
          searchLabel={t("customers.searchLabel")}
          searchPlaceholder={t("customers.searchPlaceholder")}
          summaryText={t("customers.summaryCount", {
            visible: visibleCustomers.length,
            total: customers.length,
          })}
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <FilterDropdown<CustomerQuickFilter>
                ariaLabel={t("customers.accountsTitle")}
                testId="customers-quick-filter"
                defaultValue="ALL"
                value={quickFilter}
                options={[
                  {
                    value: "ALL",
                    label: t("customers.filterAll"),
                    count: customers.length,
                  },
                  {
                    value: "OPEN_AR",
                    label: t("table.openAr"),
                    count: openArCount,
                  },
                  {
                    value: "STORE_CREDIT",
                    label: t("table.storeCredit"),
                    count: storeCreditCount,
                  },
                  {
                    value: "PORTAL_ACTIVE",
                    label: t("customers.filterPortalActive"),
                    count: portalEnabledCount,
                  },
                ]}
                onChange={(nextFilter) => syncUrl({ filter: nextFilter })}
              />
              <label className="erp-surface-subtle erp-type-label flex cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] px-3 py-1">
                <Checkbox
                  checked={includeArchived}
                  onChange={(event) => syncUrl({ archived: event.target.checked, page: 1 })}
                />
                <span>{t("filters.includeArchived")}</span>
              </label>
            </div>
          }
        />

        <CardContent className="p-0">
          {customersQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
            </div>
          ) : customersQuery.isError ? (
            <div className="p-4">
              <QueryErrorState
                error={customersQuery.error}
                title={t("customers.actionErrorTitle")}
                fallbackMessage={t("errors.loadCustomers")}
                isRetrying={customersQuery.isFetching}
                onRetry={() => customersQuery.refetch()}
                testId="customers-query-error"
              />
            </div>
          ) : visibleCustomers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
                actionLabel={canWrite ? t("actions.newCustomer") : undefined}
                onAction={canWrite ? () => router.push(newCustomerHref) : undefined}
              />
            </div>
          ) : (
            <>
              <ResponsiveTableWrapper
                headingId="customers-table-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.code")}</th>
                      <th className="min-w-[150px]">{t("table.name")}</th>
                      <th>{t("table.phone")}</th>
                      <th>{t("customers.colCreditLimit")}</th>
                      <th className="text-end">{t("table.openAr")}</th>
                      <th className="text-end">{t("table.storeCredit")}</th>
                      <th>{t("customers.colMobilePortal")}</th>
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleCustomers.map((customer) => {
                      const detailHref = appendReturnTo(
                        `/admin/customers/${customer.id}`,
                        currentReturnTo,
                      );
                      const custLabel = formatBilingualName(customer.name, customer.nameSecondary);
                      const utilPct = computeCreditUtilization(
                        customer.outstandingArBalance,
                        customer.creditLimit,
                      );
                      const hasAr = (() => {
                        try {
                          return compareDecimal(customer.outstandingArBalance, "0") > 0;
                        } catch {
                          return false;
                        }
                      })();
                      return (
                        <tr
                          key={customer.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              router.push(detailHref);
                            }
                          }}
                        >
                          <td
                            data-label={t("table.code")}
                            className="font-mono font-medium whitespace-nowrap text-[var(--text-secondary)]"
                          >
                            <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                              <span>{customer.code}</span>
                              {customer.isWalkIn ? (
                                <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-1.5 py-0.5 font-medium">
                                  {t("common.walkInBadge")}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.name")}
                            data-stack-primary
                            className="min-w-[150px] text-[var(--text-primary)] sm:max-w-[260px]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center justify-start gap-1.5">
                                <span
                                  className={`erp-type-body-strong erp-cell-clamp ${
                                    myanmarScriptClassName(custLabel.primary) ?? ""
                                  }`.trim()}
                                  title={custLabel.primary}
                                >
                                  {custLabel.primary}
                                </span>
                                {!customer.isActive ? <StatusBadge status="ARCHIVED" /> : null}
                              </div>
                              {custLabel.secondary ? (
                                <div
                                  className="erp-type-caption font-myanmar erp-cell-clamp"
                                  title={custLabel.secondary}
                                >
                                  {custLabel.secondary}
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.phone")}
                            className="font-mono whitespace-nowrap tabular-nums"
                          >
                            {customer.phone ?? "—"}
                          </td>
                          <td
                            data-label={t("customers.colCreditLimit")}
                            className="whitespace-nowrap"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1 font-sans whitespace-nowrap tabular-nums">
                                <span>
                                  {customer.creditLimit
                                    ? formatMoneyDisplay(
                                        customer.creditLimit,
                                        currencyScale,
                                        currency,
                                      )
                                    : t("customers.unrestricted")}
                                </span>
                                {customer.creditDays > 0 ? (
                                  <span className="erp-surface-subtle erp-type-label rounded-[var(--radius-pill)] px-1.5 py-0.5 font-medium">
                                    {t("common.netDays", { days: customer.creditDays })}
                                  </span>
                                ) : null}
                              </div>
                              {utilPct !== null ? (
                                <div className="mt-0.5 space-y-0.5">
                                  <div className="h-1 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${utilPct}%` }}
                                      className={`h-full rounded-[var(--radius-pill)] ${
                                        toDecimal(utilPct).gte(95)
                                          ? "bg-[var(--status-danger-fg)]"
                                          : toDecimal(utilPct).gte(75)
                                            ? "bg-[var(--status-warning-fg)]"
                                            : "bg-[var(--accent-teal)]"
                                      }`}
                                    />
                                  </div>
                                  <p className="erp-type-caption tabular-nums">
                                    {t("customers.utilizedPct", { pct: utilPct })}
                                  </p>
                                </div>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("table.openAr")}
                            className={`text-end font-sans whitespace-nowrap tabular-nums ${
                              hasAr
                                ? "font-semibold text-[var(--status-warning-fg)]"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            {formatMoneyDisplay(
                              customer.outstandingArBalance,
                              currencyScale,
                              currency,
                            )}
                          </td>
                          <td
                            data-label={t("table.storeCredit")}
                            className="text-end font-sans whitespace-nowrap tabular-nums"
                          >
                            {formatMoneyDisplay(
                              customer.availableCreditBalance,
                              currencyScale,
                              currency,
                            )}
                          </td>
                          <td
                            data-label={t("customers.colMobilePortal")}
                            className="whitespace-nowrap"
                          >
                            {customer.isWalkIn ? (
                              <span className="text-[var(--text-muted)]">
                                {t("customers.notApplicable")}
                              </span>
                            ) : customer.portalAccount ? (
                              <div className="flex flex-col items-end gap-0.5 sm:items-start">
                                <StatusBadge
                                  status={customer.portalAccount.isActive ? "ACTIVE" : "SUSPENDED"}
                                />
                                <span className="erp-type-caption font-mono tabular-nums">
                                  {customer.portalAccount.phone}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[var(--text-muted)]">
                                {t("customers.notEnabled")}
                              </span>
                            )}
                          </td>
                          <RowChevronCell
                            label={`${t("actions.viewDetails")}: ${customer.code}`}
                            href={detailHref}
                            dataLabel={t("actions.viewDetails")}
                          />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {customersMeta && customersMeta.totalPages > 1 ? (
                <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-secondary)]">
                  <span className="tabular-nums">
                    {t("pagination.pageOfTotal", {
                      page: customersMeta.page,
                      totalPages: customersMeta.totalPages,
                    })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!customersMeta.hasPreviousPage}
                      onClick={() => syncUrl({ page: Math.max(1, page - 1) })}
                      className="min-h-[max(1.75rem,var(--target-size))]"
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!customersMeta.hasNextPage}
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
