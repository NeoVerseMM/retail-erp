import { Suspense } from "react";
import { ManualJournalPage } from "@/features/accounting/manual-journal-page";

function ManualJournalRouteFallback() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="erp-skeleton-pulse h-12 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)]" />
      <div className="erp-skeleton-pulse h-64 rounded-[var(--radius-card)] bg-[var(--bg-surface-muted)]" />
    </div>
  );
}

export default function NewManualJournalRoutePage() {
  return (
    <Suspense fallback={<ManualJournalRouteFallback />}>
      <ManualJournalPage />
    </Suspense>
  );
}
