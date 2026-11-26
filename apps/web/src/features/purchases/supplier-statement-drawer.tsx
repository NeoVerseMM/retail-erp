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
  const { t, localizeStatus } = useI18n();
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
        throw new Error(extractApiErrorMessage(error, "Failed to load supplier statement."));
      }
      return data;
    },
  });

  const stmt = statementQuery.data;

  return (
    <SlideOverDrawer
      open={Boolean(supplierId)}
      onClose={onClose}
      title={stmt ? `AP Statement — ${stmt.supplierCode}` : "Supplier AP Statement"}
      description={stmt ? `${stmt.supplierName} · Net ${stmt.paymentTermsDays}d` : supplierLabel}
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
            <span>Print Statement</span>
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
            <Label htmlFor="sup-stmt-from">From date</Label>
            <Input
              id="sup-stmt-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sup-stmt-to">To date</Label>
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
              Clear dates
            </Button>
          </div>
        </div>

        {statementQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} label={t.actions.loading} />
        ) : statementQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Unable to load statement</AlertTitle>
            <AlertDescription>{statementQuery.error.message}</AlertDescription>
          </Alert>
        ) : stmt ? (
          <div className="space-y-4 print:text-black">
            <div className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Opening AP</p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Billed (Debits)</p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Paid / Credited</p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Period Closing</p>
                <p className="font-mono text-xs font-semibold tabular-nums">
                  {formatMoneyDisplay(stmt.closingBalance, currencyScale, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">Live Open AP</p>
                <p className="font-mono text-sm font-bold text-[var(--accent-interactive)] tabular-nums">
                  {formatMoneyDisplay(stmt.currentApBalance, currencyScale, currency)}
                </p>
              </div>
            </div>

            {stmt.entries.length === 0 ? (
              <EmptyState title="No AP ledger movements in the selected period." />
            ) : (
              <ResponsiveTableWrapper headingId="sup-stmt-table" mode="scroll" flush>
                <table className="responsive-table" aria-labelledby="sup-stmt-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Document #</th>
                      <th>Description</th>
                      <th className="text-end">Billed</th>
                      <th className="text-end">Settled</th>
                      <th className="text-end">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stmt.entries.map((entry, idx) => (
                      <tr key={`${entry.documentId}-${entry.entryType}-${idx}`}>
                        <td data-label="Date" className="font-mono text-xs whitespace-nowrap">
                          {entry.date.slice(0, 10)}
                        </td>
                        <td data-label="Type">
                          <StatusBadge
                            status={entry.entryType}
                            label={localizeStatus(entry.entryType)}
                          />
                        </td>
                        <td
                          data-label="Document #"
                          className="font-mono text-xs font-semibold whitespace-nowrap"
                        >
                          {entry.documentNumber}
                        </td>
                        <td data-label="Description" className="text-xs">
                          <p>{entry.description}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {entry.branchName}
                            {entry.dueDate ? ` · Due ${entry.dueDate.slice(0, 10)}` : ""}
                            {entry.referenceNo ? ` · Ref ${entry.referenceNo}` : ""}
                          </p>
                        </td>
                        <td
                          data-label="Billed"
                          className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                        >
                          {compareDecimal(entry.debit, "0") > 0
                            ? formatMoneyDisplay(entry.debit, currencyScale, currency)
                            : "—"}
                        </td>
                        <td
                          data-label="Settled"
                          className="text-end font-mono text-xs whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                        >
                          {compareDecimal(entry.credit, "0") > 0
                            ? formatMoneyDisplay(entry.credit, currencyScale, currency)
                            : "—"}
                        </td>
                        <td
                          data-label="Balance"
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
