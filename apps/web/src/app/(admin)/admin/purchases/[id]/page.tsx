import { Suspense } from "react";
import { PurchaseDetailPage } from "@/features/purchases/purchase-detail-page";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";

export default async function PurchaseDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <PurchaseDetailPage purchaseId={id} />
    </Suspense>
  );
}
