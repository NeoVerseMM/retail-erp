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
import { formatMessage } from "@/i18n/helpers";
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
  const cust = t.modules.customers;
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
        throw new Error(extractApiErrorMessage(error, cust.statementLoadError));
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
          ? formatMessage(cust.statementTitleWithCode, { code: stmt.customerCode })
          : cust.statementTitle
      }
      description={
        stmt
          ? `${stmt.customerName} · ${
              stmt.creditDays > 0
                ? formatMessage(cust.netDays, { days: stmt.creditDays })
                : cust.cashImmediate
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
            <span>{cust.printStatement}</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t.common.close}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-3 print:hidden">
          <div className="space-y-1">
            <Label htmlFor="cust-stmt-from">{cust.fromDateLabel}</Label>
            <Input
              id="cust-stmt-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cust-stmt-to">{cust.toDateLabel}</Label>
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
              {cust.clearDates}
            </Button>
          </div>
        </div>

        {statementQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} label={t.actions.loading} />
        ) : statementQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{cust.statementErrorTitle}</AlertTitle>
            <AlertDescription>{statementQuery.error.message}</AlertDescription>
          </Alert>
        ) : stmt ? (
          <div className="space-y-4 print:text-black">
            <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-6">
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.colCreditLimit}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {stmt.creditLimit
                    ? formatMoneyDisplay(stmt.creditLimit, currencyScale, currency)
                    : cust.unrestricted}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.statementOpeningAr}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.statementInvoiced}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.statementPaidCredited}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.statementPeriodClosing}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.closingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {cust.statementLiveOpenAr}
                </p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(stmt.currentOutstandingAr, currencyScale, currency)}
                </p>
              </div>
            </div>

            {stmt.entries.length === 0 ? (
              <EmptyState title={cust.statementEmpty} />
            ) : (
              <ResponsiveTableWrapper headingId="cust-stmt-table" mode="scroll" flush>
                <table className="responsive-table" aria-labelledby="cust-stmt-table">
                  <thead>
                    <tr>
                      <th>{t.table.date}</th>
                      <th>{cust.colType}</th>
                      <th>{cust.colDocumentNumber}</th>
                      <th>{cust.colDescription}</th>
                      <th className="text-end">{cust.statementInvoiced}</th>
                      <th className="text-end">{cust.statementPaidCredited}</th>
                      <th className="text-end">{t.table.balance}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stmt.entries.map((entry, idx) => (
                      <tr key={`${entry.documentId}-${entry.entryType}-${idx}`}>
                        <td
                          data-label={t.table.date}
                          className="font-mono text-xs whitespace-nowrap"
                        >
                          {formatDisplayDate(entry.date, locale)}
                        </td>
                        <td data-label={cust.colType}>
                          <StatusBadge
                            status={entry.entryType}
                            label={localizeStatus(entry.entryType)}
                          />
                        </td>
                        <td
                          data-label={cust.colDocumentNumber}
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {entry.documentNumber}
                        </td>
                        <td data-label={cust.colDescription} className="text-xs">
                          <p>{entry.description}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {entry.branchName}
                            {entry.dueDate
                              ? ` · ${formatMessage(cust.dueDatePrefix, {
                                  date: formatDisplayDate(entry.dueDate, locale),
                                })}`
                              : ""}
                            {entry.referenceNo
                              ? ` · ${formatMessage(cust.refPrefix, { ref: entry.referenceNo })}`
                              : ""}
                          </p>
                        </td>
                        <td
                          data-label={cust.statementInvoiced}
                          className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {compareDecimal(entry.debit, "0") > 0
                            ? formatMoneyDisplay(entry.debit, currencyScale, currency)
                            : "—"}
                        </td>
                        <td
                          data-label={cust.statementPaidCredited}
                          className="text-end font-mono text-xs whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                        >
                          {compareDecimal(entry.credit, "0") > 0
                            ? formatMoneyDisplay(entry.credit, currencyScale, currency)
                            : "—"}
                        </td>
                        <td
                          data-label={t.table.balance}
                          className="text-end font-mono text-xs font-semibold whitespace-nowrap tabular-nums"
                        >
                          {formatMoneyDisplay(entry.runningBalance, currencyScale, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </div>
        ) : null}
      </div>
    </SlideOverDrawer>
  );
}
