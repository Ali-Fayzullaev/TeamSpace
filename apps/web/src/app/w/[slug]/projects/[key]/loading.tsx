import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10" />
        <Skeleton className="h-9 w-64" />
      </div>
      <Skeleton className="h-10 w-80 max-w-full" />
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-80 min-w-[260px] flex-1" />
        ))}
      </div>
    </div>
  );
}
