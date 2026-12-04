import { Suspense } from "react";
import { PurchaseCreatePage } from "@/features/purchases/purchase-create-page";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";

export default function NewPurchaseRoutePage() {
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <PurchaseCreatePage />
    </Suspense>
  );
}
