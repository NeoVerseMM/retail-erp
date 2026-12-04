"use client";

import { useQuery } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { Printer } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";

export function CustomerStatementPage({ customerId }: { readonly customerId: string }) {
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, locale } = useI18n();

  const canRead = hasPermission("customers.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/customers");
  const rawReturnTo = listReturnTo === "/admin/customers" ? null : listReturnTo;
  const detailHref = appendReturnTo(`/admin/customers/${customerId}`, rawReturnTo);

  const [fromDate, setFromDate] = useState(() => searchParams.get("fromDate") ?? "");
  const [toDate, setToDate] = useState(() => searchParams.get("toDate") ?? "");

  const statementQuery = useQuery({
    queryKey: ["customer-statement", customerId, fromDate, toDate],
    enabled: canRead,
    retry: false,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/customers/{id}/statement", {
        params: {
          path: { id: customerId },
          query: {
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.statementLoadError")));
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
          title={t("detailNav.customerStatement")}
          backHref={detailHref}
          breadcrumbs={[
            { label: t("nav.customers"), href: listReturnTo },
            { label: t("detailNav.customerDetails"), href: detailHref },
            { label: t("detailNav.customerStatement") },
          ]}
        />
        <PermissionDeniedAlert
          permission="customers.read"
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  const stmt = statementQuery.data;

  return (
    <div className="space-y-3" data-testid="customer-statement-page">
      <PageHeader
        compact
        eyebrow={t("domains.crm")}
        title={
          stmt
            ? t("customers.statementTitleWithCode", { code: stmt.customerCode })
            : t("customers.statementTitle")
        }
        subtitle={
          stmt
            ? `${stmt.customerName} · ${
                stmt.creditDays > 0
                  ? t("common.netDays", { days: stmt.creditDays })
                  : t("customers.cashImmediate")
              }`
            : undefined
        }
        backHref={detailHref}
        backLabel={t("actions.back")}
        breadcrumbs={[
          { label: t("nav.customers"), href: listReturnTo },
          {
            label: stmt ? stmt.customerName : t("detailNav.customerDetails"),
            href: detailHref,
          },
          { label: t("detailNav.customerStatement") },
        ]}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!stmt}
            onClick={() => window.print()}
            className="gap-1.5 print:hidden"
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>{t("actions.printStatement")}</span>
          </Button>
        }
      />

      <Card className="print:hidden">
        <CardContent className="grid gap-3 pt-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="cust-stmt-from">{t("filters.fromDate")}</Label>
            <Input
              id="cust-stmt-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cust-stmt-to">{t("filters.toDate")}</Label>
            <Input
              id="cust-stmt-to"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!fromDate && !toDate}
              onClick={() => {
                setFromDate("");
                setToDate("");
              }}
            >
              {t("filters.clearDates")}
            </Button>
          </div>
        </CardContent>
      </Card>

      {statementQuery.isLoading ? (
        <TableSkeleton rows={5} columns={6} label={t("detailNav.loadingRecord")} />
      ) : statementQuery.isError ? (
        <div className="space-y-3">
          <Alert variant="destructive">
            <AlertTitle>{t("errors.unableToLoadStatement")}</AlertTitle>
            <AlertDescription>{statementQuery.error.message}</AlertDescription>
          </Alert>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => statementQuery.refetch()}
          >
            {t("actions.retry")}
          </Button>
        </div>
      ) : !stmt ? (
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-3 print:text-black">
          <Card>
            <CardContent className="grid grid-cols-2 gap-3 pt-3 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("customers.colCreditLimit")}
                </p>
                <p className="erp-type-body-strong tabular-nums">
                  {stmt.creditLimit
                    ? formatMoneyDisplay(stmt.creditLimit, currencyScale, currency)
                    : t("customers.unrestricted")}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("customers.statementOpeningAr")}
                </p>
                <p className="erp-type-body-strong tabular-nums">
                  {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("customers.statementInvoiced")}
                </p>
                <p className="erp-type-body-strong tabular-nums">
                  {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">{t("table.paidCredited")}</p>
                <p className="erp-type-body-strong tabular-nums">
                  {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("common.periodClosing")}
                </p>
                <p className="erp-type-body-strong tabular-nums">
                  {formatMoneyDisplay(stmt.closingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("customers.statementLiveOpenAr")}
                </p>
                <p className="erp-type-financial-amount text-[var(--accent-interactive)]">
                  {formatMoneyDisplay(stmt.currentOutstandingAr, currencyScale, currency)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card variant="worklist">
            <CardContent className="p-0">
              {stmt.entries.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t("customers.statementEmpty")} />
                </div>
              ) : (
                <div>
                  <h3 id="cust-stmt-table" className="sr-only">
                    {t("common.statement")}
                  </h3>
                  <ResponsiveTableWrapper headingId="cust-stmt-table" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.date")}</th>
                          <th>{t("table.type")}</th>
                          <th>{t("table.documentNumber")}</th>
                          <th>{t("table.description")}</th>
                          <th className="text-end">{t("customers.statementInvoiced")}</th>
                          <th className="text-end">{t("table.paidCredited")}</th>
                          <th className="text-end">{t("table.balance")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stmt.entries.map((entry, idx) => (
                          <tr key={`${entry.documentId}-${entry.entryType}-${idx}`}>
                            <td
                              data-label={t("table.date")}
                              className="font-sans whitespace-nowrap tabular-nums"
                            >
                              {formatDisplayDate(entry.date, locale)}
                            </td>
                            <td data-label={t("table.type")}>
                              <StatusBadge status={entry.entryType} />
                            </td>
                            <td
                              data-label={t("table.documentNumber")}
                              className="font-mono font-semibold whitespace-nowrap"
                            >
                              {entry.documentNumber}
                            </td>
                            <td data-label={t("table.description")}>
                              <p>{entry.description}</p>
                              <p className="erp-type-caption">
                                {entry.branchName}
                                {entry.dueDate
                                  ? ` · ${t("common.dueDatePrefix", {
                                      date: formatDisplayDate(entry.dueDate, locale),
                                    })}`
                                  : ""}
                                {entry.referenceNo
                                  ? ` · ${t("common.refPrefix", { ref: entry.referenceNo })}`
                                  : ""}
                              </p>
                            </td>
                            <td
                              data-label={t("customers.statementInvoiced")}
                              className="text-end font-sans whitespace-nowrap tabular-nums"
                            >
                              {compareDecimal(entry.debit, "0") > 0
                                ? formatMoneyDisplay(entry.debit, currencyScale, currency)
                                : "—"}
                            </td>
                            <td
                              data-label={t("table.paidCredited")}
                              className="text-end font-sans whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                            >
                              {compareDecimal(entry.credit, "0") > 0
                                ? formatMoneyDisplay(entry.credit, currencyScale, currency)
                                : "—"}
                            </td>
                            <td
                              data-label={t("table.balance")}
                              className="text-end font-sans font-semibold whitespace-nowrap tabular-nums"
                            >
                              {formatMoneyDisplay(entry.runningBalance, currencyScale, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
