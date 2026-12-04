"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import {
  ApiHttpError,
  buildPurchasesListHref,
  isApiForbidden,
  isApiNotFound,
  PurchasesRecordStateFrame,
} from "./purchases-page-states";

interface SupplierStatementPageProps {
  readonly supplierId: string;
}

export function SupplierStatementPage({ supplierId }: SupplierStatementPageProps) {
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();

  const canRead = hasPermission("purchases.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const suppliersListHref = buildPurchasesListHref({ tab: "suppliers" });
  const supplierDetailHref = `/admin/purchases/suppliers/${supplierId}`;
  const backHref = resolveSafeReturnTo(searchParams.get("returnTo"), supplierDetailHref);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const statementQuery = useQuery({
    queryKey: ["supplier-statement", supplierId, fromDate, toDate],
    enabled: canRead && Boolean(supplierId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/suppliers/{id}/statement", {
        params: {
          path: { id: supplierId },
          query: {
            ...(fromDate ? { fromDate } : {}),
            ...(toDate ? { toDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw new ApiHttpError(
          extractApiErrorMessage(error, t("purchases.errors.loadStatement")),
          response.status,
        );
      }
      return data;
    },
  });

  const baseBreadcrumbs = [
    { label: t("pages.purchases.title"), href: "/admin/purchases" },
    { label: t("purchases.tabSuppliers"), href: suppliersListHref },
  ];

  if (!canRead) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierStatement")}
        backHref={backHref}
        backLabel={t("actions.back")}
        breadcrumbs={[
          ...baseBreadcrumbs,
          { label: t("detailNav.supplierDetails"), href: supplierDetailHref },
          { label: t("common.statement") },
        ]}
        kind="unauthorized"
        permission="purchases.read"
        testId="supplier-statement-page"
      />
    );
  }

  if (statementQuery.isError) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierStatement")}
        backHref={backHref}
        backLabel={t("actions.back")}
        breadcrumbs={[
          ...baseBreadcrumbs,
          { label: t("detailNav.supplierDetails"), href: supplierDetailHref },
          { label: t("common.statement") },
        ]}
        kind={
          isApiNotFound(statementQuery.error)
            ? "not-found"
            : isApiForbidden(statementQuery.error)
              ? "unauthorized"
              : "error"
        }
        errorMessage={statementQuery.error.message}
        onRetry={() => void statementQuery.refetch()}
        testId="supplier-statement-page"
      />
    );
  }

  const stmt = statementQuery.data;

  return (
    <div className="space-y-3 print:text-black" data-testid="supplier-statement-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("actions.back")}
        breadcrumbs={[
          ...baseBreadcrumbs,
          {
            label: stmt?.supplierCode ?? t("detailNav.supplierDetails"),
            href: supplierDetailHref,
          },
          { label: t("common.statement") },
        ]}
        title={
          stmt
            ? t("purchases.statementTitleWithCode", { code: stmt.supplierCode })
            : t("purchases.statementTitleFallback")
        }
        subtitle={
          stmt
            ? t("purchases.statementDesc", {
                name: stmt.supplierName,
                days: stmt.paymentTermsDays,
              })
            : undefined
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!stmt}
            onClick={() => window.print()}
            className="gap-1.5 print:hidden"
            data-testid="supplier-statement-print-button"
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>{t("actions.printStatement")}</span>
          </Button>
        }
      />

      {/* Date Range Filters */}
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
        <Card variant="surface">
          <CardContent className="p-4">
            <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />
          </CardContent>
        </Card>
      ) : stmt ? (
        <div className="space-y-3">
          <div className="erp-surface-subtle grid grid-cols-2 gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-5">
            <div className="min-w-0">
              <p className="erp-type-label text-[var(--text-muted)]">
                {t("purchases.openingApLabel")}
              </p>
              <p className="erp-type-body-strong tabular-nums">
                {formatMoneyDisplay(stmt.openingBalance, currencyScale, currency)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="erp-type-label text-[var(--text-muted)]">
                {t("purchases.billedDebitsLabel")}
              </p>
              <p className="erp-type-body-strong tabular-nums">
                {formatMoneyDisplay(stmt.totalDebits, currencyScale, currency)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="erp-type-label text-[var(--text-muted)]">{t("table.paidCredited")}</p>
              <p className="erp-type-body-strong tabular-nums">
                {formatMoneyDisplay(stmt.totalCredits, currencyScale, currency)}
              </p>
            </div>
            <div className="min-w-0">
              <p className="erp-type-label text-[var(--text-muted)]">{t("common.periodClosing")}</p>
              <p className="erp-type-body-strong tabular-nums">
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

          <Card variant="worklist">
            <CardContent className="p-0">
              {stmt.entries.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t("purchases.noMovementsEmptyTitle")} />
                </div>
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
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
