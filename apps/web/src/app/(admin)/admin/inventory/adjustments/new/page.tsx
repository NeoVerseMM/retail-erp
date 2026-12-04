import { Suspense } from "react";
import { TableSkeleton } from "@/components/erp-ui";
import { StockAdjustmentFormPage } from "@/features/inventory/stock-adjustment-form-page";

export default function NewStockAdjustmentPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} columns={3} />}>
      <StockAdjustmentFormPage />
    </Suspense>
  );
}
