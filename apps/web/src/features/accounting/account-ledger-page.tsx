"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { GlassDateRangePicker } from "@/components/liquid-glass";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, toApiClientError } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";

interface AccountLedgerPageProps {
  readonly accountId: string;
}

export function AccountLedgerPage({ accountId }: AccountLedgerPageProps) {
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus, formatBilingualName } = useI18n();

  const canRead = hasPermission("accounting.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const backHref = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/accounting?tab=accounts",
  );
  const currentHref = appendReturnTo(
    `/admin/accounting/accounts/${accountId}`,
    searchParams.get("returnTo"),
  );

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const ledgerQuery = useQuery({
    queryKey: ["accounting-account-ledger", accountId, fromDate, toDate, page],
    enabled: canRead && Boolean(accountId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/accounting/accounts/{id}/ledger",
        {
          params: {
            path: { id: accountId },
            query: {
              page,
              limit: 50,
              ...(fromDate ? { fromDate } : {}),
              ...(toDate ? { toDate } : {}),
            },
          },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("accounting.ledger.loadError"), response.status);
      }
      return data;
    },
  });

  const baseBreadcrumbs = [
    { label: t("pages.accounting.title"), href: "/admin/accounting" },
    { label: t("accounting.tabs.accounts"), href: backHref },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="account-ledger-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.ledger.title") }]}
          title={t("accounting.ledger.title")}
        />
        <PermissionDeniedAlert permission="accounting.read" />
      </div>
    );
  }

  if (ledgerQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="account-ledger-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />
      </div>
    );
  }

  if (ledgerQuery.isError || !ledgerQuery.data) {
    return (
      <div className="space-y-3" data-testid="account-ledger-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("accounting.ledger.title") }]}
          title={t("accounting.ledger.title")}
        />
        <QueryErrorState
          error={ledgerQuery.error ?? new Error(t("accounting.ledger.loadError"))}
          title={t("accounting.ledger.loadError")}
          fallbackMessage={t("accounting.ledger.loadError")}
          isRetrying={ledgerQuery.isFetching}
          onRetry={() => ledgerQuery.refetch()}
        />
      </div>
    );
  }

  const ledger = ledgerQuery.data;
  const bilingual = formatBilingualName(ledger.account.name, ledger.account.nameSecondary);

  return (
    <div className="space-y-2.5" data-testid="account-ledger-page">
      <PageHeader
        compact
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: ledger.account.code }]}
        title={`${ledger.account.code} — ${bilingual.primary}`}
        subtitle={bilingual.secondary ?? ledger.account.description ?? undefined}
        badge={
          <>
            <StatusBadge status={ledger.account.accountType} tone="neutral" icon={false} size="sm" />
            <StatusBadge status={ledger.account.isActive ? "ACTIVE" : "INACTIVE"} size="sm" />
          </>
        }
      />

      <Card variant="worklist">
        <FilterToolbar
          embedded
          filters={
            <GlassDateRangePicker
              id="ledger-date-range"
              ariaLabel={t("dashboard.dateRangeAriaLabel")}
              fromDate={fromDate}
              toDate={toDate}
              onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
                setFromDate(nextFrom);
                setToDate(nextTo);
                setPage(1);
              }}
              testId="ledger-date-range-picker"
            />
          }
        />

        <MetricStrip
          bare
          className="border-b border-[var(--border-subtle)]"
          ariaLabel={t("accounting.ledger.title")}
          items={[
            {
              id: "ledger-opening",
              label: t("status.OPENING_BALANCE"),
              value: formatMoneyDisplay(ledger.openingBalance, currencyScale, currency),
            },
            {
              id: "ledger-debits",
              label: t("accounting.ledger.periodDebits"),
              value: formatMoneyDisplay(ledger.periodDebitTotal, currencyScale, currency),
            },
            {
              id: "ledger-credits",
              label: t("accounting.ledger.periodCredits"),
              value: formatMoneyDisplay(ledger.periodCreditTotal, currencyScale, currency),
            },
            {
              id: "ledger-closing",
              label: t("accounting.ledger.closingBalance"),
              value: formatMoneyDisplay(ledger.closingBalance, currencyScale, currency),
            },
          ]}
        />

        <CardContent className="p-0">
          {ledger.data.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("accounting.ledger.emptyTitle")}
                description={t("accounting.ledger.emptyDesc")}
              />
            </div>
          ) : (
            <ResponsiveTableWrapper headingId="account-ledger-heading" mode="scroll" flush>
              <h3 id="account-ledger-heading" className="sr-only">
                {t("accounting.ledger.title")}
              </h3>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.date")}</th>
                    <th>{t("accounting.journals.colEntryNumber")}</th>
                    <th>{t("invoices.sourceLabel")}</th>
                    <th>{t("accounting.journals.colMemo")}</th>
                    <th className="text-end">{t("accounting.journals.colDebit")}</th>
                    <th className="text-end">{t("accounting.journals.colCredit")}</th>
                    <th className="text-end">{t("accounting.ledger.colRunningBalance")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.data.map((line) => {
                    const entryHref = appendReturnTo(
                      `/admin/accounting/journals/${line.journalEntryId}`,
                      currentHref,
                    );
                    const memoText = line.description || line.memo;
                    return (
                      <tr key={line.lineId}>
                        <td
                          data-label={t("table.date")}
                          className="erp-type-table-cell whitespace-nowrap"
                        >
                          {formatDisplayDateTime(line.entryDate, locale)}
                        </td>
                        <td
                          data-label={t("accounting.journals.colEntryNumber")}
                          className="erp-type-table-cell font-mono whitespace-nowrap"
                        >
                          <Link
                            href={entryHref}
                            className="text-[var(--accent-interactive)] hover:underline"
                          >
                            {line.entryNumber}
                          </Link>
                        </td>
                        <td
                          data-label={t("invoices.sourceLabel")}
                          className="erp-type-table-cell text-[var(--text-secondary)] whitespace-nowrap"
                        >
                          {localizeStatus(line.sourceType)}
                        </td>
                        <td data-label={t("accounting.journals.colMemo")}>
                          <div title={memoText} className="max-w-[16rem] truncate xl:max-w-[20rem]">
                            {memoText}
                          </div>
                        </td>
                        <td
                          data-label={t("accounting.journals.colDebit")}
                          className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                        >
                          {formatMoneyDisplay(line.debit, currencyScale, currency)}
                        </td>
                        <td
                          data-label={t("accounting.journals.colCredit")}
                          className="erp-type-table-cell text-end tabular-nums whitespace-nowrap"
                        >
                          {formatMoneyDisplay(line.credit, currencyScale, currency)}
                        </td>
                        <td
                          data-label={t("accounting.ledger.colRunningBalance")}
                          className="erp-type-table-cell text-end font-semibold tabular-nums whitespace-nowrap"
                        >
                          {line.runningBalance !== null && line.runningBalance !== undefined
                            ? formatMoneyDisplay(line.runningBalance, currencyScale, currency)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}

          {ledger.meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5">
              <span className="erp-type-caption text-[var(--text-muted)]">
                {ledger.meta.page} / {ledger.meta.totalPages}
              </span>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!ledger.meta.hasPreviousPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t("pagination.previous")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!ledger.meta.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("pagination.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
