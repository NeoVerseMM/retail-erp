import { roundMoney } from "@retail-erp/shared-utils";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface ResponsiveTableWrapperProps {
  readonly headingId: string;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Keyboard-scrollable accessible container query table region matching modern-web-guidance.
 */
export function ResponsiveTableWrapper({
  headingId,
  children,
  className = "",
}: ResponsiveTableWrapperProps) {
  return (
    <div
      role="region"
      tabIndex={0}
      aria-labelledby={headingId}
      className={`responsive-table-container ${className}`.trim()}
    >
      {children}
    </div>
  );
}

export function PermissionDeniedAlert({
  permission,
  title = "Access restricted",
}: {
  readonly permission: string;
  readonly title?: string;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        Your current role lacks the <code>{permission}</code> permission required to view this
        section.
      </AlertDescription>
    </Alert>
  );
}

export function formatMoneyDisplay(amount: string, scale: number, currency: string): string {
  try {
    return `${roundMoney(amount, scale)} ${currency}`;
  } catch {
    return `${amount} ${currency}`;
  }
}

export const SELECT_FIELD_CLASSNAME =
  "flex h-9 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-sky-400";
