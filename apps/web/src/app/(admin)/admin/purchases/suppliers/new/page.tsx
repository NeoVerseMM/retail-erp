import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierFormPage } from "@/features/purchases/supplier-form-page";

export default function NewSupplierPage() {
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierFormPage mode="create" />
    </Suspense>
  );
}
