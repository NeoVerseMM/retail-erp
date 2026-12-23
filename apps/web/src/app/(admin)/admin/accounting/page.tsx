import { Suspense } from "react";
import { AccountingWorkspace } from "@/features/accounting/accounting-workspace";

function AccountingRouteFallback() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="erp-skeleton-pulse h-12 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)]" />
      <div className="erp-skeleton-pulse h-64 rounded-[var(--radius-card)] bg-[var(--bg-surface-muted)]" />
    </div>
  );
}

export default function AccountingRoutePage() {
  return (
    <Suspense fallback={<AccountingRouteFallback />}>
      <AccountingWorkspace />
    </Suspense>
  );
}
