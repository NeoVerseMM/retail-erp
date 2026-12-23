import { Suspense } from "react";
import { JournalEntryDetailPage } from "@/features/accounting/journal-entry-detail-page";

function JournalDetailRouteFallback() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="erp-skeleton-pulse h-12 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)]" />
      <div className="erp-skeleton-pulse h-64 rounded-[var(--radius-card)] bg-[var(--bg-surface-muted)]" />
    </div>
  );
}

export default async function JournalEntryDetailRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<JournalDetailRouteFallback />}>
      <JournalEntryDetailPage entryId={id} />
    </Suspense>
  );
}
