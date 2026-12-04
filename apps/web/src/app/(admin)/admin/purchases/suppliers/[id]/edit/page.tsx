import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierFormPage } from "@/features/purchases/supplier-form-page";

export default async function EditSupplierRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierFormPage mode="edit" supplierId={id} />
    </Suspense>
  );
}
