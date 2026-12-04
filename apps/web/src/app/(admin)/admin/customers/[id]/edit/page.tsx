"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { CustomerFormPage } from "@/features/customers/customer-form-page";
import { useI18n } from "@/i18n/i18n-provider";

function EditCustomerFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={2} label={t("detailNav.loadingRecord")} />;
}

export default function EditCustomerRoute() {
  const params = useParams<{ readonly id: string }>();
  return (
    <Suspense fallback={<EditCustomerFallback />}>
      <CustomerFormPage mode="edit" customerId={params.id} />
    </Suspense>
  );
}
