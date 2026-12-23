"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, sumMoney } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, CheckCircle2, FileText, PackageCheck, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, toApiClientError } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";

type SalesReturnDetail = components["schemas"]["SalesReturnDto"];

export function SalesReturnDetailPage({ returnId }: { readonly returnId: string }) {
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { locale, t } = useI18n();

  const canRead = hasPermission("invoices.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const detailQuery = useQuery({
    queryKey: ["sales-return-detail", returnId],
    enabled: canRead && Boolean(returnId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/sales-returns/{id}", {
        params: { path: { id: returnId } },
      });
      if (error || !data) {
        throw toApiClientError(error, t("salesReturnDetail.loadError"), response.status);
      }
      return data;
    },
  });

  if (!canRead) {
    return <PermissionDeniedAlert permission="invoices.read" />;
  }

  const detail: SalesReturnDetail | null = detailQuery.data ?? null;
  const fallbackParentHref = detail ? `/admin/invoices/${detail.invoiceId}` : "/admin/invoices";
  const backHref = resolveSafeReturnTo(searchParams.get("returnTo"), fallbackParentHref);
  const currentSelfUrl = buildReturnTo(
    `/admin/invoices/returns/${returnId}`,
    new URLSearchParams(searchParams.toString()),
  );

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          backHref={backHref}
          backLabel={t("detailNav.backToList")}
          title={t("salesReturnDetail.fallbackTitle")}
        />
        <TableSkeleton rows={6} columns={5} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (detailQuery.isError) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          backHref={backHref}
          backLabel={t("detailNav.backToList")}
          title={t("salesReturnDetail.fallbackTitle")}
        />
        <QueryErrorState
          error={detailQuery.error}
          title={t("salesReturnDetail.loadError")}
          fallbackMessage={t("salesReturnDetail.loadError")}
          isRetrying={detailQuery.isFetching}
          onRetry={() => detailQuery.refetch()}
          testId="sales-return-detail-error"
        />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          backHref={backHref}
          backLabel={t("detailNav.backToList")}
          title={t("salesReturnDetail.fallbackTitle")}
        />
        <EmptyState
          icon={<RotateCcw className="size-5" aria-hidden="true" />}
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
        />
      </div>
    );
  }

  const parentInvoiceLabel = detail.invoiceNumber ?? detail.invoiceId.slice(0, 8);
  const parentInvoiceHref = appendReturnTo(
    `/admin/invoices/${detail.invoiceId}`,
    "/admin/invoices",
  );

  const distinctBaseUnits = Array.from(
    new Set(
      detail.items
        .map((item) => item.baseUnitCode ?? item.unitCode)
        .filter((code): code is string => Boolean(code)),
    ),
  );
  const totalBaseRestocked =
    detail.items.length > 0
      ? sumMoney(
          detail.items.map((item) => item.baseQuantity),
          4,
        )
      : "0";
  const restockedKpiValue =
    distinctBaseUnits.length === 1
      ? `+${formatQuantityDisplay(totalBaseRestocked, quantityScale)} ${distinctBaseUnits[0]}`
      : `+${formatQuantityDisplay(totalBaseRestocked, quantityScale)}`;

  const hasLoyaltyDeduction = compareDecimal(detail.loyaltyRefundDeduction, "0") > 0;
  const hasArCredit = compareDecimal(detail.arCreditApplied, "0") > 0;

  return (
    <div className="space-y-3" data-testid="sales-return-detail-page">
      <PageHeader
        compact
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.invoices"), href: "/admin/invoices" },
          { label: parentInvoiceLabel, href: parentInvoiceHref },
          { label: detail.returnNumber },
        ]}
        eyebrow={t("domains.sales")}
        title={detail.returnNumber}
        subtitle={t("invoices.inspectorDesc", {
          customerCode: detail.customerCode,
          customerName: detail.customerName,
          branchCode: detail.branchCode,
        })}
        badge={
          <>
            <StatusBadge size="md" status={detail.settlementType} />
            {detail.refundPaymentMethod ? (
              <StatusBadge size="md" status={detail.refundPaymentMethod} />
            ) : null}
          </>
        }
      />

      <MetricStrip
        ariaLabel={detail.returnNumber}
        items={[
          {
            id: "total-return-amount",
            label: t("salesReturnDetail.totalReturnAmountKpi"),
            value: formatMoneyDisplay(detail.totalRefundAmount, currencyScale, currency),
            detail: hasArCredit
              ? `${t("salesReturnDetail.arCreditedKpi")}: ${formatMoneyDisplay(detail.arCreditApplied, currencyScale, currency)}`
              : t("salesReturnDetail.arCreditedHint"),
            icon: <FileText className="size-4" />,
          },
          {
            id: "net-settlement",
            label:
              detail.settlementType === "CASH_REFUND"
                ? t("salesReturnDetail.netCashRefundKpi")
                : t("salesReturnDetail.netStoreCreditKpi"),
            value: formatMoneyDisplay(detail.netSettlementAmount, currencyScale, currency),
            tone: "success",
            detail: hasLoyaltyDeduction
              ? t("salesReturnDetail.loyaltyDeductionHint", {
                  amount: formatMoneyDisplay(
                    detail.loyaltyRefundDeduction,
                    currencyScale,
                    currency,
                  ),
                })
              : undefined,
            icon: <CheckCircle2 className="size-4" />,
          },
          {
            id: "inventory-restocked",
            label: t("salesReturnDetail.restockedStockKpi"),
            value: restockedKpiValue,
            tone: "success",
            detail: t("salesReturnDetail.restockedItemsHint", { count: detail.items.length }),
            icon: <PackageCheck className="size-4" />,
          },
        ]}
      />

      <div className="grid gap-3 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <Card variant="worklist">
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle id="sales-return-items-heading">
                {t("salesReturnDetail.itemsHeading", { count: detail.items.length })}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <ResponsiveTableWrapper
                headingId="sales-return-items-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table" data-testid="sales-return-items-table">
                  <thead>
                    <tr>
                      <th>{t("table.product")}</th>
                      <th className="text-end">{t("salesReturnDetail.colOriginalSold")}</th>
                      <th className="text-end">{t("salesReturnDetail.colReturnedQty")}</th>
                      <th className="text-end">{t("salesReturnDetail.colRestockedStock")}</th>
                      <th className="text-end">{t("salesReturnDetail.colBranchStockNow")}</th>
                      <th className="text-end">{t("table.price")}</th>
                      <th className="text-end">{t("table.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => {
                      const baseUnit = item.baseUnitCode ?? item.unitCode;
                      const hasConversion =
                        Boolean(item.conversionFactor) &&
                        compareDecimal(item.conversionFactor, "1") !== 0;
                      const productLink = item.productId
                        ? appendReturnTo(`/admin/catalog/${item.productId}`, currentSelfUrl)
                        : null;

                      return (
                        <tr key={item.id} data-testid={`sales-return-item-row-${item.id}`}>
                          <td data-label={t("table.product")} data-stack-primary>
                            <div className="min-w-0 space-y-0.5">
                              {productLink ? (
                                <Link
                                  href={productLink}
                                  className="erp-type-body-strong text-[var(--accent-interactive)] hover:underline"
                                >
                                  {item.descriptionSnapshot}
                                </Link>
                              ) : (
                                <p className="erp-type-body-strong text-[var(--text-primary)]">
                                  {item.descriptionSnapshot}
                                </p>
                              )}
                              {item.sku ? (
                                <p className="erp-type-caption font-mono text-[var(--text-muted)]">
                                  {item.sku}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("salesReturnDetail.colOriginalSold")}
                            className="text-end whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                          >
                            <QuantityDisplay
                              value={item.soldQuantity}
                              scale={quantityScale}
                              unitCode={item.unitCode}
                            />
                          </td>
                          <td
                            data-label={t("salesReturnDetail.colReturnedQty")}
                            className="text-end font-semibold whitespace-nowrap text-[var(--text-primary)] tabular-nums"
                          >
                            <QuantityDisplay
                              value={item.quantity}
                              scale={quantityScale}
                              unitCode={item.unitCode}
                            />
                          </td>
                          <td
                            data-label={t("salesReturnDetail.colRestockedStock")}
                            className="text-end whitespace-nowrap tabular-nums"
                          >
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--status-success-fg)]">
                                <ArrowDownLeft className="size-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  +{formatQuantityDisplay(item.baseQuantity, quantityScale)}{" "}
                                  {baseUnit}
                                </span>
                              </span>
                              {hasConversion ? (
                                <span className="erp-type-caption text-[var(--text-muted)]">
                                  {t("salesReturnDetail.conversionFactorHint", {
                                    unit: item.unitCode,
                                    factor: formatConversionFactorDisplay(item.conversionFactor),
                                    baseUnit,
                                  })}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label={t("salesReturnDetail.colBranchStockNow")}
                            className="text-end font-medium whitespace-nowrap text-[var(--text-primary)] tabular-nums"
                          >
                            {item.currentBranchStockOnHand !== null &&
                            item.currentBranchStockOnHand !== undefined ? (
                              <QuantityDisplay
                                value={item.currentBranchStockOnHand}
                                scale={quantityScale}
                                unitCode={baseUnit}
                              />
                            ) : (
                              "—"
                            )}
                          </td>
                          <td
                            data-label={t("table.price")}
                            className="text-end whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                          >
                            {formatMoneyDisplay(item.unitPrice, currencyScale, currency)}
                          </td>
                          <td
                            data-label={t("table.total")}
                            className="text-end font-semibold whitespace-nowrap text-[var(--text-primary)] tabular-nums"
                          >
                            {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              <div className="erp-type-caption flex flex-wrap justify-end gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] px-3.5 py-2.5 tabular-nums">
                {hasArCredit ? (
                  <span>
                    {t("salesReturnDetail.arCreditedKpi")}:{" "}
                    {formatMoneyDisplay(detail.arCreditApplied, currencyScale, currency)}
                  </span>
                ) : null}
                {hasLoyaltyDeduction ? (
                  <span>
                    {t("salesReturnDetail.loyaltyDeductionHint", {
                      amount: formatMoneyDisplay(
                        detail.loyaltyRefundDeduction,
                        currencyScale,
                        currency,
                      ),
                    })}
                  </span>
                ) : null}
                <strong className="erp-type-body-strong text-[var(--text-primary)]">
                  {t("salesReturnDetail.totalReturnAmountKpi")}:{" "}
                  {formatMoneyDisplay(detail.totalRefundAmount, currencyScale, currency)}
                </strong>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3 lg:col-span-4">
          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle>{t("detailNav.metadata")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              <div data-testid="sales-return-inspector-metadata">
                <DetailSummaryGrid className="sm:grid-cols-1">
                  <DetailField
                    label={t("salesReturnDetail.parentInvoiceLabel")}
                    value={
                      <Link
                        href={parentInvoiceHref}
                        className="font-mono text-[var(--accent-interactive)] hover:underline"
                      >
                        {parentInvoiceLabel}
                      </Link>
                    }
                  />
                  <DetailField
                    label={t("table.customer")}
                    value={
                      <Link
                        href={appendReturnTo(
                          `/admin/customers/${detail.customerId}`,
                          currentSelfUrl,
                        )}
                        className="text-[var(--accent-interactive)] hover:underline"
                      >
                        <span className="font-mono">{detail.customerCode}</span> —{" "}
                        {detail.customerName}
                      </Link>
                    }
                  />
                  <DetailField
                    label={t("table.branch")}
                    value={
                      <>
                        <span className="font-mono text-[var(--text-secondary)]">
                          {detail.branchCode}
                        </span>{" "}
                        — {detail.branchName}
                      </>
                    }
                  />
                  <DetailField
                    label={t("invoices.settlementTypeLabel")}
                    value={
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={detail.settlementType} />
                        {detail.refundPaymentMethod ? (
                          <StatusBadge status={detail.refundPaymentMethod} />
                        ) : null}
                      </div>
                    }
                  />
                  <DetailField label={t("table.reason")} value={detail.reason} />
                  <DetailField
                    label={t("salesReturnDetail.processedByLabel")}
                    value={detail.createdByName ?? "—"}
                  />
                  <DetailField
                    label={t("salesReturnDetail.returnedAtLabel")}
                    value={formatDisplayDateTime(detail.createdAt, locale)}
                  />
                  {detail.cashierSessionNumber ? (
                    <DetailField
                      label={t("salesReturnDetail.cashierShiftLabel")}
                      value={
                        <Link
                          href="/admin/cash?tab=sessions"
                          className="font-mono text-[var(--accent-interactive)] hover:underline"
                        >
                          {detail.cashierSessionNumber}
                        </Link>
                      }
                    />
                  ) : null}
                  <DetailField
                    label={t("detailNav.recordId")}
                    value={
                      <span className="erp-type-caption font-mono break-all">{detail.id}</span>
                    }
                  />
                </DetailSummaryGrid>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
