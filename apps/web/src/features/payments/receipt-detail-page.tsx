"use client";

import { useQuery } from "@tanstack/react-query";
import type { components } from "@retail-erp/api-client";
import { Banknote, CreditCard, Printer, Receipt } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";

const ReceiptPrintDialog = dynamic(
  () => import("@/components/receipt-print-dialog").then((mod) => mod.ReceiptPrintDialog),
  { ssr: false },
);

type ReceiptDetail = components["schemas"]["ReceiptDetailDto"];

export function ReceiptDetailPage({ receiptId }: { readonly receiptId: string }) {
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();

  const canReadReceipts = hasPermission("receipts.read");
  const listReturnTo = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/payments?tab=receipts",
  );
  const currentSelfUrl = buildReturnTo(`/admin/payments/receipts/${receiptId}`, searchParams);

  const [printOpen, setPrintOpen] = useState(false);

  const receiptQuery = useQuery({
    queryKey: ["receipt-detail", receiptId],
    enabled: canReadReceipts,
    retry: false,
    queryFn: async (): Promise<ReceiptDetail | null> => {
      const { data, error, response } = await apiClient.GET("/api/v1/receipts/{id}", {
        params: { path: { id: receiptId } },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadReceiptsError")));
      }
      return data;
    },
  });

  if (!canReadReceipts) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.receiptDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.receiptDetails") },
          ]}
        />
        <PermissionDeniedAlert
          permission="receipts.read"
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  if (receiptQuery.isLoading) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.receiptDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.receiptDetails") },
          ]}
        />
        <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (receiptQuery.isError) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.receiptDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.receiptDetails") },
          ]}
        />
        <Alert variant="destructive">
          <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{receiptQuery.error.message}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => receiptQuery.refetch()}>
            {t("actions.retry")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const receipt = receiptQuery.data;
  if (!receipt) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.notFoundTitle")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.notFoundTitle") },
          ]}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const paymentHref = appendReturnTo(`/admin/payments/${receipt.paymentId}`, currentSelfUrl);

  return (
    <div className="space-y-3" data-testid="receipt-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={receipt.receiptNumber}
        subtitle={`${receipt.customerCode} — ${receipt.customerName} · ${receipt.branchCode} — ${receipt.branchName}`}
        badge={
          <>
            <StatusBadge size="md" status={receipt.paymentStatus} />
            <StatusBadge size="md" status={receipt.paymentMethod} />
          </>
        }
        backHref={listReturnTo}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.payments"), href: listReturnTo },
          { label: receipt.receiptNumber },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link href={paymentHref}>
                <CreditCard className="size-3.5" aria-hidden="true" />
                <span>{t("detailNav.paymentDetails")}</span>
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="receipt-detail-print-button"
              onClick={() => setPrintOpen(true)}
              className="gap-1.5"
            >
              <Printer className="size-3.5" aria-hidden="true" />
              <span>{t("payments.printViewButton")}</span>
            </Button>
          </>
        }
      />

      <MetricStrip
        ariaLabel={t("payments.summaryAria")}
        items={[
          {
            id: "rcp-detail-total",
            label: t("receipt.totalPaidLabel"),
            value: formatMoneyDisplay(
              receipt.amount,
              receipt.currencyScale,
              receipt.defaultCurrency,
            ),
            detail: formatDisplayDateTime(receipt.issuedAt, locale),
            tone: receipt.paymentStatus === "POSTED" ? "success" : "neutral",
            icon: <Banknote className="size-4" />,
          },
          {
            id: "rcp-detail-alloc-count",
            label: t("receipt.allocatedInvoicesLabel"),
            value: receipt.allocatedInvoices.length,
            detail: receipt.paymentNumber,
            tone: "accent",
            icon: <Receipt className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("receipt.allocatedInvoicesLabel")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            {receipt.allocatedInvoices.length === 0 ? (
              <EmptyState title={t("receipt.unallocatedCreditNote")} />
            ) : (
              <ul className="erp-surface-subtle erp-type-body divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                {receipt.allocatedInvoices.map((alloc, idx) => (
                  <li
                    key={`${alloc.invoiceId}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={appendReturnTo(`/admin/invoices/${alloc.invoiceId}`, currentSelfUrl)}
                        className="erp-type-body-strong font-mono text-[var(--accent-interactive)] hover:underline"
                      >
                        {alloc.invoiceNumber ?? alloc.invoiceId}
                      </Link>
                      {alloc.reversedAt ? <StatusBadge status="REVERSED" /> : null}
                    </div>
                    <span className="erp-type-body-strong shrink-0 tabular-nums">
                      {formatMoneyDisplay(
                        alloc.allocatedAmount,
                        receipt.currencyScale,
                        receipt.defaultCurrency,
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("detailNav.metadata")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <DetailSummaryGrid>
              <DetailField
                label={t("payments.colReceiptNumber")}
                value={receipt.receiptNumber}
                mono
              />
              <DetailField
                label={t("table.paymentNumber")}
                value={
                  <Link
                    href={paymentHref}
                    className="font-mono text-[var(--accent-interactive)] hover:underline"
                  >
                    {receipt.paymentNumber}
                  </Link>
                }
                mono
              />
              <DetailField
                label={t("table.customer")}
                value={
                  <Link
                    href={appendReturnTo(`/admin/customers/${receipt.customerId}`, currentSelfUrl)}
                    className="text-[var(--accent-interactive)] hover:underline"
                  >
                    <span className="font-mono">{receipt.customerCode}</span> —{" "}
                    {receipt.customerName}
                  </Link>
                }
                fullWidth
              />
              {receipt.customerPhone ? (
                <DetailField label={t("table.phone")} value={receipt.customerPhone} mono />
              ) : null}
              <DetailField
                label={t("table.branch")}
                value={`${receipt.branchCode} — ${receipt.branchName}`}
                fullWidth={!receipt.customerPhone}
              />
              <DetailField
                label={t("table.method")}
                value={<StatusBadge status={receipt.paymentMethod} />}
              />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={receipt.paymentStatus} />}
              />
              <DetailField
                label={t("table.issuedAt")}
                value={formatDisplayDateTime(receipt.issuedAt, locale)}
              />
              <DetailField label={t("table.reference")} value={receipt.referenceNo ?? "—"} mono />
              {receipt.receivedByName ? (
                <DetailField
                  label={t("receipt.receivedByLabel")}
                  value={receipt.receivedByName}
                  fullWidth
                />
              ) : null}
              {receipt.notes ? (
                <DetailField label={t("table.notes")} value={receipt.notes} fullWidth />
              ) : null}
              <DetailField label={t("detailNav.recordId")} value={receipt.id} mono fullWidth />
            </DetailSummaryGrid>
          </CardContent>
        </Card>
      </div>

      {printOpen ? (
        <ReceiptPrintDialog
          receiptId={receipt.id}
          open={printOpen}
          onClose={() => setPrintOpen(false)}
        />
      ) : null}
    </div>
  );
}
