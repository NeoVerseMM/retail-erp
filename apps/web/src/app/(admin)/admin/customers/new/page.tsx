"use client";

import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { CustomerFormPage } from "@/features/customers/customer-form-page";
import { useI18n } from "@/i18n/i18n-provider";

function NewCustomerFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={2} label={t("actions.loading")} />;
}

export default function NewCustomerRoute() {
  return (
    <Suspense fallback={<NewCustomerFallback />}>
      <CustomerFormPage mode="create" />
    </Suspense>
  );
}
