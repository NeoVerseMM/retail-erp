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
  "erp-select inline-block h-9 w-full truncate rounded-md border border-slate-300 bg-white pl-3 pr-8 py-1.5 text-sm leading-normal text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100 dark:focus-visible:ring-sky-400";
