export function PanelSkeleton({ lines = 6 }: { lines?: number }) {
  return (
    <div className="rounded-lg border border-border bg-panel p-4">
      <div className="mb-3 h-4 w-32 animate-pulse rounded bg-border/60" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className="h-3 animate-pulse rounded bg-border/40"
            style={{ width: `${65 + (i % 3) * 12}%`, animationDelay: `${i * 60}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={`grid gap-3`} style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-lg border border-border bg-panel p-3">
          <div className="mb-2 h-3 w-20 animate-pulse rounded bg-border/40" />
          <div className="h-6 w-16 animate-pulse rounded bg-border/60" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton({ title, panels = 2, stats = false }: { title: string; panels?: number; stats?: boolean }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="h-6 w-48 animate-pulse rounded bg-border/60" />
        <div className="mt-1 h-3 w-72 animate-pulse rounded bg-border/40" />
      </div>
      {stats && <StatRowSkeleton />}
      {Array.from({ length: panels }).map((_, i) => (
        <PanelSkeleton key={i} lines={5 + i * 2} />
      ))}
    </div>
  );
}
