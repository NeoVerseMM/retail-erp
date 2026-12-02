"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { MetricStrip, QuantityDisplay, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper, formatMoneyDisplay } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TranslateFn } from "@/i18n/types";
import { formatDisplayDate } from "@/lib/date-format";
import { formatQuantityDisplay } from "@/lib/money";
import type { AppLocale } from "@/providers/preferences-helpers";

type ProfitLossReportDto = components["schemas"]["ProfitLossReportResponseDto"];
type PurchasesSummaryReportDto = components["schemas"]["PurchasesSummaryReportResponseDto"];
type CashFlowReportDto = components["schemas"]["CashFlowReportResponseDto"];
type StockMovementsReportDto = components["schemas"]["StockMovementsReportResponseDto"];

function signedMoneyClass(value: string): string {
  const cmp = compareDecimal(value, "0");
  if (cmp < 0) {
    return "text-[var(--status-danger-fg)]";
  }
  if (cmp > 0) {
    return "text-[var(--status-success-fg)]";
  }
  return "text-[var(--text-secondary)]";
}

function varianceTone(value: string): "success" | "warning" | "danger" {
  const cmp = compareDecimal(value, "0");
  if (cmp < 0) {
    return "danger";
  }
  if (cmp > 0) {
    return "warning";
  }
  return "success";
}

function resolveOutflowCategoryLabel(
  category: "EXPENSES" | "SUPPLIER_PAYMENTS" | "CASH_REFUNDS",
  t: TranslateFn,
): string {
  switch (category) {
    case "EXPENSES":
      return t("table.operatingExpenses");
    case "SUPPLIER_PAYMENTS":
      return t("purchases.supplierPaymentsTitle");
    case "CASH_REFUNDS":
      return t("reports.outflowCategoryCashRefunds");
  }
}

export function ProfitLossTab({
  data,
  isLoading,
  error,
  t,
  loadingLabel,
}: {
  readonly data: ProfitLossReportDto | undefined;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly t: TranslateFn;
  readonly loadingLabel: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("reports.pnlErrorTitle")}</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }

  if (isLoading && !data) {
    return (
      <Card variant="worklist" className="p-4">
        <TableSkeleton rows={5} columns={5} label={loadingLabel} />
      </Card>
    );
  }

  if (!data) {
    return null;
  }

  const { summary, currency, currencyScale } = data;
  const grossPositive = compareDecimal(summary.grossProfit, "0") >= 0;
  const netPositive = compareDecimal(summary.netOperatingProfit, "0") >= 0;

  const statementRows: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly amount: string;
    readonly emphasize?: boolean;
    readonly muted?: boolean;
    readonly toneClass?: string;
  }> = [
    { id: "gross", label: t("reports.pnlLineGrossSales"), amount: summary.grossSalesTotal },
    {
      id: "disc",
      label: t("reports.pnlLineDiscounts"),
      amount: summary.discountTotal,
      muted: true,
    },
    { id: "ret", label: t("reports.pnlLineReturns"), amount: summary.returnsTotal, muted: true },
    {
      id: "netsales",
      label: t("reports.pnlLineNetSales"),
      amount: summary.netSalesTotal,
      emphasize: true,
    },
    { id: "tax", label: t("reports.pnlLineNetTax"), amount: summary.netTaxTotal, muted: true },
    {
      id: "netrev",
      label: t("reports.netRevenueExTax"),
      amount: summary.netRevenueExTax,
      emphasize: true,
    },
    { id: "cogs", label: t("reports.pnlLineNetCogs"), amount: summary.netCogs, muted: true },
    {
      id: "gp",
      label: t("table.grossProfit"),
      amount: summary.grossProfit,
      emphasize: true,
      toneClass: signedMoneyClass(summary.grossProfit),
    },
    {
      id: "opex",
      label: t("reports.pnlLineOperatingExpenses"),
      amount: summary.operatingExpensesTotal,
      muted: true,
    },
    {
      id: "np",
      label: t("reports.netOperatingProfit"),
      amount: summary.netOperatingProfit,
      emphasize: true,
      toneClass: signedMoneyClass(summary.netOperatingProfit),
    },
  ];

  return (
    <>
      <MetricStrip
        ariaLabel={t("reports.pnlSummaryAria")}
        items={[
          {
            id: "pnl-net-rev",
            label: t("reports.netRevenueExTax"),
            value: formatMoneyDisplay(summary.netRevenueExTax, currencyScale, currency),
            detail: t("reports.discountsDetail", {
              amount: formatMoneyDisplay(summary.discountTotal, currencyScale, currency),
            }),
            tone: "accent",
          },
          {
            id: "pnl-gross-profit",
            label: t("table.grossProfit"),
            value: formatMoneyDisplay(summary.grossProfit, currencyScale, currency),
            detail: t("reports.marginDetail", { percent: summary.grossMarginPercent }),
            tone: grossPositive ? "success" : "danger",
          },
          {
            id: "pnl-opex",
            label: t("table.operatingExpenses"),
            value: formatMoneyDisplay(summary.operatingExpensesTotal, currencyScale, currency),
            detail: t("reports.expenseRatioDetail", {
              percent: summary.expenseRatioPercent,
            }),
            tone: "warning",
          },
          {
            id: "pnl-net-profit",
            label: t("reports.netOperatingProfit"),
            value: formatMoneyDisplay(summary.netOperatingProfit, currencyScale, currency),
            detail: t("reports.netMarginDetail", { percent: summary.netMarginPercent }),
            tone: netPositive ? "success" : "danger",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card variant="worklist" className="lg:col-span-5">
          <CardHeader className="py-2.5">
            <CardTitle id="pnl-statement-heading" className="text-sm sm:text-base">
              {t("reports.pnlStatementTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="pnl-statement-heading" flush>
              <table className="responsive-table dashboard-compact-table">
                <tbody>
                  {statementRows.map((row) => (
                    <tr
                      key={row.id}
                      className={row.emphasize ? "bg-[var(--bg-surface-muted)]/60" : undefined}
                    >
                      <td
                        className={
                          row.emphasize
                            ? "font-semibold text-[var(--text-primary)]"
                            : row.muted
                              ? "text-[var(--text-secondary)]"
                              : "text-[var(--text-primary)]"
                        }
                      >
                        {row.label}
                      </td>
                      <td
                        className={`text-end font-mono whitespace-nowrap tabular-nums ${
                          row.emphasize ? "font-semibold" : "font-medium"
                        } ${row.toneClass ?? ""}`}
                      >
                        {formatMoneyDisplay(row.amount, currencyScale, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>

        <Card variant="worklist" className="lg:col-span-7">
          <CardHeader className="py-2.5">
            <CardTitle id="pnl-expense-cat-heading" className="text-sm sm:text-base">
              {t("reports.pnlExpenseBreakdownTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="pnl-expense-cat-heading" flush stickyHeader>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.category")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("table.total")}</th>
                    <th className="text-end">{t("table.share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.expenseByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noPostedExpenses")}
                      </td>
                    </tr>
                  ) : (
                    data.expenseByCategory.map((cat) => (
                      <tr key={cat.categoryId}>
                        <td className="font-medium text-[var(--text-primary)]">
                          {cat.categoryName}
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">
                          {cat.expenseCount}
                        </td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(cat.totalAmount, currencyScale, currency)}
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          {cat.sharePercent}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="pnl-monthly-heading" className="text-sm sm:text-base">
            {t("reports.pnlMonthlyTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="pnl-monthly-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("reports.colMonth")}</th>
                  <th className="text-end">{t("reports.colNetRevenue")}</th>
                  <th className="text-end">{t("reports.colNetCogs")}</th>
                  <th className="text-end">{t("table.grossProfit")}</th>
                  <th className="text-end">{t("table.operatingExpenses")}</th>
                  <th className="text-end">{t("reports.colNetProfit")}</th>
                  <th className="text-end">{t("reports.colNetMargin")}</th>
                </tr>
              </thead>
              <tbody>
                {data.monthlySeries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noPnlMonthlyData")}
                    </td>
                  </tr>
                ) : (
                  data.monthlySeries.map((row) => (
                    <tr key={row.month}>
                      <td className="font-mono text-xs font-medium whitespace-nowrap">
                        {row.month}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(row.netRevenueExTax, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(row.netCogs, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(row.grossProfit, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(row.operatingExpenses, currencyScale, currency)}
                      </td>
                      <td
                        className={`text-end font-mono font-semibold whitespace-nowrap tabular-nums ${signedMoneyClass(row.netOperatingProfit)}`}
                      >
                        {formatMoneyDisplay(row.netOperatingProfit, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {row.netMarginPercent}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>
    </>
  );
}

export function PurchasesReportTab({
  data,
  isLoading,
  error,
  locale,
  quantityScale,
  localizeStatus,
  t,
  loadingLabel,
}: {
  readonly data: PurchasesSummaryReportDto | undefined;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly locale: AppLocale;
  readonly quantityScale: number;
  readonly localizeStatus: (status: string) => string;
  readonly t: TranslateFn;
  readonly loadingLabel: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("reports.purchasesErrorTitle")}</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }

  if (isLoading && !data) {
    return (
      <Card variant="worklist" className="p-4">
        <TableSkeleton rows={5} columns={6} label={loadingLabel} />
      </Card>
    );
  }

  if (!data) {
    return null;
  }

  const { summary, upcomingDues, currency, currencyScale } = data;
  const openApPositive = compareDecimal(summary.currentOutstandingAp, "0") > 0;

  return (
    <>
      <MetricStrip
        ariaLabel={t("reports.purchasesSummaryAria")}
        items={[
          {
            id: "pur-net-total",
            label: t("table.netPurchases"),
            value: formatMoneyDisplay(summary.netPurchasesTotal, currencyScale, currency),
            detail: t("reports.purchasesCountDetail", {
              pos: summary.purchaseCount,
              grns: summary.receivedGrnCount,
              returns: summary.purchaseReturnCount,
            }),
            tone: "accent",
          },
          {
            id: "pur-received-val",
            label: t("reports.receivedValueLabel"),
            value: formatMoneyDisplay(summary.receivedValueTotal, currencyScale, currency),
            detail: t("reports.grossReturnsDetail", {
              gross: formatMoneyDisplay(summary.grossPurchasesTotal, currencyScale, currency),
              returns: formatMoneyDisplay(summary.purchaseReturnsTotal, currencyScale, currency),
            }),
          },
          {
            id: "pur-payments",
            label: t("reports.supplierPaymentsLabel"),
            value: formatMoneyDisplay(summary.supplierPaymentsTotal, currencyScale, currency),
            tone: "success",
          },
          {
            id: "pur-open-ap",
            label: t("reports.openApBalanceLabel"),
            value: formatMoneyDisplay(summary.currentOutstandingAp, currencyScale, currency),
            detail: t("reports.upcomingDuesTotalNote", {
              total: formatMoneyDisplay(
                upcomingDues.summary.totalOutstanding,
                currencyScale,
                currency,
              ),
              overdue: formatMoneyDisplay(
                upcomingDues.summary.overdueTotal,
                currencyScale,
                currency,
              ),
            }),
            tone: openApPositive ? "warning" : "neutral",
          },
        ]}
      />

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="pur-upcoming-dues-heading" className="text-sm sm:text-base">
            {t("reports.upcomingDuesTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="pur-upcoming-dues-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("table.poNumber")}</th>
                  <th>{t("table.supplier")}</th>
                  <th>{t("table.branch")}</th>
                  <th>{t("table.dueDate")}</th>
                  <th>{t("reports.colUrgency")}</th>
                  <th className="text-end">{t("table.outstanding")}</th>
                </tr>
              </thead>
              <tbody>
                {upcomingDues.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noUpcomingDues", {
                        date: formatDisplayDate(data.toDate, locale),
                      })}
                    </td>
                  </tr>
                ) : (
                  upcomingDues.items.map((item) => (
                    <tr key={`${item.documentType}-${item.documentId}`}>
                      <td className="font-mono text-xs font-semibold whitespace-nowrap">
                        {item.documentNumber}
                      </td>
                      <td className="font-medium text-[var(--text-primary)]">
                        <span className="font-mono text-xs">{item.supplierCode}</span> —{" "}
                        {item.supplierName}
                      </td>
                      <td className="font-mono text-xs whitespace-nowrap">{item.branchCode}</td>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {item.dueDate ? formatDisplayDate(item.dueDate, locale) : "—"}
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusBadge status={item.urgency} label={localizeStatus(item.urgency)} />
                      </td>
                      <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(item.outstandingAmount, currencyScale, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="pur-by-supplier-heading" className="text-sm sm:text-base">
            {t("reports.bySupplierTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="pur-by-supplier-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("table.supplier")}</th>
                  <th className="text-end">{t("reports.colPos")}</th>
                  <th className="text-end">{t("reports.colGrns")}</th>
                  <th className="text-end">{t("reports.colGrossPurchases")}</th>
                  <th className="text-end">{t("reports.colReturns")}</th>
                  <th className="text-end">{t("table.netPurchases")}</th>
                  <th className="text-end">{t("reports.colPaidInPeriod")}</th>
                  <th className="text-end">{t("reports.colOpenAp")}</th>
                </tr>
              </thead>
              <tbody>
                {data.bySupplier.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noSupplierPurchases")}
                    </td>
                  </tr>
                ) : (
                  data.bySupplier.map((sup) => (
                    <tr key={sup.supplierId}>
                      <td className="font-medium text-[var(--text-primary)]">
                        <span className="font-mono text-xs">{sup.supplierCode}</span> —{" "}
                        {sup.supplierName}
                      </td>
                      <td className="text-end whitespace-nowrap tabular-nums">
                        {sup.purchaseCount}
                      </td>
                      <td className="text-end whitespace-nowrap tabular-nums">{sup.grnCount}</td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(sup.grossPurchasesTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(sup.returnsTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(sup.netPurchasesTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(sup.paidInPeriodTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(sup.currentOutstandingAp, currencyScale, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card variant="worklist">
          <CardHeader className="py-2.5">
            <CardTitle id="pur-top-products-heading" className="text-sm sm:text-base">
              {t("reports.topPurchasedProductsTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="pur-top-products-heading" flush stickyHeader>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.sku")}</th>
                    <th>{t("table.product")}</th>
                    <th className="text-end">{t("reports.colQtyReceived")}</th>
                    <th className="text-end">{t("reports.colTotalSpend")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noPurchasedProducts")}
                      </td>
                    </tr>
                  ) : (
                    data.topProducts.map((prod) => (
                      <tr key={prod.productId}>
                        <td className="font-mono text-xs font-semibold whitespace-nowrap">
                          {prod.sku}
                        </td>
                        <td className="font-medium text-[var(--text-primary)]">
                          {prod.productName}
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay
                            value={prod.quantityReceived}
                            scale={quantityScale}
                            unitCode={prod.baseUnitCode}
                          />
                        </td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(prod.totalSpend, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>

        <Card variant="worklist">
          <CardHeader className="py-2.5">
            <CardTitle id="pur-pay-methods-heading" className="text-sm sm:text-base">
              {t("reports.supplierPaymentsByMethodTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="pur-pay-methods-heading" flush>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.method")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("table.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.paymentsByMethod.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noSupplierPayments")}
                      </td>
                    </tr>
                  ) : (
                    data.paymentsByMethod.map((pm) => (
                      <tr key={pm.paymentMethod}>
                        <td className="font-medium text-[var(--text-primary)]">
                          {localizeStatus(pm.paymentMethod)}
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">{pm.count}</td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(pm.totalAmount, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export function CashFlowTab({
  data,
  isLoading,
  error,
  locale,
  localizeStatus,
  t,
  loadingLabel,
}: {
  readonly data: CashFlowReportDto | undefined;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly locale: AppLocale;
  readonly localizeStatus: (status: string) => string;
  readonly t: TranslateFn;
  readonly loadingLabel: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("reports.cashFlowErrorTitle")}</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }

  if (isLoading && !data) {
    return (
      <Card variant="worklist" className="p-4">
        <TableSkeleton rows={5} columns={6} label={loadingLabel} />
      </Card>
    );
  }

  if (!data) {
    return null;
  }

  const { summary, currency, currencyScale } = data;
  const netCashPositive = compareDecimal(summary.netCashFlow, "0") >= 0;

  return (
    <>
      <MetricStrip
        ariaLabel={t("reports.cashFlowSummaryAria")}
        items={[
          {
            id: "cf-inflows",
            label: t("reports.totalInflowsLabel"),
            value: formatMoneyDisplay(summary.totalInflows, currencyScale, currency),
            detail: t("reports.inflowsDetail", {
              collections: formatMoneyDisplay(
                summary.customerCollectionsTotal,
                currencyScale,
                currency,
              ),
              other: formatMoneyDisplay(summary.otherCashInTotal, currencyScale, currency),
            }),
            tone: "success",
          },
          {
            id: "cf-outflows",
            label: t("reports.totalOutflowsLabel"),
            value: formatMoneyDisplay(summary.totalOutflows, currencyScale, currency),
            detail: t("reports.outflowsDetail", {
              expenses: formatMoneyDisplay(summary.expensesOutflow, currencyScale, currency),
              suppliers: formatMoneyDisplay(
                summary.supplierPaymentsOutflow,
                currencyScale,
                currency,
              ),
              refunds: formatMoneyDisplay(summary.cashRefundsOutflow, currencyScale, currency),
            }),
            tone: "warning",
          },
          {
            id: "cf-net",
            label: t("reports.netCashFlowLabel"),
            value: formatMoneyDisplay(summary.netCashFlow, currencyScale, currency),
            detail: t("reports.cashDropsDetail", {
              amount: formatMoneyDisplay(summary.cashDropsTotal, currencyScale, currency),
            }),
            tone: netCashPositive ? "accent" : "danger",
          },
          {
            id: "cf-variance",
            label: t("reports.shiftVarianceLabel"),
            value: formatMoneyDisplay(summary.totalCashVariance, currencyScale, currency),
            detail: t("reports.sessionsCountDetail", {
              open: summary.openSessionCount,
              closed: summary.closedSessionCount,
            }),
            tone: varianceTone(summary.totalCashVariance),
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card variant="worklist">
          <CardHeader className="py-2.5">
            <CardTitle id="cf-inflows-heading" className="text-sm sm:text-base">
              {t("reports.inflowsByMethodTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="cf-inflows-heading" flush>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.method")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("table.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inflowsByMethod.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noCashInflows")}
                      </td>
                    </tr>
                  ) : (
                    data.inflowsByMethod.map((item) => (
                      <tr key={item.paymentMethod}>
                        <td className="font-medium text-[var(--text-primary)]">
                          {localizeStatus(item.paymentMethod)}
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">{item.count}</td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(item.totalAmount, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>

        <Card variant="worklist">
          <CardHeader className="py-2.5">
            <CardTitle id="cf-outflows-heading" className="text-sm sm:text-base">
              {t("reports.outflowsByCategoryTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="cf-outflows-heading" flush>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.category")}</th>
                    <th>{t("reports.colChannel")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("table.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.outflowsByCategory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noCashOutflows")}
                      </td>
                    </tr>
                  ) : (
                    data.outflowsByCategory.map((item) => (
                      <tr key={`${item.category}-${item.paymentMethod}`}>
                        <td className="font-medium text-[var(--text-primary)]">
                          {resolveOutflowCategoryLabel(item.category, t)}
                        </td>
                        <td className="text-xs text-[var(--text-secondary)]">
                          {localizeStatus(item.paymentMethod)}
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">{item.count}</td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(item.totalAmount, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>

        <Card variant="worklist">
          <CardHeader className="py-2.5">
            <CardTitle id="cf-drawer-heading" className="text-sm sm:text-base">
              {t("reports.drawerMovementsTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="cf-drawer-heading" flush>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.movementType")}</th>
                    <th>{t("reports.colDirection")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("table.total")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.drawerMovementsByType.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noDrawerMovements")}
                      </td>
                    </tr>
                  ) : (
                    data.drawerMovementsByType.map((dm) => (
                      <tr key={`${dm.movementType}-${dm.direction}`}>
                        <td className="font-medium text-[var(--text-primary)]">
                          {localizeStatus(dm.movementType)}
                        </td>
                        <td className="whitespace-nowrap">
                          <StatusBadge
                            status={dm.direction}
                            label={
                              dm.direction === "IN"
                                ? t("reports.directionIn")
                                : t("reports.directionOut")
                            }
                            tone={dm.direction === "IN" ? "success" : "warning"}
                          />
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">{dm.count}</td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          {formatMoneyDisplay(dm.totalAmount, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="cf-sessions-heading" className="text-sm sm:text-base">
            {t("reports.cashierSessionsTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="cf-sessions-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("table.businessDate")}</th>
                  <th>{t("table.code")}</th>
                  <th>{t("table.branch")}</th>
                  <th>{t("table.drawer")}</th>
                  <th>{t("table.cashier")}</th>
                  <th>{t("table.status")}</th>
                  <th className="text-end">{t("table.openingFloat")}</th>
                  <th className="text-end">{t("table.expected")}</th>
                  <th className="text-end">{t("table.actual")}</th>
                  <th className="text-end">{t("table.variance")}</th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noCashierSessions")}
                    </td>
                  </tr>
                ) : (
                  data.sessions.map((sess) => (
                    <tr key={sess.sessionId}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDisplayDate(sess.businessDate, locale)}
                      </td>
                      <td className="font-mono text-xs font-semibold whitespace-nowrap">
                        {sess.sessionNumber}
                      </td>
                      <td className="whitespace-nowrap">{sess.branchName}</td>
                      <td className="whitespace-nowrap">
                        <span className="font-mono text-xs">{sess.drawerCode}</span> —{" "}
                        {sess.drawerName}
                      </td>
                      <td className="font-medium text-[var(--text-primary)]">{sess.cashierName}</td>
                      <td className="whitespace-nowrap">
                        <StatusBadge status={sess.status} label={localizeStatus(sess.status)} />
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(sess.openingFloat, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {sess.expectedClosingCash != null
                          ? formatMoneyDisplay(sess.expectedClosingCash, currencyScale, currency)
                          : "—"}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {sess.actualClosingCash != null
                          ? formatMoneyDisplay(sess.actualClosingCash, currencyScale, currency)
                          : "—"}
                      </td>
                      <td
                        className={`text-end font-mono font-semibold whitespace-nowrap tabular-nums ${
                          sess.cashVariance != null ? signedMoneyClass(sess.cashVariance) : ""
                        }`}
                      >
                        {sess.cashVariance != null
                          ? formatMoneyDisplay(sess.cashVariance, currencyScale, currency)
                          : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="cf-closings-heading" className="text-sm sm:text-base">
            {t("reports.dailyClosingsTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="cf-closings-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("table.businessDate")}</th>
                  <th>{t("table.closingNumber")}</th>
                  <th>{t("table.branch")}</th>
                  <th>{t("table.status")}</th>
                  <th className="text-end">{t("reports.colSessions")}</th>
                  <th className="text-end">{t("reports.colTotalSales")}</th>
                  <th className="text-end">{t("table.expenses")}</th>
                  <th className="text-end">{t("purchases.supplierPaymentsTitle")}</th>
                  <th className="text-end">{t("table.expected")}</th>
                  <th className="text-end">{t("table.actual")}</th>
                  <th className="text-end">{t("table.variance")}</th>
                </tr>
              </thead>
              <tbody>
                {data.dailyClosings.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noDailyClosings")}
                    </td>
                  </tr>
                ) : (
                  data.dailyClosings.map((dc) => (
                    <tr key={dc.id}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {formatDisplayDate(dc.businessDate, locale)}
                      </td>
                      <td className="font-mono text-xs font-semibold whitespace-nowrap">
                        {dc.closingNumber}
                      </td>
                      <td className="whitespace-nowrap">{dc.branchName}</td>
                      <td className="whitespace-nowrap">
                        <StatusBadge status={dc.status} label={localizeStatus(dc.status)} />
                      </td>
                      <td className="text-end whitespace-nowrap tabular-nums">{dc.sessionCount}</td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(dc.totalSales, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(dc.expensesTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(dc.supplierPaymentsTotal, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(dc.expectedClosingCash, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        {formatMoneyDisplay(dc.actualClosingCash, currencyScale, currency)}
                      </td>
                      <td
                        className={`text-end font-mono font-semibold whitespace-nowrap tabular-nums ${signedMoneyClass(dc.cashVariance)}`}
                      >
                        {formatMoneyDisplay(dc.cashVariance, currencyScale, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>
    </>
  );
}

export function StockMovementsTab({
  data,
  isLoading,
  error,
  locale,
  quantityScale,
  localizeStatus,
  t,
  loadingLabel,
}: {
  readonly data: StockMovementsReportDto | undefined;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly locale: AppLocale;
  readonly quantityScale: number;
  readonly localizeStatus: (status: string) => string;
  readonly t: TranslateFn;
  readonly loadingLabel: string;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("reports.movementsErrorTitle")}</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }

  if (isLoading && !data) {
    return (
      <Card variant="worklist" className="p-4">
        <TableSkeleton rows={5} columns={6} label={loadingLabel} />
      </Card>
    );
  }

  if (!data) {
    return null;
  }

  const { summary, currency, currencyScale } = data;

  return (
    <>
      <MetricStrip
        ariaLabel={t("reports.movementsSummaryAria")}
        items={[
          {
            id: "sm-total-movements",
            label: t("reports.totalMovementsLabel"),
            value: String(summary.totalMovements),
            detail: t("reports.netUnitsDetail", {
              delta: formatQuantityDisplay(summary.netUnitsDelta, quantityScale),
            }),
          },
          {
            id: "sm-units-in",
            label: t("reports.unitsInLabel"),
            value: formatQuantityDisplay(summary.totalUnitsIn, quantityScale),
            detail: t("reports.costValueDetail", {
              amount: formatMoneyDisplay(summary.totalInCostValue, currencyScale, currency),
            }),
            tone: "success",
          },
          {
            id: "sm-units-out",
            label: t("reports.unitsOutLabel"),
            value: formatQuantityDisplay(summary.totalUnitsOut, quantityScale),
            detail: t("reports.costValueDetail", {
              amount: formatMoneyDisplay(summary.totalOutCostValue, currencyScale, currency),
            }),
            tone: "accent",
          },
          {
            id: "sm-dead-stock",
            label: t("reports.deadStockWacLabel"),
            value: formatMoneyDisplay(summary.deadStockWacValue, currencyScale, currency),
            detail: t("reports.deadStockCountDetail", { count: summary.deadStockSkuCount }),
            tone: summary.deadStockSkuCount > 0 ? "warning" : "neutral",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-12">
        <Card variant="worklist" className="lg:col-span-6">
          <CardHeader className="py-2.5">
            <CardTitle id="sm-by-type-heading" className="text-sm sm:text-base">
              {t("reports.movementsByTypeTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="sm-by-type-heading" flush stickyHeader>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.movementType")}</th>
                    <th className="text-end">{t("reports.colCount")}</th>
                    <th className="text-end">{t("reports.colUnitsIn")}</th>
                    <th className="text-end">{t("reports.colUnitsOut")}</th>
                    <th className="text-end">{t("reports.colNetDelta")}</th>
                    <th className="text-end">{t("reports.colInCost")}</th>
                    <th className="text-end">{t("reports.colOutCost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byMovementType.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noMovementsInPeriod")}
                      </td>
                    </tr>
                  ) : (
                    data.byMovementType.map((row) => (
                      <tr key={row.movementType}>
                        <td className="whitespace-nowrap">
                          <StatusBadge
                            status={row.movementType}
                            label={localizeStatus(row.movementType)}
                          />
                        </td>
                        <td className="text-end whitespace-nowrap tabular-nums">
                          {row.movementCount}
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay value={row.quantityIn} scale={quantityScale} />
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay value={row.quantityOut} scale={quantityScale} />
                        </td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          <QuantityDisplay
                            value={row.netQuantityDelta}
                            scale={quantityScale}
                            showPositiveSign
                          />
                        </td>
                        <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                          {formatMoneyDisplay(row.inCostValue, currencyScale, currency)}
                        </td>
                        <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                          {formatMoneyDisplay(row.outCostValue, currencyScale, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>

        <Card variant="worklist" className="lg:col-span-6">
          <CardHeader className="py-2.5">
            <CardTitle id="sm-top-moved-heading" className="text-sm sm:text-base">
              {t("reports.topMovedProductsTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ResponsiveTableWrapper headingId="sm-top-moved-heading" flush stickyHeader>
              <table className="responsive-table dashboard-compact-table">
                <thead>
                  <tr>
                    <th>{t("table.sku")}</th>
                    <th>{t("table.product")}</th>
                    <th className="text-end">{t("reports.colUnitsIn")}</th>
                    <th className="text-end">{t("reports.colUnitsOut")}</th>
                    <th className="text-end">{t("reports.colNetDelta")}</th>
                    <th className="text-end">{t("table.onHand")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topMovedProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-[var(--text-muted)]">
                        {t("reports.noMovedProducts")}
                      </td>
                    </tr>
                  ) : (
                    data.topMovedProducts.map((prod) => (
                      <tr key={prod.productId}>
                        <td className="font-mono text-xs font-semibold whitespace-nowrap">
                          {prod.sku}
                        </td>
                        <td className="font-medium text-[var(--text-primary)]">
                          {prod.productName}
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay value={prod.quantityIn} scale={quantityScale} />
                        </td>
                        <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                          <QuantityDisplay value={prod.quantityOut} scale={quantityScale} />
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay
                            value={prod.netQuantityDelta}
                            scale={quantityScale}
                            showPositiveSign
                          />
                        </td>
                        <td className="text-end font-mono whitespace-nowrap tabular-nums">
                          <QuantityDisplay
                            value={prod.currentOnHand}
                            scale={quantityScale}
                            unitCode={prod.baseUnitCode}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      </div>

      <Card variant="worklist">
        <CardHeader className="py-2.5">
          <CardTitle id="sm-dead-stock-heading" className="text-sm sm:text-base">
            {t("reports.deadStockTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ResponsiveTableWrapper headingId="sm-dead-stock-heading" flush stickyHeader>
            <table className="responsive-table dashboard-compact-table">
              <thead>
                <tr>
                  <th>{t("table.sku")}</th>
                  <th>{t("table.product")}</th>
                  <th className="text-end">{t("table.onHand")}</th>
                  <th className="text-end">{t("reports.colWac")}</th>
                  <th className="text-end">{t("reports.colWacValue")}</th>
                  <th className="text-end">{t("reports.colLastSold")}</th>
                </tr>
              </thead>
              <tbody>
                {data.deadStockItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-[var(--text-muted)]">
                      {t("reports.noDeadStock")}
                    </td>
                  </tr>
                ) : (
                  data.deadStockItems.map((item) => (
                    <tr key={item.productId}>
                      <td className="font-mono text-xs font-semibold whitespace-nowrap">
                        {item.sku}
                      </td>
                      <td>
                        <div className="font-medium text-[var(--text-primary)]">
                          {item.productName}
                        </div>
                        {item.categoryName ? (
                          <p className="text-xs text-[var(--text-muted)]">{item.categoryName}</p>
                        ) : null}
                      </td>
                      <td className="text-end font-mono whitespace-nowrap tabular-nums">
                        <QuantityDisplay
                          value={item.quantityOnHand}
                          scale={quantityScale}
                          unitCode={item.baseUnitCode}
                        />
                      </td>
                      <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(item.averageCost, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono font-semibold whitespace-nowrap text-[var(--status-warning-fg)] tabular-nums">
                        {formatMoneyDisplay(item.wacValue, currencyScale, currency)}
                      </td>
                      <td className="text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)]">
                        {item.lastSoldAt
                          ? formatDisplayDate(item.lastSoldAt, locale)
                          : t("reports.neverSold")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </ResponsiveTableWrapper>
        </CardContent>
      </Card>
    </>
  );
}
