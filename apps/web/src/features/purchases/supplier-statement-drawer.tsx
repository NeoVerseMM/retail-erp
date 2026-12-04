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
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadStatement")));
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
          ? t("purchases.statementTitleWithCode", { code: stmt.supplierCode })
          : t("purchases.statementTitleFallback")
      }
      description={
        stmt
          ? t("purchases.statementDesc", {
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
            <Label htmlFor="sup-stmt-from">{t("filters.fromDate")}</Label>
            <Input
              id="sup-stmt-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sup-stmt-to">{t("filters.toDate")}</Label>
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
            <div className="erp-surface-subtle grid grid-cols-2 gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
              <div className="min-w-0">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("purchases.openingApLabel")}
                </p>
                <p className="erp-type-body-strong">
                  {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("purchases.billedDebitsLabel")}
                </p>
                <p className="erp-type-body-strong">
                  {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="erp-type-label text-[var(--text-muted)]">{t("table.paidCredited")}</p>
                <p className="erp-type-body-strong">
                  {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("common.periodClosing")}
                </p>
                <p className="erp-type-body-strong">
                  {formatMoneyDisplay(stmt.closingBalance, currencyScale, currency)}
                </p>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <p className="erp-type-label text-[var(--text-muted)]">
                  {t("purchases.liveOpenApLabel")}
                </p>
                <p className="erp-type-financial-amount text-[var(--accent-interactive)]">
                  {formatMoneyDisplay(stmt.currentApBalance, currencyScale, currency)}
                </p>
              </div>
            </div>

            {stmt.entries.length === 0 ? (
              <EmptyState title={t("purchases.noMovementsEmptyTitle")} />
            ) : (
              <>
                <h3 id="sup-stmt-table" className="sr-only">
                  {t("common.statement")}
                </h3>
                <ResponsiveTableWrapper headingId="sup-stmt-table" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.date")}</th>
                        <th>{t("table.type")}</th>
                        <th>{t("table.documentNumber")}</th>
                        <th>{t("table.description")}</th>
                        <th className="text-end">{t("purchases.colBilled")}</th>
                        <th className="text-end">{t("purchases.colSettled")}</th>
                        <th className="text-end">{t("table.balance")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stmt.entries.map((entry, idx) => (
                        <tr key={`${entry.documentId}-${entry.entryType}-${idx}`}>
                          <td
                            data-label={t("table.date")}
                            className="erp-type-table-cell whitespace-nowrap"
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
                            className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                          >
                            {entry.documentNumber}
                          </td>
                          <td data-label={t("table.description")} className="erp-type-table-cell">
                            <p>{entry.description}</p>
                            <p className="erp-type-caption text-[var(--text-muted)]">
                              {entry.branchName}
                              {entry.dueDate
                                ? ` · ${t("common.dueDatePrefix", { date: formatDisplayDate(entry.dueDate, locale) })}`
                                : ""}
                              {entry.referenceNo
                                ? ` · ${t("common.refPrefix", { ref: entry.referenceNo })}`
                                : ""}
                            </p>
                          </td>
                          <td
                            data-label={t("purchases.colBilled")}
                            className="erp-type-table-cell text-end whitespace-nowrap"
                          >
                            {compareDecimal(entry.debit, "0") > 0
                              ? formatMoneyDisplay(entry.debit, currencyScale, currency)
                              : "—"}
                          </td>
                          <td
                            data-label={t("purchases.colSettled")}
                            className="erp-type-table-cell text-end whitespace-nowrap text-[var(--status-success-fg)]"
                          >
                            {compareDecimal(entry.credit, "0") > 0
                              ? formatMoneyDisplay(entry.credit, currencyScale, currency)
                              : "—"}
                          </td>
                          <td
                            data-label={t("table.balance")}
                            className="erp-type-table-cell text-end font-semibold whitespace-nowrap"
                          >
                            {formatMoneyDisplay(entry.runningBalance, currencyScale, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </>
            )}
          </div>
        ) : null}
      </div>
    </SlideOverDrawer>
  );
}
