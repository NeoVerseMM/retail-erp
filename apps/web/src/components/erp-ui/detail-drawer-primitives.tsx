import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Returns true if the click originated inside a nested interactive control so
 * clickable table rows do not double-trigger alongside nested buttons/links.
 */
export function isInteractiveRowTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(target.closest("a, button, input, select, textarea, label, [role='button']"));
}

export interface RowChevronCellProps {
  readonly label: string;
  readonly href?: string;
  readonly onOpen?: () => void;
  readonly testId?: string;
  readonly dataLabel?: string;
}

const CHEVRON_CONTROL_CLASS =
  "inline-flex size-6.5 cursor-pointer items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)] transition-colors duration-[var(--motion-fast)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--accent-interactive)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]";

/**
 * Compact right-edge accessible link/button cell providing keyboard & screen-reader
 * activation for clickable summary rows without duplicating bulky pill buttons.
 * Pass `href` for full-page navigation (native Cmd+Click / new-tab support) or
 * `onOpen` for lightweight ModalDialog rows.
 */
export function RowChevronCell({ label, href, onOpen, testId, dataLabel }: RowChevronCellProps) {
  return (
    <td
      data-label={dataLabel}
      className="w-8 whitespace-nowrap text-end"
      onClick={(event) => event.stopPropagation()}
    >
      {href ? (
        <Link
          href={href}
          data-erp-control
          data-testid={testId}
          aria-label={label}
          className={CHEVRON_CONTROL_CLASS}
        >
          <ChevronRight className="erp-row-chevron size-3.5 shrink-0" aria-hidden="true" />
        </Link>
      ) : (
        <button
          type="button"
          data-testid={testId}
          aria-label={label}
          aria-haspopup="dialog"
          onClick={onOpen}
          className={CHEVRON_CONTROL_CLASS}
        >
          <ChevronRight className="erp-row-chevron size-3.5 shrink-0" aria-hidden="true" />
        </button>
      )}
    </td>
  );
}

interface DetailSummaryGridProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/** Crisp definition-list card summarizing record metadata on detail pages and modal previews. */
export function DetailSummaryGrid({ children, className }: DetailSummaryGridProps) {
  return (
    <dl
      className={cn(
        "erp-surface-subtle grid grid-cols-1 gap-x-3 gap-y-1.5 rounded-[var(--radius-md)] px-3 py-2 sm:grid-cols-2",
        className,
      )}
    >
      {children}
    </dl>
  );
}

interface DetailFieldProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly mono?: boolean;
  readonly fullWidth?: boolean;
  readonly className?: string;
}

export function DetailField({
  label,
  value,
  mono = false,
  fullWidth = false,
  className,
}: DetailFieldProps) {
  return (
    <div className={cn("min-w-0 space-y-0.5", fullWidth ? "sm:col-span-2" : "", className)}>
      <dt className="erp-type-label text-[var(--text-muted)]">{label}</dt>
      <dd
        className={cn(
          "erp-type-table-cell break-words text-[var(--text-primary)]",
          mono ? "font-mono tabular-nums" : "",
        )}
      >
        {value ?? "—"}
      </dd>
    </div>
  );
}

interface DetailActionSectionProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
}

export function DetailActionSection({ title, children, className }: DetailActionSectionProps) {
  return (
    <section
      className={cn(
        "space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2",
        className,
      )}
    >
      <h3 className="erp-type-label text-[var(--text-muted)]">{title}</h3>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </section>
  );
}
