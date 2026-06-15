export function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="mw-skeleton aspect-[16/11]" />
      <div className="flex flex-col gap-2 p-4">
        <div className="mw-skeleton h-4 w-2/3 rounded" />
        <div className="mw-skeleton h-3 w-1/3 rounded" />
        <div className="mw-skeleton mt-2 h-8 w-full rounded-control" />
      </div>
    </div>
  );
}
