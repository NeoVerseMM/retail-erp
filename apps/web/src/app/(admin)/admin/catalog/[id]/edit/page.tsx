import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { ProductFormPage } from "@/features/catalog/product-form-page";

export default async function EditProductRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={3} />}>
      <ProductFormPage mode="edit" productId={id} />
    </Suspense>
  );
}
