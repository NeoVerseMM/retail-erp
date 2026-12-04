import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { ProductDetailPage } from "@/features/catalog/product-detail-page";

export default async function ProductDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={4} />}>
      <ProductDetailPage productId={id} />
    </Suspense>
  );
}
