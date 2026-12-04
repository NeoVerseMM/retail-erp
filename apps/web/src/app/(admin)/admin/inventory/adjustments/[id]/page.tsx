import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { StockAdjustmentDetailPage } from "@/features/inventory/stock-adjustment-detail-page";

export default async function StockAdjustmentDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<TableSkeleton rows={5} columns={3} />}>
      <StockAdjustmentDetailPage adjustmentId={id} />
    </Suspense>
  );
}
