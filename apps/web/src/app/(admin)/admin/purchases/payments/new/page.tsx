import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierPaymentFormPage } from "@/features/purchases/supplier-payment-form-page";

export default function NewSupplierPaymentRoutePage() {
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierPaymentFormPage />
    </Suspense>
  );
}
