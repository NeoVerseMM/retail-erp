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
    <div role="status" aria-label={label} className="erp-glass-card overflow-hidden rounded-xl">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--table-header-bg)] px-3 py-2">
        <div
          className="grid gap-2.5"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, colIdx) => (
            <div
              key={`head-${colIdx}`}
              className="h-3 animate-pulse rounded bg-slate-300/70 dark:bg-slate-700/70"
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
                className="h-3.5 animate-pulse rounded bg-slate-200/75 dark:bg-slate-800/75"
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
