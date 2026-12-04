import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { ProductFormPage } from "@/features/catalog/product-form-page";

export default function NewProductPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={3} />}>
      <ProductFormPage mode="create" />
    </Suspense>
  );
}
