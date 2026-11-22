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
      className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-200 bg-slate-100 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/80">
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }, (_, colIdx) => (
            <div
              key={`head-${colIdx}`}
              className="h-3.5 animate-pulse rounded bg-slate-300/80 dark:bg-slate-700"
            />
          ))}
        </div>
      </div>
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {Array.from({ length: rows }, (_, rowIdx) => (
          <div
            key={`row-${rowIdx}`}
            className="grid gap-3 px-4 py-3.5"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }, (_, colIdx) => (
              <div
                key={`cell-${rowIdx}-${colIdx}`}
                className="h-4 animate-pulse rounded bg-slate-200/80 dark:bg-slate-800"
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
