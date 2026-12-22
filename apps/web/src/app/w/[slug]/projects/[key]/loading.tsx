import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-10 w-full max-w-[720px]" />
      <div className="flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-80 min-w-[292px] flex-1" />
        ))}
      </div>
    </div>
  );
}
