import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierDetailPage } from "@/features/purchases/supplier-detail-page";

export default async function SupplierDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierDetailPage supplierId={id} />
    </Suspense>
  );
}
