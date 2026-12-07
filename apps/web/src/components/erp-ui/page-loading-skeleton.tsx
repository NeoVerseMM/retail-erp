import { TableSkeleton } from "./table-skeleton";

export interface SkeletonLabelProps {
  readonly label?: string;
}

export function DashboardPageSkeleton({ label = "Loading..." }: SkeletonLabelProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="dashboard-page-skeleton"
      className="space-y-3"
    >
      <div className="erp-surface-card overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="grid grid-cols-2 gap-px bg-[var(--border-subtle)] md:grid-cols-3 wide:grid-cols-6">
          {Array.from({ length: 6 }, (_, idx) => (
            <div key={`dash-kpi-${idx}`} className="space-y-2 bg-[var(--bg-surface)] px-3.5 py-3">
              <div className="erp-skeleton-pulse h-3 w-20 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
              <div className="erp-skeleton-pulse h-5 w-28 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
              <div className="erp-skeleton-pulse h-3 w-16 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-12">
        <div className="erp-surface-card space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 xl:col-span-8">
          <div className="erp-skeleton-pulse h-4 w-44 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-44 w-full rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
        <div className="erp-surface-card space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 xl:col-span-4">
          <div className="erp-skeleton-pulse h-4 w-36 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-12 w-full rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-12 w-full rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-12 w-full rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
      </div>

      <TableSkeleton rows={5} columns={5} label={label} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function WorkspacePageSkeleton({ label = "Loading..." }: SkeletonLabelProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="workspace-page-skeleton"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 py-1">
        <div className="space-y-1.5">
          <div className="erp-skeleton-pulse h-3 w-24 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-5 w-52 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
        <div className="erp-skeleton-pulse h-8 w-28 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
      </div>

      <div className="erp-surface-card overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <div className="erp-skeleton-pulse h-8 w-60 max-w-full rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          <div className="flex items-center gap-1.5">
            <div className="erp-skeleton-pulse h-7 w-16 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
            <div className="erp-skeleton-pulse h-7 w-20 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          </div>
        </div>
        <div className="p-3">
          <TableSkeleton rows={6} columns={6} label={label} />
        </div>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export interface FormCardSkeletonProps extends SkeletonLabelProps {
  readonly rows?: number;
  readonly columns?: 1 | 2;
}

export function FormCardSkeleton({
  rows = 4,
  columns = 2,
  label = "Loading...",
}: FormCardSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="form-card-skeleton"
      className={columns === 2 ? "grid gap-3 sm:grid-cols-2" : "space-y-2.5"}
    >
      {Array.from({ length: rows }, (_, idx) => (
        <div key={`form-skel-${idx}`} className="space-y-1.5">
          <div className="erp-skeleton-pulse h-3 w-24 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
          <div className="erp-skeleton-pulse h-8 w-full rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export interface PosCatalogSkeletonProps extends SkeletonLabelProps {
  readonly tiles?: number;
}

export function PosCatalogSkeleton({ tiles = 8, label = "Loading..." }: PosCatalogSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid="pos-catalog-skeleton"
      className="erp-pos-grid"
    >
      {Array.from({ length: tiles }, (_, idx) => (
        <div
          key={`pos-tile-skel-${idx}`}
          className="erp-surface-card flex min-h-[5.5rem] flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
        >
          <div className="space-y-1.5">
            <div className="erp-skeleton-pulse h-3 w-16 rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
            <div className="erp-skeleton-pulse h-4 w-3/4 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="erp-skeleton-pulse h-3.5 w-20 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
            <div className="erp-skeleton-pulse h-5 w-12 rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export interface UploadProgressBarProps {
  readonly percent: number;
  readonly label: string;
  readonly testId?: string;
}

export function UploadProgressBar({
  percent,
  label,
  testId = "upload-progress-bar",
}: UploadProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));

  return (
    <div data-testid={testId} className="w-full space-y-1">
      <div className="erp-type-caption flex items-center justify-between gap-2 text-[var(--text-secondary)]">
        <span>{label}</span>
        <span className="font-mono font-semibold tabular-nums">{clamped}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--border-subtle)]"
      >
        <div
          style={{ width: `${clamped}%` }}
          className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-interactive)] transition-[width] duration-[var(--motion-fast)] ease-[var(--ease-standard)] motion-reduce:transition-none"
        />
      </div>
    </div>
  );
}
