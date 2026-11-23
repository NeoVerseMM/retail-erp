import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
export { formatMoneyDisplay } from "@/lib/money";

interface ResponsiveTableWrapperProps {
  readonly headingId: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly mode?: "scroll" | "stack";
}

export function ResponsiveTableWrapper({
  headingId,
  children,
  className = "",
  mode = "scroll",
}: ResponsiveTableWrapperProps) {
  return (
    <div
      role="region"
      tabIndex={0}
      aria-labelledby={headingId}
      data-table-mode={mode}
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

export const SELECT_FIELD_CLASSNAME =
  "erp-select inline-block min-h-8 h-8 w-full truncate rounded-md border border-[var(--border-default)] bg-[var(--bg-input)] pl-2.5 pr-7 py-1 text-xs sm:text-[13px] leading-normal text-slate-900 backdrop-blur-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-100 dark:focus-visible:ring-blue-400";
