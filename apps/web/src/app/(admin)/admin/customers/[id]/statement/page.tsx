"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { CustomerStatementPage } from "@/features/customers/customer-statement-page";
import { useI18n } from "@/i18n/i18n-provider";

function CustomerStatementFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={6} label={t("detailNav.loadingRecord")} />;
}

export default function CustomerStatementRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<CustomerStatementFallback />}>
      <CustomerStatementPage customerId={params.id} />
    </Suspense>
  );
}
