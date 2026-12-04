import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierPaymentDetailPage } from "@/features/purchases/supplier-payment-detail-page";

export default async function SupplierPaymentDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierPaymentDetailPage paymentId={id} />
    </Suspense>
  );
}
