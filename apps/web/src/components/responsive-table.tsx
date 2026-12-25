import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
export { formatMoneyDisplay } from "@/lib/money";

interface ResponsiveTableWrapperProps {
  readonly headingId: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly mode?: "scroll" | "stack";
  readonly stackBelow?: "md" | "lg";
  readonly flush?: boolean;
  readonly stickyHeader?: boolean;
}

export function ResponsiveTableWrapper({
  headingId,
  children,
  className = "",
  mode = "scroll",
  stackBelow = "md",
  flush = false,
  stickyHeader = false,
}: ResponsiveTableWrapperProps) {
  return (
    <div
      role="region"
      tabIndex={0}
      aria-labelledby={headingId}
      data-table-mode={mode}
      data-stack-below={mode === "stack" ? stackBelow : undefined}
      className={cn(
        "responsive-table-container",
        flush && "erp-worklist-table",
        flush && !className.split(/\s+/).includes("erp-table-edge") && "erp-table-edge",
        stickyHeader && "erp-table-sticky",
        className,
      )}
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
  "erp-select erp-input-tactile erp-type-body inline-block min-h-[max(var(--control-height-lg),var(--target-size))] w-full min-w-0 truncate rounded-[var(--radius-control-web)] border border-[var(--border-default)] bg-[var(--bg-input)] ps-3 pe-11 py-1 text-[var(--text-primary)] transition-[background-color,border-color,color,box-shadow] duration-[var(--motion-fast)] ease-[var(--ease-standard)] hover:border-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] aria-[invalid=true]:border-[var(--status-danger-fg)] disabled:cursor-not-allowed disabled:opacity-50";
