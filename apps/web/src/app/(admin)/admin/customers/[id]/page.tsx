"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { CustomerDetailPage } from "@/features/customers/customer-detail-page";
import { useI18n } from "@/i18n/i18n-provider";

function CustomerDetailFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={3} label={t("detailNav.loadingRecord")} />;
}

export default function CustomerDetailRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<CustomerDetailFallback />}>
      <CustomerDetailPage customerId={params.id} />
    </Suspense>
  );
}
