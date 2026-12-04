"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { ReceiptDetailPage } from "@/features/payments/receipt-detail-page";
import { useI18n } from "@/i18n/i18n-provider";

function ReceiptDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function ReceiptDetailRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<ReceiptDetailFallback />}>
      <ReceiptDetailPage receiptId={params.id} />
    </Suspense>
  );
}
