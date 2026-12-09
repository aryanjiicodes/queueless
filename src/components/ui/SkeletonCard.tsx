interface SkeletonCardProps {
  lines?: number;
}

export function SkeletonCard({ lines = 3 }: SkeletonCardProps) {
  return (
    <div className="rounded-md bg-surface-card border border-border-subtle p-gutter-md flex flex-col gap-gutter-sm animate-pulse">
      <div className="h-4 w-24 rounded-xs bg-surface-container" />
      <div className="h-12 w-full rounded-sm bg-surface-container" />
      {lines > 2 ? <div className="h-11 w-full rounded bg-surface-container" /> : null}
    </div>
  );
}
