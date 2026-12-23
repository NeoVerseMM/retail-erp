import { Suspense } from "react";
import { AccountLedgerPage } from "@/features/accounting/account-ledger-page";

function AccountLedgerRouteFallback() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="erp-skeleton-pulse h-12 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)]" />
      <div className="erp-skeleton-pulse h-64 rounded-[var(--radius-card)] bg-[var(--bg-surface-muted)]" />
    </div>
  );
}

export default async function AccountLedgerRoutePage({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<AccountLedgerRouteFallback />}>
      <AccountLedgerPage accountId={id} />
    </Suspense>
  );
}
