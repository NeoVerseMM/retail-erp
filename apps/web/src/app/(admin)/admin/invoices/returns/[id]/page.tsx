"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { SalesReturnDetailPage } from "@/features/invoices/sales-return-detail-page";
import { useI18n } from "@/i18n/i18n-provider";

function SalesReturnDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={5} label={t("detailNav.loadingRecord")} />;
}

export default function SalesReturnDetailRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<SalesReturnDetailFallback />}>
      <SalesReturnDetailPage returnId={params.id} />
    </Suspense>
  );
}
