"use client";

import { useQuery } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { Printer } from "lucide-react";
import { useState } from "react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";

interface CustomerStatementDrawerProps {
  readonly customerId: string | null;
  readonly customerLabel?: string;
  readonly onClose: () => void;
  readonly currency: string;
  readonly currencyScale: number;
}

export function CustomerStatementDrawer({
  customerId,
  customerLabel,
  onClose,
  currency,
  currencyScale,
}: CustomerStatementDrawerProps) {
  const { t, locale, localizeStatus } = useI18n();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const statementQuery = useQuery({
    queryKey: ["customer-statement", customerId, fromDate, toDate],
    enabled: Boolean(customerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers/{id}/statement", {
        params: {
          path: { id: customerId! },
          query: {
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("customers.statementLoadError")));
      }
      return data;
    },
  });

  const stmt = statementQuery.data;

  return (
    <SlideOverDrawer
      open={Boolean(customerId)}
      onClose={onClose}
      title={
        stmt
          ? t("customers.statementTitleWithCode", { code: stmt.customerCode })
          : t("customers.statementTitle")
      }
      description={
        stmt
          ? `${stmt.customerName} · ${
              stmt.creditDays > 0
                ? t("common.netDays", { days: stmt.creditDays })
                : t("customers.cashImmediate")
            }`
          : customerLabel
      }
      testId="customer-statement-drawer"
      size="lg"
      footer={
        <div className="flex flex-wrap justify-between gap-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!stmt}
            onClick={() => window.print()}
            className="gap-1.5"
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>{t("actions.printStatement")}</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-3 print:hidden">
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
        </div>

        {statementQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} label={t("actions.loading")} />
        ) : statementQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{t("errors.unableToLoadStatement")}</AlertTitle>
            <AlertDescription>{statementQuery.error.message}</AlertDescription>
          </Alert>
        ) : stmt ? (
          <div className="space-y-4 print:text-black">
            <div className="erp-surface-subtle grid grid-cols-2 gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-3">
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
            </div>

            {stmt.entries.length === 0 ? (
              <EmptyState title={t("customers.statementEmpty")} />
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
                            <StatusBadge
                              status={entry.entryType}
                              label={localizeStatus(entry.entryType)}
                            />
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
          </div>
        ) : null}
      </div>
    </SlideOverDrawer>
  );
}
