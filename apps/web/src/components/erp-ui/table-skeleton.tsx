interface TableSkeletonProps {
  readonly rows?: number;
  readonly columns?: number;
  readonly label?: string;
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
  label = "Loading table data...",
}: TableSkeletonProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className="erp-table-skeleton erp-surface-card overflow-hidden rounded-[var(--radius-card)]"
    >
      <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-3 py-2">
        <div
          className="grid gap-2.5"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, colIdx) => (
            <div
              key={`head-${colIdx}`}
              className="h-3 motion-safe:animate-pulse rounded-[var(--radius-xs)] bg-[var(--border-subtle)]"
            />
          ))}
        </div>
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }, (_, rowIdx) => (
          <div
            key={`row-${rowIdx}`}
            className="grid gap-2.5 px-3 py-2"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }, (_, colIdx) => (
              <div
                key={`cell-${rowIdx}-${colIdx}`}
                className="h-3.5 motion-safe:animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)]"
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
