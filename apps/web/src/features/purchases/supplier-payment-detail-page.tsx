"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  PageHeader,
  StatusBadge,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import {
  ApiHttpError,
  buildPurchasesListHref,
  isApiForbidden,
  isApiNotFound,
  PurchasesRecordStateFrame,
} from "./purchases-page-states";

interface SupplierPaymentDetailPageProps {
  readonly paymentId: string;
}

export function SupplierPaymentDetailPage({ paymentId }: SupplierPaymentDetailPageProps) {
  const searchParams = useSearchParams();
  const { session, hasPermission } = useAuth();
  const { t, locale } = useI18n();

  const canRead = hasPermission("purchases.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const paymentsListHref = buildPurchasesListHref({ tab: "payments" });
  const rawReturnTo = searchParams.get("returnTo");
  const backHref = resolveSafeReturnTo(rawReturnTo, paymentsListHref);
  const currentDetailHref = appendReturnTo(`/admin/purchases/payments/${paymentId}`, rawReturnTo);

  const paymentQuery = useQuery({
    queryKey: ["supplier-payment-detail", paymentId],
    enabled: canRead && Boolean(paymentId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/supplier-payments/{id}", {
        params: { path: { id: paymentId } },
      });
      if (error || !data) {
        throw new ApiHttpError(
          extractApiErrorMessage(error, t("purchases.errors.loadSupplierPayments")),
          response.status,
        );
      }
      return data;
    },
  });

  const baseBreadcrumbs = [
    { label: t("pages.purchases.title"), href: "/admin/purchases" },
    { label: t("purchases.supplierPaymentsTitle"), href: backHref },
  ];

  if (!canRead) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierPaymentDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierPaymentDetails") }]}
        kind="unauthorized"
        permission="purchases.read"
        testId="supplier-payment-detail-page"
      />
    );
  }

  if (paymentQuery.isLoading) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierPaymentDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierPaymentDetails") }]}
        kind="loading"
        testId="supplier-payment-detail-page"
      />
    );
  }

  if (paymentQuery.isError) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierPaymentDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierPaymentDetails") }]}
        kind={
          isApiNotFound(paymentQuery.error)
            ? "not-found"
            : isApiForbidden(paymentQuery.error)
              ? "unauthorized"
              : "error"
        }
        errorMessage={paymentQuery.error.message}
        onRetry={() => void paymentQuery.refetch()}
        testId="supplier-payment-detail-page"
      />
    );
  }

  const payment = paymentQuery.data;
  if (!payment) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierPaymentDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierPaymentDetails") }]}
        kind="not-found"
        testId="supplier-payment-detail-page"
      />
    );
  }

  const supplierHref = appendReturnTo(
    `/admin/purchases/suppliers/${payment.supplierId}`,
    currentDetailHref,
  );
  const statementHref = appendReturnTo(
    `/admin/purchases/suppliers/${payment.supplierId}/statement`,
    currentDetailHref,
  );

  return (
    <div className="space-y-3" data-testid="supplier-payment-detail-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: payment.paymentNumber }]}
        title={payment.paymentNumber}
        subtitle={formatDisplayDateTime(payment.paidAt, locale)}
        badge={<StatusBadge status={payment.paymentMethod} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild size="sm" variant="outline">
              <Link href={supplierHref}>{payment.supplierCode}</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={statementHref} className="gap-1.5">
                <FileText className="size-3.5" aria-hidden="true" />
                <span>{t("common.statement")}</span>
              </Link>
            </Button>
          </div>
        }
      />

      <Card variant="surface">
        <CardHeader>
          <CardTitle>{t("detailNav.overview")}</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailSummaryGrid className="lg:grid-cols-4">
            <DetailField label={t("table.paymentNumber")} value={payment.paymentNumber} mono />
            <DetailField
              label={t("table.amount")}
              value={
                <span className="erp-type-financial-amount text-[var(--text-primary)]">
                  {formatMoneyDisplay(payment.totalAmount, currencyScale, currency)}
                </span>
              }
            />
            <DetailField
              label={t("table.date")}
              value={formatDisplayDateTime(payment.paidAt, locale)}
            />
            <DetailField
              label={t("table.method")}
              value={<StatusBadge status={payment.paymentMethod} />}
            />
            <DetailField
              label={t("table.supplier")}
              value={
                <Link
                  href={supplierHref}
                  className="text-[var(--accent-interactive)] hover:underline"
                >
                  <span className="font-mono">{payment.supplierCode}</span> — {payment.supplierName}
                </Link>
              }
            />
            <DetailField
              label={t("table.branch")}
              value={`${payment.branchCode} — ${payment.branchName}`}
            />
            <DetailField
              label={t("purchases.colRefNumber")}
              value={payment.referenceNo ?? "—"}
              mono
            />
            <DetailField
              label={t("detailNav.createdAt")}
              value={formatDisplayDateTime(payment.createdAt, locale)}
            />
            {payment.notes ? (
              <DetailField label={t("table.notes")} value={payment.notes} fullWidth />
            ) : null}
          </DetailSummaryGrid>
        </CardContent>
      </Card>

      <Card variant="worklist">
        <CardHeader>
          <CardTitle id="supplier-payment-allocations-heading">
            {t("purchases.colAllocations")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {payment.allocations.length === 0 ? (
            <div className="p-4">
              <EmptyState title={t("emptyStates.noRecords")} />
            </div>
          ) : (
            <ResponsiveTableWrapper
              headingId="supplier-payment-allocations-heading"
              mode="scroll"
              flush
            >
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.invoiceNumber")}</th>
                    <th>{t("purchases.colVendorRef")}</th>
                    <th>{t("table.poNumber")}</th>
                    <th className="text-end">{t("table.amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payment.allocations.map((alloc) => (
                    <tr key={alloc.id}>
                      <td
                        data-label={t("table.invoiceNumber")}
                        className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                      >
                        {alloc.supplierInvoiceNumber ?? "—"}
                      </td>
                      <td
                        data-label={t("purchases.colVendorRef")}
                        className="erp-type-table-cell font-mono whitespace-nowrap"
                      >
                        {alloc.supplierReferenceNo ?? "—"}
                      </td>
                      <td
                        data-label={t("table.poNumber")}
                        className="erp-type-table-cell font-mono whitespace-nowrap"
                      >
                        <Link
                          href={appendReturnTo(
                            `/admin/purchases/${alloc.purchaseId}`,
                            currentDetailHref,
                          )}
                          className="text-[var(--accent-interactive)] hover:underline"
                        >
                          {alloc.purchaseNumber}
                        </Link>
                      </td>
                      <td
                        data-label={t("table.amount")}
                        className="erp-type-table-cell text-end font-semibold whitespace-nowrap"
                      >
                        {formatMoneyDisplay(alloc.amount, currencyScale, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
