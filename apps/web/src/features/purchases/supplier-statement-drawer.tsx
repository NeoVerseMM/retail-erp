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

interface SupplierStatementDrawerProps {
  readonly supplierId: string | null;
  readonly supplierLabel?: string;
  readonly onClose: () => void;
  readonly currency: string;
  readonly currencyScale: number;
}

export function SupplierStatementDrawer({
  supplierId,
  supplierLabel,
  onClose,
  currency,
  currencyScale,
}: SupplierStatementDrawerProps) {
  const { t, locale, localizeStatus } = useI18n();
  const m = t.modules.purchases;
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const statementQuery = useQuery({
    queryKey: ["supplier-statement", supplierId, fromDate, toDate],
    enabled: Boolean(supplierId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers/{id}/statement", {
        params: {
          path: { id: supplierId! },
          query: {
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, m.errors.loadStatement));
      }
      return data;
    },
  });

  const stmt = statementQuery.data;

  return (
    <SlideOverDrawer
      open={Boolean(supplierId)}
      onClose={onClose}
      title={
        stmt
          ? formatMessage(m.statementTitleWithCode, { code: stmt.supplierCode })
          : m.statementTitleFallback
      }
      description={
        stmt
          ? formatMessage(m.statementDesc, {
              name: stmt.supplierName,
              days: stmt.paymentTermsDays,
            })
          : supplierLabel
      }
      testId="supplier-statement-drawer"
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
            <span>{m.printStatementButton}</span>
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
            <Label htmlFor="sup-stmt-from">{m.fromDateLabel}</Label>
            <Input
              id="sup-stmt-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sup-stmt-to">{m.toDateLabel}</Label>
            <Input
              id="sup-stmt-to"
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
              {m.clearDatesButton}
            </Button>
          </div>
        </div>

        {statementQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} label={t.actions.loading} />
        ) : statementQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{m.unableToLoadStatementTitle}</AlertTitle>
            <AlertDescription>{statementQuery.error.message}</AlertDescription>
          </Alert>
        ) : stmt ? (
          <div className="space-y-4 print:text-black">
            <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {m.openingApLabel}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {m.billedDebitsLabel}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {m.paidCreditedLabel}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {m.periodClosingLabel}
                </p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.closingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  {m.liveOpenApLabel}
                </p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(stmt.currentApBalance, currencyScale, currency)}
                </p>
              </div>
            </div>

            {stmt.entries.length === 0 ? (
              <EmptyState title={m.noMovementsEmptyTitle} />
            ) : (
              <ResponsiveTableWrapper headingId="sup-stmt-table" mode="scroll" flush>
                <table className="responsive-table" aria-labelledby="sup-stmt-table">
                  <thead>
                    <tr>
                      <th>{t.table.date}</th>
                      <th>{m.colType}</th>
                      <th>{m.colDocumentNumber}</th>
                      <th>{m.colDescription}</th>
                      <th className="text-end">{m.colBilled}</th>
                      <th className="text-end">{m.colSettled}</th>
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
                        <td data-label={m.colType}>
                          <StatusBadge
                            status={entry.entryType}
                            label={localizeStatus(entry.entryType)}
                          />
                        </td>
                        <td
                          data-label={m.colDocumentNumber}
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {entry.documentNumber}
                        </td>
                        <td data-label={m.colDescription} className="text-xs">
                          <p>{entry.description}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {entry.branchName}
                            {entry.dueDate
                              ? ` · ${formatMessage(m.dueShortPrefix, { date: formatDisplayDate(entry.dueDate, locale) })}`
                              : ""}
                            {entry.referenceNo
                              ? ` · ${formatMessage(m.refPrefix, { ref: entry.referenceNo })}`
                              : ""}
                          </p>
                        </td>
                        <td
                          data-label={m.colBilled}
                          className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {compareDecimal(entry.debit, "0") > 0
                            ? formatMoneyDisplay(entry.debit, currencyScale, currency)
                            : "—"}
                        </td>
                        <td
                          data-label={m.colSettled}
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
