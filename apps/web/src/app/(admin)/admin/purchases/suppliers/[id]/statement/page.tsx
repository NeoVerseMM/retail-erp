import { Suspense } from "react";
import { PurchasesRouteSuspenseFallback } from "@/features/purchases/purchases-route-fallback";
import { SupplierStatementPage } from "@/features/purchases/supplier-statement-page";

export default async function SupplierStatementRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<PurchasesRouteSuspenseFallback />}>
      <SupplierStatementPage supplierId={id} />
    </Suspense>
  );
}
