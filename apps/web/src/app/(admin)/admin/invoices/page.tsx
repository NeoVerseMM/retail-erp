"use client";

import { useQuery } from "@tanstack/react-query";
import { compareDecimal, sumMoney } from "@retail-erp/shared-utils";
import { CheckCircle2, Clock, FilePlus2, FileText, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";

type InvoiceStatusFilter = "" | "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";

function parseStatusFilter(raw: string | null): InvoiceStatusFilter {
  if (raw === "DRAFT" || raw === "FINALIZED" || raw === "MIGRATED" || raw === "VOIDED") {
    return raw;
  }
  return "";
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

  const statusChipOptions: readonly {
    readonly value: InvoiceStatusFilter;
    readonly label: string;
  }[] = [
    { value: "", label: t("filters.allStatuses") },
    { value: "DRAFT", label: localizeStatus("DRAFT") },
    { value: "FINALIZED", label: localizeStatus("FINALIZED") },
    { value: "MIGRATED", label: t("invoices.statusMigrated") },
    { value: "VOIDED", label: localizeStatus("VOIDED") },
  ];

  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const urlSearch = searchParams.get("search") ?? "";
  const statusFilter = parseStatusFilter(searchParams.get("status"));
  const branchFilter = searchParams.get("branchId") ?? "";
  const unpaidOnly = searchParams.get("unpaid") === "1";
  const page = parsePositivePage(searchParams.get("page"));

  const [searchOverride, setSearchOverride] = useState<{
    readonly param: string;
    readonly value: string;
  } | null>(null);
  const searchTerm =
    searchOverride && searchOverride.param === urlSearch ? searchOverride.value : urlSearch;

  function buildUrlParams(overrides: {
    readonly search?: string;
    readonly status?: InvoiceStatusFilter;
    readonly branchId?: string;
    readonly unpaid?: boolean;
    readonly page?: number;
  }): URLSearchParams {
    const nextSearch = overrides.search !== undefined ? overrides.search : searchTerm;
    const nextStatus = overrides.status !== undefined ? overrides.status : statusFilter;
    const nextBranchId = overrides.branchId !== undefined ? overrides.branchId : branchFilter;
    const nextUnpaid = overrides.unpaid !== undefined ? overrides.unpaid : unpaidOnly;
    const nextPage = overrides.page !== undefined ? overrides.page : page;

    const params = new URLSearchParams();
    if (nextSearch.trim()) {
      params.set("search", nextSearch.trim());
    }
    if (nextStatus) {
      params.set("status", nextStatus);
    }
    if (nextBranchId) {
      params.set("branchId", nextBranchId);
    }
    if (nextUnpaid) {
      params.set("unpaid", "1");
    }
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    return params;
  }

  function syncUrl(overrides: {
    readonly search?: string;
    readonly status?: InvoiceStatusFilter;
    readonly branchId?: string;
    readonly unpaid?: boolean;
    readonly page?: number;
  }): void {
    const next = buildReturnTo("/admin/invoices", buildUrlParams(overrides));
    router.replace(next, { scroll: false });
  }

  const currentReturnTo = buildReturnTo("/admin/invoices", buildUrlParams({}));
  const newInvoiceHref = appendReturnTo("/admin/invoices/new", currentReturnTo);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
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
    queryKey: ["invoices", searchTerm, statusFilter, branchFilter, unpaidOnly, page],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
            unpaidOnly,
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(branchFilter ? { branchId: branchFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.loadInvoicesError")));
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
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={t("pages.invoices.title")}
        subtitle={t("pages.invoices.subtitle")}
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

      {invoicesQuery.isError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{invoicesQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("invoices.summaryAria")}
        items={[
          {
            id: "inv-total-count",
            label: t("invoices.kpiTotalInvoices"),
            value: invoicesMeta?.totalItems ?? invoices.length,
            detail:
              statusFilter || unpaidOnly || branchFilter
                ? t("invoices.kpiFilteredResetHint")
                : t("invoices.kpiAllVouchersHint"),
            icon: <FileText className="size-4" />,
            active: !statusFilter && !unpaidOnly && !branchFilter,
            onClick: () => syncUrl({ status: "", unpaid: false, branchId: "", page: 1 }),
          },
          {
            id: "inv-open-ar",
            label: t("invoices.kpiOpenAr"),
            value: formatMoneyDisplay(openArTotal, currencyScale, currency),
            detail: t("invoices.kpiOpenArDetail", { count: unpaidCount }),
            tone: unpaidCount > 0 ? "warning" : "neutral",
            icon: <Receipt className="size-4" />,
            active: unpaidOnly,
            onClick: () => syncUrl({ unpaid: !unpaidOnly, page: 1 }),
          },
          {
            id: "inv-drafts",
            label: t("invoices.kpiDraftInvoices"),
            value: draftCount,
            detail:
              statusFilter === "DRAFT"
                ? t("invoices.kpiDraftsOnlyHint")
                : t("invoices.kpiPendingFinalizationHint"),
            tone: draftCount > 0 ? "accent" : "neutral",
            icon: <Clock className="size-4" />,
            active: statusFilter === "DRAFT",
            onClick: () => syncUrl({ status: statusFilter === "DRAFT" ? "" : "DRAFT", page: 1 }),
          },
          {
            id: "inv-billed-volume",
            label: t("invoices.kpiBilledVolume"),
            value: formatMoneyDisplay(activeVolumeTotal, currencyScale, currency),
            detail: t("invoices.kpiExcludesVoided"),
            icon: <CheckCircle2 className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <FilterToolbar
          embedded
          searchValue={searchTerm}
          onSearchChange={(val) => {
            setSearchOverride({ param: urlSearch, value: val });
            syncUrl({ search: val, page: 1 });
          }}
          searchInputId="inv-search-input"
          searchLabel={t("invoices.searchLabel")}
          searchPlaceholder={t("invoices.searchPlaceholder")}
          summaryText={t("common.invoicesCount", {
            count: invoicesMeta?.totalItems ?? invoices.length,
          })}
          filters={
            <div className="flex flex-wrap items-center gap-1.5">
              {showBranchFilter ? (
                <Select
                  aria-label={t("table.branch")}
                  value={branchFilter}
                  onChange={(event) => syncUrl({ branchId: event.target.value, page: 1 })}
                  className="h-8 w-auto min-w-[140px]"
                >
                  <option value="">{t("filters.allBranches")}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              {statusChipOptions.map((opt) => (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  aria-pressed={statusFilter === opt.value}
                  onClick={() => syncUrl({ status: opt.value, page: 1 })}
                  className="erp-chip"
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={unpaidOnly}
                onClick={() => syncUrl({ unpaid: !unpaidOnly, page: 1 })}
                className="erp-chip"
              >
                {t("invoices.filterUnpaidArOnly")}
              </button>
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
                            className="font-mono font-semibold whitespace-nowrap"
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
                                className="erp-cell-clamp font-medium text-[var(--text-primary)]"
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
                            className={`text-end font-semibold whitespace-nowrap tabular-nums ${
                              inv.status === "DRAFT"
                                ? "text-[var(--text-muted)]"
                                : hasBalance
                                  ? "text-[var(--status-danger-fg)]"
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
