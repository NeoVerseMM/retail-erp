import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { StockCountDetailPage } from "@/features/inventory/stock-count-detail-page";

export default async function StockCountDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={5} />}>
      <StockCountDetailPage stockCountId={id} />
    </Suspense>
  );
}
