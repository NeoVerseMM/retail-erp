"use client";

import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { InvoiceCreatePage } from "@/features/invoices/invoice-create-page";
import { useI18n } from "@/i18n/i18n-provider";

function NewInvoiceFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={5} columns={3} label={t("actions.loading")} />;
}

export default function NewInvoiceRoute() {
  return (
    <Suspense fallback={<NewInvoiceFallback />}>
      <InvoiceCreatePage />
    </Suspense>
  );
}
