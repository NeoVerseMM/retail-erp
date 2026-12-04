"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { InvoiceDetailPage } from "@/features/invoices/invoice-detail-page";
import { useI18n } from "@/i18n/i18n-provider";

function InvoiceDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />;
}

export default function InvoiceDetailRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<InvoiceDetailFallback />}>
      <InvoiceDetailPage invoiceId={params.id} />
    </Suspense>
  );
}
