"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { PaymentDetailPage } from "@/features/payments/payment-detail-page";
import { useI18n } from "@/i18n/i18n-provider";

function PaymentDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function PaymentDetailRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<PaymentDetailFallback />}>
      <PaymentDetailPage paymentId={params.id} />
    </Suspense>
  );
}
