import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6" aria-busy="true">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-10 w-80 max-w-full" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-44" />
        ))}
      </div>
    </div>
  );
}
