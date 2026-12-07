import { Skeleton } from "@/components/ui/skeleton";

/** Placeholders shaped like the real views, so content swaps in without a jump. */
export function CalendarSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading calendar">
      <div className="mb-4 flex items-end justify-between"><Skeleton className="h-8 w-56" /><div className="flex gap-2"><Skeleton className="size-10" /><Skeleton className="h-10 w-20" /><Skeleton className="size-10" /></div></div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-border bg-border">
        {Array.from({ length: 35 }, (_, index) => (
          <div key={index} className="flex min-h-[4.75rem] flex-col gap-1.5 bg-panel p-1.5 md:min-h-[7.5rem]">
            <Skeleton className="size-5 rounded-full" />
            {index % 3 !== 1 && <Skeleton className="h-5 w-full" />}
            {index % 4 === 0 && <Skeleton className="h-5 w-4/5" />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading posts">
      <div className="mb-4 flex items-end justify-between"><Skeleton className="h-8 w-32" /><Skeleton className="h-10 w-24" /></div>
      <Skeleton className="mb-3 h-10 w-80 max-w-full" />
      <div className="mb-3 flex gap-2"><Skeleton className="h-10 flex-1" /><Skeleton className="h-10 w-36" /><Skeleton className="h-10 w-36" /></div>
      <div className="overflow-hidden rounded-lg border border-border">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 border-b border-border bg-card px-3 py-3 last:border-0">
            <Skeleton className="size-4" /><Skeleton className="size-[18px]" />
            <div className="grid flex-1 gap-1.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-24" /></div>
            <Skeleton className="hidden h-4 w-20 md:block" /><Skeleton className="hidden h-5 w-20 md:block" /><Skeleton className="hidden h-4 w-12 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading analytics">
      <Skeleton className="mb-4 h-8 w-40" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-24" />)}</div>
      <div className="grid gap-3 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
    </div>
  );
}
